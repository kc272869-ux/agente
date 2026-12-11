import "server-only";
import { cardStatus, cardsLookbackStart, type CardStatus } from "./cards";
import {
  cardExpensesSince,
  deleteExpense,
  expensesBetween,
  getCards,
  getCategories,
  getExpense,
  lastExpense,
  monthTotalForCategory,
  saveMerchantRule,
  updateExpense,
} from "./db";
import { addDays, formatMoney, monthLabel, monthStart, nextMonthStart, todayISO, weekStart } from "./dates";
import { ingestText } from "./ingest";
import { byCategory, sum } from "./summaries";
import {
  answerCallback,
  editMessage,
  escapeHtml,
  sendMessage,
  sendTyping,
  type InlineKeyboard,
  type TgUpdate,
} from "./telegram";
import { PAYMENT_LABELS, PAYMENT_METHODS, type Card, type Category, type Expense, type PaymentMethod } from "./types";

const HELP = [
  "<b>Agente de gastos</b>",
  "",
  "Mándame tus gastos como hablas:",
  "<i>gasté 150 en efectivo en tacos</i>",
  "<i>uber 89 con la nu</i>",
  "<i>ayer 1,200 en el súper con débito</i>",
  "<i>café 45 y pan 30</i>",
  "",
  "/hoy  gastos de hoy",
  "/semana  resumen de la semana",
  "/mes  resumen del mes",
  "/tarjetas  cortes y pagos",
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

function expenseLine(e: Expense, cats: Category[], cards: Card[]): string {
  const cat = cats.find((c) => c.id === e.category_id);
  const date = e.spent_at === todayISO() ? "" : `, ${shortDate(e.spent_at)}`;
  return [
    `<b>${formatMoney(Number(e.amount))}</b>  ${escapeHtml(e.description)}`,
    `${escapeHtml(cat?.name ?? "Sin categoría")}, ${escapeHtml(methodLabel(e, cards))}${date}`,
  ].join("\n");
}

function expenseKeyboard(id: number): InlineKeyboard {
  return [
    [
      { text: "Categoría", callback_data: `cat:${id}` },
      { text: "Pago", callback_data: `pm:${id}` },
      { text: "Borrar", callback_data: `del:${id}` },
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
  const [expenses, cats] = await Promise.all([expensesBetween(from, toExclusive), getCategories()]);
  if (expenses.length === 0) return `${title}\nSin gastos registrados.`;
  const lines = [title, `Total: <b>${formatMoney(sum(expenses))}</b> en ${expenses.length} gastos`, ""];
  for (const c of byCategory(expenses, cats)) lines.push(`${escapeHtml(c.name)}: ${formatMoney(c.total)}`);
  if (listItems) {
    lines.push("");
    for (const e of expenses.slice(0, 20)) lines.push(`${formatMoney(Number(e.amount))}  ${escapeHtml(e.description)}`);
  }
  return lines.join("\n");
}

async function budgetSummary(): Promise<string> {
  const today = todayISO();
  const [expenses, cats] = await Promise.all([expensesBetween(monthStart(today), nextMonthStart(today)), getCategories()]);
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
  const [cards, expenses] = await Promise.all([getCards(), cardExpensesSince(cardsLookbackStart(today))]);
  return cards.map((c) => cardStatus(c, expenses, today)).filter((s): s is CardStatus => s !== null);
}

function inDays(n: number): string {
  return n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`;
}

export function cardBlock(s: CardStatus): string {
  const c = s.card;
  const lines = [`<b>${escapeHtml(c.name)}</b>${c.last4 ? ` ${c.last4}` : ""}`];
  if (s.statement && s.statement.amount > 0) {
    lines.push(`Pagar ${formatMoney(s.statement.amount)} antes del ${shortDate(s.statement.due)} (${inDays(s.statement.daysToDue)})`);
  } else if (s.statement) {
    lines.push(`Nada que pagar de este corte`);
  }
  lines.push(`Desde el corte: ${formatMoney(s.cycleSpent)}. Próximo corte ${shortDate(s.nextCut)} (${inDays(s.daysToCut)})`);
  if (s.utilization != null) lines.push(`Uso de línea: ${Math.round(s.utilization * 100)}%`);
  if (s.goodTimeToBuy) lines.push(`Buen momento para compras grandes: recién pasó el corte`);
  return lines.join("\n");
}

async function cardsSummary(): Promise<string> {
  const statuses = await cardStatuses();
  if (statuses.length === 0) return "No tienes tarjetas con fecha de corte. Agrégalas en la web, en Tarjetas.";
  return statuses.map(cardBlock).join("\n\n");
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

async function handleText(chatId: number, text: string) {
  await sendTyping(chatId);
  const { saved, cats, cards } = await ingestText(text, "telegram");
  if (saved.length === 0) {
    return sendMessage(chatId, "No encontré ningún gasto en tu mensaje. Por ejemplo: <i>gasté 150 en tacos en efectivo</i>");
  }
  for (const e of saved) {
    const warning = await budgetWarning(e, cats);
    await sendMessage(chatId, expenseLine(e, cats, cards) + (warning ? `\n\n${warning}` : ""), expenseKeyboard(e.id));
  }
}

async function handleCallback(cb: NonNullable<TgUpdate["callback_query"]>) {
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;
  if (!chatId || !messageId || !cb.data) return answerCallback(cb.id);

  const [action, idStr, arg] = cb.data.split(":");
  const id = Number(idStr);
  const expense = await getExpense(id);
  if (!expense) {
    await editMessage(chatId, messageId, "Este gasto ya no existe.");
    return answerCallback(cb.id);
  }
  const [cats, cards] = await Promise.all([getCategories(), getCards()]);
  const show = (e: Expense, extra = "", kb: InlineKeyboard = expenseKeyboard(id)) =>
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
      if (card) await show(await updateExpense(id, { card_id: card.id, payment_method: card.kind }));
      break;
    }
    case "setpm":
      await show(await updateExpense(id, { payment_method: arg as PaymentMethod, card_id: null }));
      break;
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
    const text = update.message?.text?.trim();
    if (!text) return await sendMessage(chatId, "Por ahora solo entiendo texto.");
    if (text.startsWith("/")) return await handleCommand(chatId, text);
    return await handleText(chatId, text);
  } catch (err) {
    console.error("Error procesando update:", err);
    await sendMessage(chatId, "No pude guardar eso por un error del servidor. Intenta de nuevo en un momento.");
  }
}
