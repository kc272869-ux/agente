import "server-only";
import {
  cardStatus,
  cardsLookbackStart,
  cutDayFor,
  installmentsOf,
  isMsi,
  MSI_OPTIONS,
  type CardStatus,
  type StatementInfo,
} from "./cards";
import { detectCardPayment } from "./cardPayments";
import {
  cardExpensesSince,
  cardPaymentsSince,
  deleteCardPayment,
  getCardPayment,
  insertCardPayment,
  deleteExpense,
  deleteIncome,
  getCards,
  getIncome,
  insertIncome,
  updateIncome,
  getCategories,
  getExpense,
  lastExpense,
  monthTotalForCategory,
  saveMerchantRule,
  spendingBetween,
  updateExpense,
} from "./db";
import { addDays, formatMoney, monthLabel, monthStart, nextMonthStart, todayISO, weekStart } from "./dates";
import { detectIncome, type LeftToSpend, type ParsedIncome } from "./income";
import { ingestText, saveParsed } from "./ingest";
import { computeLeft } from "./queda";
import { loadSubscriptions } from "./subs";
import { audioTypeFromPath, checkAudio, checkImage, MAX_AUDIO_SECONDS } from "./media";
import { readReceipt } from "./parser/receipt";
import { transcribeAudio } from "./parser/transcribe";
import { captionHints, mergeReceipt } from "./receipt";
import type { SpendItem } from "./spending";
import { byCategory, sum } from "./summaries";
import {
  answerCallback,
  downloadFile,
  editMessage,
  escapeHtml,
  sendMessage,
  sendTyping,
  type InlineKeyboard,
  type TgUpdate,
} from "./telegram";
import {
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  RECURRENCE_LABELS,
  RECURRENCES,
  type Card,
  type CardPayment,
  type Category,
  type Expense,
  type Income,
  type PaymentMethod,
  type Recurrence,
} from "./types";

const HELP = [
  "<b>Agente de gastos</b>",
  "",
  "Mándame tus gastos como hablas:",
  "<i>gasté 150 en efectivo en tacos</i>",
  "<i>uber 89 con la nu</i>",
  "<i>ayer 1,200 en el súper con débito</i>",
  "<i>café 45 y pan 30</i>",
  "<i>tv 12,000 a 12 msi con la nu</i>",
  "",
  "Y tus ingresos: <i>me pagaron 9,500</i>, <i>ingreso 9,500 quincena</i>",
  "Y los pagos a tus tarjetas: <i>pagué la nu 3,400</i>",
  "",
  "También puedes mandarme una nota de voz o la foto de un ticket (con texto si quieres: <i>con la nu</i>).",
  "",
  "/hoy  gastos de hoy",
  "/semana  resumen de la semana",
  "/mes  resumen del mes",
  "/tarjetas  cortes y pagos",
  "/queda  cuánto te queda hasta tu próximo ingreso",
  "/suscripciones  lo que pagas cada mes y cuándo",
  "/presupuesto  cómo vas vs. tus presupuestos",
  "/deshacer  borra el último gasto",
].join("\n");

