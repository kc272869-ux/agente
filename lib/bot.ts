import "server-only";
import {
  deleteExpense,
  expensesBetween,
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
import { PAYMENT_LABELS, PAYMENT_METHODS, type Category, type Expense, type PaymentMethod } from "./types";

const HELP = [
  "👋 <b>Agente de gastos</b>",
  "",
  "Mándame tus gastos como hablas:",
  "• <i>gasté 150 en efectivo en tacos</i>",
  "• <i>uber 89 con tarjeta</i>",
  "• <i>ayer 1,200 en el súper con débito</i>",
  "• <i>café 45 y pan 30</i>",
  "",
  "Comandos:",
  "/hoy – gastos de hoy",
  "/semana – resumen de la semana",
  "/mes – resumen del mes",
  "/presupuesto – cómo vas vs. tus presupuestos",
  "/deshacer – borra el último gasto",
].join("\n");

function expenseLine(e: Expense, cats: Category[]): string {
  const cat = cats.find((c) => c.id === e.category_id);
  const date = e.spent_at === todayISO() ? "" : ` · 📅 ${e.spent_at}`;
  return `✅ <b>${formatMoney(Number(e.amount))}</b> · ${cat ? `${cat.emoji} ${escapeHtml(cat.name)}` : "❔"} · ${
    PAYMENT_LABELS[e.payment_method]
  }${date}\n“${escapeHtml(e.description)}”`;
}

function expenseKeyboard(id: number): InlineKeyboard {
  return [
    [
      { text: "🏷️ Categoría", callback_data: `cat:${id}` },
      { text: "💳 Método", callback_data: `pm:${id}` },
      { text: "🗑️ Borrar", callback_data: `del:${id}` },
    ],
  ];
}

function categoryKeyboard(id: number, cats: Category[]): InlineKeyboard {
  const rows: InlineKeyboard = [];
  for (let i = 0; i < cats.length; i += 2) {
    rows.push(cats.slice(i, i + 2).map((c) => ({ text: `${c.emoji} ${c.name}`, callback_data: `setcat:${id}:${c.id}` })));
  }
  rows.push([{ text: "↩️ Volver", callback_data: `back:${id}` }]);
  return rows;
}

function methodKeyboard(id: number): InlineKeyboard {
  return [
    PAYMENT_METHODS.slice(0, 3).map((m) => ({ text: PAYMENT_LABELS[m], callback_data: `setpm:${id}:${m}` })),
    [
      ...PAYMENT_METHODS.slice(3).map((m) => ({ text: PAYMENT_LABELS[m], callback_data: `setpm:${id}:${m}` })),
      { text: "↩️ Volver", callback_data: `back:${id}` },
    ],
  ];
}

async function budgetWarning(e: Expense, cats: Category[]): Promise<string | null> {
  const cat = cats.find((c) => c.id === e.category_id);
  if (!cat?.monthly_budget) return null;
  const budget = Number(cat.monthly_budget);
  const spent = await monthTotalForCategory(cat.id, e.spent_at);
  const pct = Math.round((spent / budget) * 100);
  if (pct >= 100) return `🚨 Te pasaste del presupuesto de ${cat.emoji} ${cat.name}: ${formatMoney(spent)} de ${formatMoney(budget)} (${pct}%)`;
  if (pct >= 80) return `⚠️ Llevas ${pct}% del presupuesto de ${cat.emoji} ${cat.name}: ${formatMoney(spent)} de ${formatMoney(budget)}`;
  return null;
}

async function periodSummary(title: string, from: string, toExclusive: string, listItems: boolean): Promise<string> {
  const [expenses, cats] = await Promise.all([expensesBetween(from, toExclusive), getCategories()]);
  if (expenses.length === 0) return `${title}\nSin gastos registrados. 🎉`;
  const lines = [`${title}`, `Total: <b>${formatMoney(sum(expenses))}</b> (${expenses.length} gastos)`, ""];
  for (const c of byCategory(expenses, cats)) {
    lines.push(`${c.emoji} ${escapeHtml(c.name)}: ${formatMoney(c.total)}`);
  }
  if (listItems) {
    lines.push("");
    for (const e of expenses.slice(0, 20)) lines.push(`• ${formatMoney(Number(e.amount))} – ${escapeHtml(e.description)}`);
  }
  return lines.join("\n");
}

async function budgetSummary(): Promise<string> {
  const today = todayISO();
  const [expenses, cats] = await Promise.all([
    expensesBetween(monthStart(today), nextMonthStart(today)),
    getCategories(),
  ]);
  const withBudget = cats.filter((c) => c.monthly_budget);
  if (withBudget.length === 0) return "No tienes presupuestos definidos. Configúralos en la web app → Categorías.";
  const totals = byCategory(expenses, cats);
  const lines = [`💰 <b>Presupuestos – ${monthLabel(today)}</b>`, ""];
  for (const c of withBudget) {
    const spent = totals.find((t) => t.categoryId === c.id)?.total ?? 0;
    const budget = Number(c.monthly_budget);
    const pct = Math.round((spent / budget) * 100);
    const icon = pct >= 100 ? "🚨" : pct >= 80 ? "⚠️" : "✅";
    lines.push(`${icon} ${c.emoji} ${escapeHtml(c.name)}: ${formatMoney(spent)} / ${formatMoney(budget)} (${pct}%)`);
  }
  return lines.join("\n");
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
      return sendMessage(chatId, await periodSummary(`📅 <b>Hoy (${today})</b>`, today, addDays(today, 1), true));
    case "/semana": {
      const from = weekStart(today);
      return sendMessage(chatId, await periodSummary(`🗓️ <b>Semana desde ${from}</b>`, from, addDays(today, 1), false));
    }
    case "/mes":
      return sendMessage(
        chatId,
        await periodSummary(`📊 <b>${monthLabel(today)}</b>`, monthStart(today), nextMonthStart(today), false),
      );
    case "/presupuesto":
      return sendMessage(chatId, await budgetSummary());
    case "/deshacer": {
      const last = await lastExpense();
      if (!last) return sendMessage(chatId, "No hay gastos para deshacer.");
      await deleteExpense(last.id);
      return sendMessage(chatId, `🗑️ Borré: ${formatMoney(Number(last.amount))} – ${escapeHtml(last.description)}`);
    }
    default:
      return sendMessage(chatId, "No conozco ese comando. Escribe /ayuda");
  }
}