export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d} ${months[m - 1]}`;
}

function methodLabel(e: Expense, cards: Card[]): string {
  const card = cards.find((c) => c.id === e.card_id);
  return card ? `${card.name}${card.last4 ? ` ${card.last4}` : ""}` : PAYMENT_LABELS[e.payment_method];
}

/** "5 ene" si es este año; "5 ene 2027" si no. */
export function dateLabel(iso: string, today = todayISO()): string {
  return iso.slice(0, 4) === today.slice(0, 4) ? shortDate(iso) : `${shortDate(iso)} ${iso.slice(0, 4)}`;
}

/** "A 12 MSI: $1,000.00 al mes, del 5 ene al 5 dic 2027" */
export function msiLine(e: Expense, cards: Card[]): string | null {
  const inst = installmentsOf(e, cutDayFor(e, cards));
  if (inst.length === 0) return null;
  return `A ${inst.length} MSI: ${formatMoney(inst[0].amount)} al mes, del ${dateLabel(inst[0].date)} al ${dateLabel(inst[inst.length - 1].date)}`;
}

function expenseLine(e: Expense, cats: Category[], cards: Card[]): string {
  const cat = cats.find((c) => c.id === e.category_id);
  const date = e.spent_at === todayISO() ? "" : `, ${shortDate(e.spent_at)}`;
  const msi = msiLine(e, cards);
  return [
    `<b>${formatMoney(Number(e.amount))}</b>  ${escapeHtml(e.description)}`,
    `${escapeHtml(cat?.name ?? "Sin categoría")}, ${escapeHtml(methodLabel(e, cards))}${date}`,
    ...(msi ? [msi, "En tus resúmenes cuenta la mensualidad de cada mes, no el total."] : []),
  ].join("\n");
}

function expenseKeyboard(e: Pick<Expense, "id" | "payment_method">): InlineKeyboard {
  const id = e.id;
  return [
    [
      { text: "Categoría", callback_data: `cat:${id}` },
      { text: "Pago", callback_data: `pm:${id}` },
      { text: "Borrar", callback_data: `del:${id}` },
    ],
    ...(e.payment_method === "credito" ? [[{ text: "Meses sin intereses", callback_data: `msi:${id}` }]] : []),
  ];
}

function msiKeyboard(id: number, current: number | null): InlineKeyboard {
  const rows = [];
  for (let i = 0; i < MSI_OPTIONS.length; i += 4) {
    rows.push(MSI_OPTIONS.slice(i, i + 4).map((n) => ({ text: `${n} meses`, callback_data: `setmsi:${id}:${n}` })));
  }
  return [
    ...rows,
    [
      ...(current ? [{ text: "Quitar meses", callback_data: `setmsi:${id}:0` }] : []),
      { text: "Volver", callback_data: `back:${id}` },
    ],
  ];
}

function pairs<T>(items: T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

function categoryKeyboard(id: number, cats: Category[]): InlineKeyboard {
  return [
    ...pairs(cats.map((c) => ({ text: c.name, callback_data: `setcat:${id}:${c.id}` }))),
    [{ text: "Volver", callback_data: `back:${id}` }],
  ];
}

function paymentKeyboard(id: number, cards: Card[]): InlineKeyboard {
  const cardButtons = cards.map((c) => ({ text: c.name, callback_data: `setcard:${id}:${c.id}` }));
  const methods = PAYMENT_METHODS.filter((m) => m === "efectivo" || m === "transferencia" || m === "otro" || cards.length === 0)
    .map((m) => ({ text: PAYMENT_LABELS[m], callback_data: `setpm:${id}:${m}` }));
  return [...pairs([...cardButtons, ...methods]), [{ text: "Volver", callback_data: `back:${id}` }]];
}

async function budgetWarning(e: Expense, cats: Category[]): Promise<string | null> {
  const cat = cats.find((c) => c.id === e.category_id);
  if (!cat?.monthly_budget) return null;
  const budget = Number(cat.monthly_budget);
  const spent = await monthTotalForCategory(cat.id, e.spent_at);
  const pct = Math.round((spent / budget) * 100);
  if (pct >= 100) return `<b>Presupuesto excedido</b> en ${escapeHtml(cat.name)}: ${formatMoney(spent)} de ${formatMoney(budget)} (${pct}%)`;
  if (pct >= 80) return `<b>Llevas ${pct}%</b> del presupuesto de ${escapeHtml(cat.name)}: ${formatMoney(spent)} de ${formatMoney(budget)}`;
  return null;
}

async function periodSummary(title: string, from: string, toExclusive: string, listItems: boolean): Promise<string> {
  const [expenses, cats] = await Promise.all([spendingBetween(from, toExclusive), getCategories()]);
  if (expenses.length === 0) return `${title}\nSin gastos registrados.`;
  const lines = [title, `Total: <b>${formatMoney(sum(expenses))}</b> en ${expenses.length} gastos`, ""];
  for (const c of byCategory(expenses, cats)) lines.push(`${escapeHtml(c.name)}: ${formatMoney(c.total)}`);
  if (listItems) {
    lines.push("");
    for (const e of expenses.slice(0, 20)) lines.push(`${formatMoney(Number(e.amount))}  ${escapeHtml(spendLabel(e))}`);
  }
  const msi = expenses.filter((e) => e.installment);
  if (msi.length) lines.push("", `Incluye ${formatMoney(sum(msi))} de mensualidades a meses.`);
  return lines.join("\n");
}

/** Descripción para listas: las mensualidades dicen cuál son. */
export function spendLabel(e: SpendItem): string {
  return e.installment ? `${e.description}, mensualidad ${e.installment.n} de ${e.installment.of}` : e.description;
}

async function budgetSummary(): Promise<string> {
  const today = todayISO();
  const [expenses, cats] = await Promise.all([spendingBetween(monthStart(today), nextMonthStart(today)), getCategories()]);
  const withBudget = cats.filter((c) => c.monthly_budget);
  if (withBudget.length === 0) return "No tienes presupuestos. Defínelos en la web, en Categorías.";
  const totals = byCategory(expenses, cats);
  const lines = [`<b>Presupuestos de ${monthLabel(today)}</b>`, ""];
  for (const c of withBudget) {
    const spent = totals.find((t) => t.categoryId === c.id)?.total ?? 0;
    const budget = Number(c.monthly_budget);
    const pct = Math.round((spent / budget) * 100);
    const flag = pct >= 100 ? "  <b>excedido</b>" : pct >= 80 ? "  <b>cerca</b>" : "";
    lines.push(`${escapeHtml(c.name)}: ${formatMoney(spent)} de ${formatMoney(budget)} (${pct}%)${flag}`);
  }
  return lines.join("\n");
}

export async function cardStatuses(today = todayISO()): Promise<CardStatus[]> {
  const lookback = cardsLookbackStart(today);
  const [cards, expenses, payments] = await Promise.all([
    getCards(),
    cardExpensesSince(lookback),
    cardPaymentsSince(lookback),
  ]);
  return cards.map((c) => cardStatus(c, expenses, today, payments)).filter((s): s is CardStatus => s !== null);
}

function inDays(n: number): string {
  return n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`;
}

/** Una línea con cómo va el estado de cuenta: pagado, parcial, pendiente o vencido. */
export function statementText(st: StatementInfo): string {
  if (st.state === "pagado") return `Corte del ${shortDate(st.cut)}: pagado completo (${formatMoney(st.amount)})`;
  if (st.overdue) {
    return `Venció el ${shortDate(st.due)} y faltan ${formatMoney(st.remaining)}${st.paid > 0 ? ` de ${formatMoney(st.amount)}` : ""}`;
  }
  if (st.state === "parcial") {
    return `Pago parcial: faltan ${formatMoney(st.remaining)} de ${formatMoney(st.amount)}, antes del ${shortDate(st.due)} (${inDays(st.daysToDue)})`;
  }
  return `Pagar ${formatMoney(st.amount)} antes del ${shortDate(st.due)} (${inDays(st.daysToDue)})`;
}

export function cardBlock(s: CardStatus): string {
  const c = s.card;
  const lines = [`<b>${escapeHtml(c.name)}</b>${c.last4 ? ` ${c.last4}` : ""}`];
  if (s.statement && s.statement.amount > 0) {
    lines.push(statementText(s.statement));
    if (s.statement.msi > 0 && s.statement.state !== "pagado") lines.push(`Incluye ${formatMoney(s.statement.msi)} de MSI`);
  } else if (s.statement) {
    lines.push(`Nada que pagar de este corte`);
  }
  if (s.statement && s.statement.adjust > 0 && s.statement.state !== "pagado") {
    lines.push(`Incluye ${formatMoney(s.statement.adjust)} que ya debías`);
  }
  lines.push(`Gastado desde el corte: ${formatMoney(s.cycleSpent - s.cycleAdjust)}. Próximo corte ${shortDate(s.nextCut)} (${inDays(s.daysToCut)})`);
  if (s.cycleAdjust > 0) lines.push(`Más ${formatMoney(s.cycleAdjust)} que ya debías`);
  if (!s.statement || s.statement.amount <= 0) lines.push(`Para el pago del ${shortDate(s.cycleDue)} llevas ${formatMoney(s.cycleOwed)}`);
  if (s.laterAdjust > 0) lines.push(`Y ${formatMoney(s.laterAdjust)} para pagos siguientes`);
  if (s.msiNextCut > 0) lines.push(`Ese corte trae ${formatMoney(s.msiNextCut)} de MSI`);
  for (const p of s.msiActive) {
    lines.push(
      `MSI ${escapeHtml(p.expense.description)}: ${formatMoney(p.monthly)} al mes, faltan ${p.remaining} de ${p.months}, termina ${dateLabel(p.endDate)}`,
    );
  }
  if (c.kind === "credito") lines.push(`Deuda aprox.: ${formatMoney(s.debt)}`);
  if (s.utilization != null) lines.push(`Uso de línea: ${Math.round(s.utilization * 100)}%`);
  if (s.goodTimeToBuy) lines.push(`Buen momento para compras grandes: recién pasó el corte`);
  return lines.join("\n");
}

async function cardsSummary(): Promise<string> {
  const statuses = await cardStatuses();
  if (statuses.length === 0) return "No tienes tarjetas con fecha de corte. Agrégalas en la web, en Tarjetas.";
  const owes = statuses.some((s) => s.statement && s.statement.amount > 0 && s.statement.state !== "pagado");
  return statuses.map(cardBlock).join("\n\n") + (owes ? `\n\n${PAY_HINT}` : "");
}

// ---------------------------------------------------------------------------
// Suscripciones
// ---------------------------------------------------------------------------