async function handleText(chatId: number, text: string) {
  await sendTyping(chatId);
  const { saved, cats } = await ingestText(text, "telegram");
  if (saved.length === 0) {
    return sendMessage(chatId, "🤔 No encontré ningún gasto en tu mensaje. Ejemplo: <i>gasté 150 en tacos en efectivo</i>");
  }
  for (const e of saved) {
    const warning = await budgetWarning(e, cats);
    await sendMessage(chatId, expenseLine(e, cats) + (warning ? `\n\n${warning}` : ""), expenseKeyboard(e.id));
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
  const cats = await getCategories();

  switch (action) {
    case "cat":
      await editMessage(chatId, messageId, `${expenseLine(expense, cats)}\n\nElige la categoría:`, categoryKeyboard(id, cats));
      break;
    case "pm":
      await editMessage(chatId, messageId, `${expenseLine(expense, cats)}\n\nElige el método de pago:`, methodKeyboard(id));
      break;
    case "setcat": {
      const categoryId = Number(arg);
      const updated = await updateExpense(id, { category_id: categoryId });
      const key = updated.merchant || updated.description;
      if (key) await saveMerchantRule(key, categoryId); // la próxima vez lo recuerda
      await editMessage(chatId, messageId, expenseLine(updated, cats), expenseKeyboard(id));
      return answerCallback(cb.id, "Categoría actualizada. La recordaré 👍");
    }
    case "setpm": {
      const updated = await updateExpense(id, { payment_method: arg as PaymentMethod });
      await editMessage(chatId, messageId, expenseLine(updated, cats), expenseKeyboard(id));
      break;
    }
    case "del":
      await deleteExpense(id);
      await editMessage(chatId, messageId, `🗑️ <s>${formatMoney(Number(expense.amount))} – ${escapeHtml(expense.description)}</s>`);
      break;
    case "back":
      await editMessage(chatId, messageId, expenseLine(expense, cats), expenseKeyboard(id));
      break;
  }
  return answerCallback(cb.id);
}

function isAllowed(chatId: number): boolean {
  const allowed = (process.env.TELEGRAM_ALLOWED_CHAT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(String(chatId));
}

export async function handleUpdate(update: TgUpdate) {
  const chatId = update.message?.chat.id ?? update.callback_query?.message?.chat.id;
  if (!chatId) return;

  if (!isAllowed(chatId)) {
    // Solo responde con el chat_id para que puedas configurarlo; no guarda nada.
    if (update.message) {
      await sendMessage(chatId, `🔒 Este bot es privado.\nTu chat_id es <code>${chatId}</code>.\nPonlo en TELEGRAM_ALLOWED_CHAT_ID para activarlo.`);
    }
    return;
  }

  try {
    if (update.callback_query) return await handleCallback(update.callback_query);
    const text = update.message?.text?.trim();
    if (!text) return await sendMessage(chatId, "Por ahora solo entiendo texto ✍️");
    if (text.startsWith("/")) return await handleCommand(chatId, text);
    return await handleText(chatId, text);
  } catch (err) {
    console.error("Error procesando update:", err);
    await sendMessage(chatId, "😵 Algo falló guardando eso. Intenta de nuevo en un momento.");
  }
}