async function subscriptionsSummary(): Promise<string> {
  const { confirmed, candidates, monthly, annual } = await loadSubscriptions();
  const lines: string[] = [];
  if (confirmed.length > 0) {
    lines.push(`<b>Suscripciones</b>: ${formatMoney(monthly)} al mes, ${formatMoney(annual)} al año`, "");
    for (const c of confirmed) {
      lines.push(`${escapeHtml(c.sub.name)}: ${formatMoney(c.amount)}, próximo cobro ${dateLabel(c.nextDate)}`);
    }
  } else {
    lines.push("Aún no tienes suscripciones confirmadas.");
  }
  if (candidates.length > 0) {
    const names = candidates.map((c) => `${escapeHtml(c.name)} (${formatMoney(c.amount)})`).join(", ");
    lines.push(
      "",
      `Detecté ${candidates.length === 1 ? "1 cargo que se repite" : `${candidates.length} cargos que se repiten`} cada mes: ${names}.`,
      "Confírmalos o descártalos en la web, en Categorías, Suscripciones.",
    );
  } else if (confirmed.length === 0) {
    lines.push("Cuando un mismo cargo aparezca 2 meses seguidos con un monto parecido, te lo sugiero en la web.");
  }
  return lines.join("\n");
}

/** Avisos de suscripciones que se cobran mañana (para el recordatorio diario). */
export async function subscriptionReminders(today = todayISO()): Promise<string[]> {
  const [{ confirmed }, cards] = await Promise.all([loadSubscriptions(today), getCards()]);
  const tomorrow = addDays(today, 1);
  return confirmed
    .filter((c) => c.nextDate === tomorrow)
    .map((c) => {
      const card = cards.find((k) => k.id === c.sub.card_id);
      return `<b>Mañana te cobran ${escapeHtml(c.sub.name)}</b>: ${formatMoney(c.amount)}${card ? ` con ${escapeHtml(card.name)}` : ""}.`;
    });
}

export const PAY_HINT ="Cuando pagues, escríbeme <i>pagué la nu 3,400</i> y lo marco.";

// ---------------------------------------------------------------------------
// Pagos a tarjetas: "pagué la nu 3,400"
// ---------------------------------------------------------------------------

/** Registra el pago y responde con cómo quedó el estado de cuenta y la deuda. */
async function registerCardPayment(chatId: number, cardId: number, amount: number | null, date: string, rawText: string, source: string) {
  const today = todayISO();
  const before = (await cardStatuses(today)).find((s) => s.card.id === cardId);
  const cards = before ? [before.card] : await getCards();
  const card = cards.find((c) => c.id === cardId);
  if (!card) return sendMessage(chatId, "Esa tarjeta ya no existe.");

  // "pagué la nu" sin monto: lo que falta del estado de cuenta.
  const value = amount ?? (before?.statement && before.statement.remaining > 0 ? before.statement.remaining : null);
  if (!value) {
    return sendMessage(chatId, `¿Cuánto pagaste? Escríbeme, por ejemplo: <i>pagué la ${escapeHtml(card.name.toLowerCase())} 3,400</i>`);
  }
  const saved = await insertCardPayment({ card_id: cardId, amount: value, paid_on: date, raw_text: rawText, source });
  const after = (await cardStatuses(today)).find((s) => s.card.id === cardId);
  return sendMessage(chatId, cardPaymentText(card, saved, after ?? null), cardPaymentKeyboard(saved.id));
}

function cardPaymentText(card: Card, p: CardPayment, s: CardStatus | null): string {
  const when = p.paid_on === todayISO() ? "" : `, ${dateLabel(p.paid_on)}`;
  const lines = [
    `<b>Pago a ${escapeHtml(card.name)}: ${formatMoney(Number(p.amount))}</b>${when}`,
    "No cuenta como gasto: abona a lo que ya gastaste con la tarjeta.",
  ];
  if (s) {
    lines.push("");
    if (s.statement && s.statement.amount > 0) lines.push(statementText(s.statement));
    lines.push(`Deuda aprox.: ${formatMoney(s.debt)}`);
  }
  return lines.join("\n");
}

function cardPaymentKeyboard(paymentId: number): InlineKeyboard {
  return [[{ text: "Borrar pago", callback_data: `cpdel:${paymentId}` }]];
}

/** "pagué la tarjeta 3,400" con varias tarjetas de crédito: pregunta a cuál. */
function chooseCardKeyboard(cards: Card[], amount: number | null, date: string): InlineKeyboard {
  const options = cards
    .filter((c) => c.kind === "credito")
    .map((c) => ({ text: c.name, callback_data: `cpcard:${c.id}:${amount ?? ""}:${date}` }));
  return pairs(options);
}

async function handleCardPaymentCallback(cb: NonNullable<TgUpdate["callback_query"]>, chatId: number, messageId: number) {
  const [action, idStr, amountStr, date] = cb.data!.split(":");
  const id = Number(idStr);
  if (action === "cpdel") {
    const p = await getCardPayment(id);
    if (!p) {
      await editMessage(chatId, messageId, "Este pago ya no existe.");
      return answerCallback(cb.id);
    }
    await deleteCardPayment(id);
    await editMessage(chatId, messageId, `<s>Pago de ${formatMoney(Number(p.amount))}</s>\nPago borrado`);
    return answerCallback(cb.id);
  }
  if (action === "cpcard" && /^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) {
    const amount = Number(amountStr) > 0 ? Number(amountStr) : null;
    await editMessage(chatId, messageId, "Registrando el pago…");
    await registerCardPayment(chatId, id, amount, date, "[pago de tarjeta]", "telegram");
  }
  return answerCallback(cb.id);
}

async function handleCommand(chatId: number, text: string) {
  const cmd = text.split(/\s|@/)[0].toLowerCase();
  const today = todayISO();
  switch (cmd) {
    case "/start":
    case "/ayuda":
    case "/help":
      return sendMessage(chatId, HELP);
    case "/hoy":
      return sendMessage(chatId, await periodSummary(`<b>Hoy, ${shortDate(today)}</b>`, today, addDays(today, 1), true));
    case "/semana": {
      const from = weekStart(today);
      return sendMessage(chatId, await periodSummary(`<b>Semana desde el ${shortDate(from)}</b>`, from, addDays(today, 1), false));
    }
    case "/mes":
      return sendMessage(chatId, await periodSummary(`<b>${monthLabel(today)}</b>`, monthStart(today), nextMonthStart(today), false));
    case "/tarjetas":
      return sendMessage(chatId, await cardsSummary());
    case "/presupuesto":
      return sendMessage(chatId, await budgetSummary());
    case "/queda":
      return sendMessage(chatId, await quedaSummary());
    case "/suscripciones":
      return sendMessage(chatId, await subscriptionsSummary());
    case "/deshacer": {
      const last = await lastExpense();
      if (!last) return sendMessage(chatId, "No hay gastos para deshacer.");
      await deleteExpense(last.id);
      return sendMessage(chatId, `Borrado: ${formatMoney(Number(last.amount))} ${escapeHtml(last.description)}`);
    }
    default:
      return sendMessage(chatId, "No conozco ese comando. Escribe /ayuda");
  }
}

const WRITE_IT = "Escríbemelo, por ejemplo: <i>gasté 150 en tacos en efectivo</i>";

const AUDIO_PROBLEMS: Record<string, string> = {
  "muy-largo": `La nota dura más de ${MAX_AUDIO_SECONDS / 60} minutos. Mándame una más corta, solo con el gasto. ${WRITE_IT}`,
  "muy-pesado": `El audio es muy pesado para descargarlo. ${WRITE_IT}`,
  formato: `No puedo escuchar ese formato de audio. Mándalo como nota de voz. ${WRITE_IT}`,
  "sin-ia": `Para entender notas de voz necesito Gemini y no está configurado. ${WRITE_IT}`,
  "no-se-entiende": `No logré entender la nota de voz. ${WRITE_IT}`,
  fallo: `No pude escuchar la nota de voz; puede que se haya acabado la cuota gratis de Gemini por hoy. ${WRITE_IT}`,
};

/** Nota de voz o audio → "Escuché: ..." → el mismo flujo que un mensaje escrito. */
async function handleVoice(chatId: number, msg: NonNullable<TgUpdate["message"]>) {
  const check = checkAudio(msg.voice, msg.audio);
  if (!check) return;
  if (!check.ok) return sendMessage(chatId, AUDIO_PROBLEMS[check.reason]);
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return sendMessage(chatId, AUDIO_PROBLEMS["sin-ia"]);

  await sendTyping(chatId);
  let file: { data: Uint8Array; path: string };
  try {
    file = await downloadFile(check.fileId);
  } catch (err) {
    console.error("No se pudo descargar el audio:", err);
    return sendMessage(chatId, `No pude descargar la nota de voz. ${WRITE_IT}`);
  }
  const mediaType = check.fromFile ? audioTypeFromPath(file.path, check.mediaType) : check.mediaType;
  // Los nombres de tus tarjetas ayudan a que "la Nu" no se transcriba como "la Noo".
  const cards = await getCards();
  const hints = [...new Set(cards.flatMap((c) => [c.name, c.bank].filter((s): s is string => !!s)))];
  const heard = await transcribeAudio(file.data, mediaType, hints);
  if (!heard.ok) return sendMessage(chatId, AUDIO_PROBLEMS[heard.reason]);

  await sendMessage(chatId, `Escuché: <i>${escapeHtml(heard.text)}</i>`);
  // Un comando dicho en voz ("barra hoy") no aplica: todo lo hablado se trata como gasto.
  return handleText(chatId, heard.text, "voz");
}

const PHOTO_PROBLEMS: Record<string, string> = {
  "muy-pesada": "La imagen es muy pesada. Mándala como foto normal, no como archivo.",
  formato: "No puedo leer ese formato de imagen. Mándala como foto.",
  "sin-ia": "Para leer tickets necesito Gemini y no está configurado.",
  fallo: "No pude leer el ticket; puede que se haya acabado la cuota gratis de Gemini por hoy.",
};
const ASK_AMOUNT = "Mándame el total por texto, por ejemplo: <i>oxxo 245 con la nu</i>";

/** Foto de un ticket → un solo gasto por el total. El texto de la foto sirve de pista. */
async function handlePhoto(chatId: number, msg: NonNullable<TgUpdate["message"]>) {
  const check = checkImage(msg.photo, msg.document);
  if (!check) return sendMessage(chatId, `Solo puedo leer tickets en foto. ${ASK_AMOUNT}`);
  const caption = msg.caption?.trim();
  if (!check.ok) return sendMessage(chatId, `${PHOTO_PROBLEMS[check.reason]} ${ASK_AMOUNT}`);

  await sendTyping(chatId);
  const today = todayISO();
  const [cats, cards] = await Promise.all([getCategories(), getCards()]);
  const hints = captionHints(caption, cards);

  let result: Awaited<ReturnType<typeof readReceipt>>;
  try {
    const file = await downloadFile(check.fileId);
    result = await readReceipt(file.data, check.mediaType, cats.map((c) => c.name), today, caption);
  } catch (err) {
    console.error("No se pudo descargar la foto:", err);
    result = { ok: false, reason: "fallo" };
  }

  const read = result.ok ? result.read : null;
  const parsed = mergeReceipt(read, hints, cats.map((c) => c.name), cards, today);
  if (!parsed) {
    const why = !result.ok ? PHOTO_PROBLEMS[result.reason] : "No alcancé a leer el total del ticket.";
    return sendMessage(chatId, `${why} ${ASK_AMOUNT}`);
  }

  const fromTicket = read?.legible && read.total != null && read.total > 0;
  await sendMessage(
    chatId,
    fromTicket
      ? `Leí el ticket${parsed.merchant ? ` de <b>${escapeHtml(parsed.merchant)}</b>` : ""}: total ${formatMoney(parsed.amount)}${parsed.date !== today ? `, del ${dateLabel(parsed.date, today)}` : ""}.`
      : `No pude leer el ticket, así que usé el monto que escribiste: ${formatMoney(parsed.amount)}.`,
  );
  const rawText = caption ? `[foto] ${caption}` : "[foto de ticket]";
  return replySaved(chatId, await saveParsed([parsed], rawText, "foto", cats, cards));
}

async function handleText(chatId: number, text: string, source: "telegram" | "voz" = "telegram") {
  await sendTyping(chatId);
  // "pagué la nu 3,400" es un pago a la tarjeta, no un gasto.
  const cards = await getCards();
  const payment = detectCardPayment(text, cards, todayISO());
  if (payment) {
    if (payment.cardId == null) {
      return sendMessage(chatId, "¿A qué tarjeta le pagaste?", chooseCardKeyboard(cards, payment.amount, payment.date));
    }
    return registerCardPayment(chatId, payment.cardId, payment.amount, payment.date, text, source);
  }
  // "me pagaron 9,500" es un ingreso, no un gasto.
  const income = detectIncome(text, todayISO());
  if (income) return saveIncome(chatId, income, text, source);

  // Lo demás lo interpreta Gemini: gastos, y también ingresos o pagos de tarjeta dichos de otra forma.
  const result = await ingestText(text, source);
  for (const i of result.incomes) await saveIncome(chatId, i, text, source);
  for (const p of result.cardPayments) {
    const card = resolveCreditCard(cards, p.card);
    if (card) await registerCardPayment(chatId, card.id, p.amount, p.date, text, source);
    else await sendMessage(chatId, "¿A qué tarjeta le pagaste?", chooseCardKeyboard(cards, p.amount, p.date));
  }
  if (result.saved.length === 0 && (result.incomes.length > 0 || result.cardPayments.length > 0)) return;
  return replySaved(chatId, result);
}

/** Tarjeta de crédito por su nombre exacto; si no dijo cuál y solo hay una, esa. */
function resolveCreditCard(cards: Card[], name: string | null): Card | null {
  const credit = cards.filter((c) => c.kind === "credito");
  return credit.find((c) => c.name === name) ?? (credit.length === 1 ? credit[0] : null);
}

async function saveIncome(chatId: number, income: ParsedIncome, text: string, source: string) {
  const { date, ...rest } = income;
  const saved = await insertIncome({ ...rest, received_on: date, raw_text: text, source });
  const left = await computeLeft();
  return sendMessage(chatId, `${incomeLine(saved)}\n\n${left ? leftText(left) : ""}`.trim(), incomeKeyboard(saved));
}

function incomeLine(i: Income): string {
  const when = i.received_on === todayISO() ? "" : `, ${shortDate(i.received_on)}`;
  return [
    `<b>Ingreso: ${formatMoney(Number(i.amount))}</b>  ${escapeHtml(i.name)}`,
    `${RECURRENCE_LABELS[i.recurrence]}${when}`,
  ].join("\n");
}

function incomeKeyboard(i: Income): InlineKeyboard {
  const options = RECURRENCES.filter((r) => r !== i.recurrence).map((r) => ({
    text: RECURRENCE_LABELS[r],
    callback_data: `increc:${i.id}:${r}`,
  }));
  return [...pairs(options), [{ text: "Borrar ingreso", callback_data: `incdel:${i.id}` }]];
}

/** Texto de "cuánto me queda" para el bot. */
export function leftText(l: LeftToSpend): string {
  const until =
    l.period.basis === "recurrente"
      ? `hasta tu próximo ingreso (${escapeHtml(l.period.nextName ?? "ingreso")}, ${shortDate(l.period.next)})`
      : "hasta fin de mes";
  const lines = [
    l.left >= 0
      ? `Te quedan <b>${formatMoney(l.left)}</b> ${until}.`
      : `Vas <b>${formatMoney(-l.left)}</b> abajo ${until}.`,
  ];
  if (l.left > 0) lines.push(`Puedes gastar <b>${formatMoney(l.perDay)}</b> al día (${l.days === 1 ? "queda 1 día" : `quedan ${l.days} días`}).`);
  lines.push("", `Ingresos del periodo: ${formatMoney(l.income)}`, `Gastos: ${formatMoney(l.spent)}`);
  for (const c of l.cardItems) {
    const tag = c.state === "pagado" ? ", pagado" : c.state === "parcial" ? `, pagaste ${formatMoney(c.paid)}` : "";
    lines.push(`Pago ${escapeHtml(c.card.name)} (${shortDate(c.due)}${tag}): ${formatMoney(c.amount)}`);
  }
  if (l.creditInPeriod > 0) {
    lines.push(`Con crédito llevas ${formatMoney(l.creditInPeriod)}; cuenta cuando venza el pago de la tarjeta.`);
  }
  return lines.join("\n");
}

async function quedaSummary(): Promise<string> {
  const left = await computeLeft();
  if (!left) {
    return "Aún no tienes ingresos registrados. Escríbeme uno así: <i>me pagaron 9,500</i> o <i>ingreso 9,500 quincena</i>";
  }
  return leftText(left);
}

/** Responde con cada gasto guardado, sus botones y el aviso de presupuesto. */
async function replySaved(
  chatId: number,
  { saved, cats, cards, askMsi, engine }: Awaited<ReturnType<typeof saveParsed>> & { engine?: "gemini" | "reglas" },
) {
  if (saved.length === 0) {
    const why =
      engine === "reglas" && process.env.GOOGLE_GENERATIVE_AI_API_KEY
        ? "La IA no respondió (puede que se haya acabado la cuota gratis de Gemini por hoy) y sin ella no entendí tu mensaje."
        : "No entendí qué movimiento de dinero es.";
    return sendMessage(
      chatId,
      `${why} Prueba así:\nGasto: <i>gasté 150 en tacos en efectivo</i>\nIngreso: <i>me pagaron 500</i>\nPago de tarjeta: <i>pagué la nu 3,400</i>`,
    );
  }
  for (const e of saved) {
    if (askMsi.includes(e.id)) {
      await sendMessage(chatId, `${expenseLine(e, cats, cards)}\n\n¿A cuántos meses sin intereses?`, msiKeyboard(e.id, null));
      continue;
    }
    // Una compra a meses no pega toda al presupuesto de hoy, así que no avisa con el total.
    const warning = isMsi(e) ? null : await budgetWarning(e, cats);
    await sendMessage(chatId, expenseLine(e, cats, cards) + (warning ? `\n\n${warning}` : ""), expenseKeyboard(e));
  }
}

async function handleIncomeCallback(cbId: string, chatId: number, messageId: number, action: string, id: number, arg?: string) {
  const income = await getIncome(id);
  if (!income) {
    await editMessage(chatId, messageId, "Este ingreso ya no existe.");
    return answerCallback(cbId);
  }
  if (action === "incdel") {
    await deleteIncome(id);
    await editMessage(chatId, messageId, `<s>${formatMoney(Number(income.amount))}  ${escapeHtml(income.name)}</s>\nIngreso borrado`);
    return answerCallback(cbId);
  }
  if (action === "increc" && RECURRENCES.includes(arg as Recurrence)) {
    const rec = arg as Recurrence;
    // Al volverlo quincenal, el nombre genérico pasa a "Quincena".
    const name = rec === "quincenal" && income.name === "Ingreso" ? "Quincena" : income.name;
    const updated = await updateIncome(id, { recurrence: rec, name });
    const left = await computeLeft();
    await editMessage(chatId, messageId, `${incomeLine(updated)}\n\n${left ? leftText(left) : ""}`.trim(), incomeKeyboard(updated));
    return answerCallback(cbId, RECURRENCE_LABELS[rec]);
  }
  return answerCallback(cbId);
}

async function handleCallback(cb: NonNullable<TgUpdate["callback_query"]>) {
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;
  if (!chatId || !messageId || !cb.data) return answerCallback(cb.id);

  const [action, idStr, arg] = cb.data.split(":");
  const id = Number(idStr);
  if (action.startsWith("inc")) return handleIncomeCallback(cb.id, chatId, messageId, action, id, arg);
  if (action.startsWith("cp")) return handleCardPaymentCallback(cb, chatId, messageId);
  const expense = await getExpense(id);
  if (!expense) {
    await editMessage(chatId, messageId, "Este gasto ya no existe.");
    return answerCallback(cb.id);
  }
  const [cats, cards] = await Promise.all([getCategories(), getCards()]);
  const show = (e: Expense, extra = "", kb: InlineKeyboard = expenseKeyboard(e)) =>
    editMessage(chatId, messageId, expenseLine(e, cats, cards) + extra, kb);

  switch (action) {
    case "cat":
      await show(expense, "\n\nElige la categoría:", categoryKeyboard(id, cats));
      break;
    case "pm":
      await show(expense, "\n\n¿Con qué pagaste?", paymentKeyboard(id, cards));
      break;
    case "setcat": {
      const categoryId = Number(arg);
      const updated = await updateExpense(id, { category_id: categoryId });
      const key = updated.merchant || updated.description;
      if (key) await saveMerchantRule(key, categoryId); // la próxima vez lo recuerda
      await show(updated);
      return answerCallback(cb.id, "Categoría actualizada. La recordaré.");
    }
    case "setcard": {
      const card = cards.find((c) => c.id === Number(arg));
      if (card) {
        const patch = card.kind === "debito" ? { msi_months: null } : {};
        await show(await updateExpense(id, { card_id: card.id, payment_method: card.kind, ...patch }));
      }
      break;
    }
    case "setpm":
      // Sin tarjeta de crédito no hay meses sin intereses.
      await show(await updateExpense(id, { payment_method: arg as PaymentMethod, card_id: null, msi_months: null }));
      break;
    case "msi":
      await show(expense, "\n\n¿A cuántos meses sin intereses?", msiKeyboard(id, expense.msi_months));
      break;
    case "setmsi": {
      const months = Number(arg);
      const valid = MSI_OPTIONS.includes(months as (typeof MSI_OPTIONS)[number]);
      await show(await updateExpense(id, { msi_months: valid ? months : null, ...(valid ? { payment_method: "credito" as const } : {}) }));
      return answerCallback(cb.id, valid ? `Guardado a ${months} meses` : "Ya no es a meses");
    }
    case "del":
      await deleteExpense(id);
      await editMessage(chatId, messageId, `<s>${formatMoney(Number(expense.amount))}  ${escapeHtml(expense.description)}</s>\nBorrado`);
      break;
    case "back":
      await show(expense);
      break;
  }
  return answerCallback(cb.id);
}

export function allowedChatIds(): string[] {
  return (process.env.TELEGRAM_ALLOWED_CHAT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);
}

export async function handleUpdate(update: TgUpdate) {
  const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
  if (!chatId) return;

  if (!allowedChatIds().includes(String(chatId))) {
    // Solo responde con el chat_id para que puedas configurarlo; no guarda nada.
    if (update.message) {
      await sendMessage(chatId, `Este bot es privado.\nTu chat_id es <code>${chatId}</code>. Ponlo en TELEGRAM_ALLOWED_CHAT_ID para activarlo.`);
    }
    return;
  }

  try {
    if (update.callback_query) return await handleCallback(update.callback_query);
    const msg = update.message;
    if (msg?.voice || msg?.audio) return await handleVoice(chatId, msg);
    if (msg?.photo || msg?.document) return await handlePhoto(chatId, msg);
    const text = msg?.text?.trim();
    if (!text) return await sendMessage(chatId, "Entiendo mensajes escritos, notas de voz y fotos de tickets.");
    if (text.startsWith("/")) return await handleCommand(chatId, text);
    return await handleText(chatId, text);
  } catch (err) {
    console.error("Error procesando update:", err);
    await sendMessage(chatId, "No pude guardar eso por un error del servidor. Intenta de nuevo en un momento.");
  }
}
