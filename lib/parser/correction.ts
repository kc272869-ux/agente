import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { PAYMENT_METHODS, type Card, type Category, type Expense, type PaymentMethod } from "../types";
import { MODEL } from "./gemini";
import { validMsi } from "./msi";
import { detectCard, detectDate, detectMethod, extractAmounts, extractMsi, normalize, type CardHint } from "./rules";

/** Qué cambiar de un gasto ya guardado. Solo los campos que el usuario mencionó. */
export type ExpenseCorrection = {
  delete: boolean;
  amount: number | null;
  description: string | null;
  category: string | null;
  card: string | null;
  payment_method: PaymentMethod | null;
  date: string | null;
  /** 0 = quitar los meses. */
  msi_months: number | null;
};

export type CurrentExpense = {
  amount: number;
  description: string;
  category: string | null;
  card: string | null;
  payment_method: PaymentMethod;
  date: string;
  msi_months: number | null;
};

export const EMPTY_FOR_TESTS: ExpenseCorrection = {
  delete: false,
  amount: null,
  description: null,
  category: null,
  card: null,
  payment_method: null,
  date: null,
  msi_months: null,
};

/** "No, era 150" sin responder a un mensaje: se aplica al último gasto. */
export const CORRECTION_START = /^(?:no[,.!\s]+)?(?:era|eran|no era|no eran|corrige|corrigelo|corregir|cambia|cambialo|cambiale|en realidad|perdon|me equivoque)\b/;

export function isCorrection(text: string): boolean {
  return CORRECTION_START.test(normalize(text.trim()));
}

const DELETE_RE = /\b(borra|borralo|borrala|elimina|eliminalo|quita(?:lo)?|no fue|no lo gaste|cancela(?:lo)?)\b/;

/** Sin IA: monto, tarjeta, método, fecha, meses y borrar. */
export function correctionWithRules(text: string, categoryNames: string[], cards: CardHint[], today: string): ExpenseCorrection {
  const norm = normalize(text);
  if (DELETE_RE.test(norm) && !/\b(msi|meses)\b/.test(norm)) return { ...EMPTY_FOR_TESTS, delete: true };
  const out: ExpenseCorrection = { ...EMPTY_FOR_TESTS };

  const msi = extractMsi(text);
  if (/\b(sin meses|no (?:fue|era) a meses|de contado)\b/.test(norm)) out.msi_months = 0;
  else if (msi.months) out.msi_months = msi.months;

  // "era 150 no 180": el monto que va después de "era"; si solo hay uno, ese.
  const card = detectCard(norm, cards);
  let rest = msi.text;
  if (card) for (const k of [card.name, card.bank, card.last4].filter(Boolean)) rest = normalize(rest).replace(normalize(k!), " ");
  const after = normalize(rest).match(/\b(?:era|eran|es|son|fue|fueron|a|por)\s+(\$?\s?[\d.,]+\s*(?:mil|k)?)/);
  const amounts = extractAmounts(after ? after[1] : rest);
  if (after || amounts.length === 1) out.amount = amounts[0] ?? null;

  if (card) {
    out.card = card.name;
    out.payment_method = card.kind;
  } else {
    out.payment_method = detectMethod(norm);
  }
  const date = detectDate(norm, today);
  if (date !== today || /\bhoy\b/.test(norm)) out.date = date;
  out.category = categoryNames.find((c) => new RegExp(`\\b${normalize(c)}\\b`).test(norm)) ?? null;
  return out;
}

export async function parseCorrection(
  text: string,
  current: CurrentExpense,
  categoryNames: string[],
  cards: CardHint[],
  today: string,
): Promise<ExpenseCorrection> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return correctionWithRules(text, categoryNames, cards, today);
  const cardNames = cards.map((c) => c.name);
  const schema = z.object({
    delete: z.boolean().describe("true solo si pide borrar o dice que ese gasto no existió"),
    amount: z.number().positive().nullable().describe("Nuevo monto, solo si lo corrige"),
    description: z.string().nullable().describe("Nueva descripción corta, solo si la corrige"),
    category: (categoryNames.length ? z.enum(categoryNames as [string, ...string[]]) : z.string()).nullable(),
    card: (cardNames.length ? z.enum(cardNames as [string, ...string[]]) : z.string()).nullable(),
    payment_method: z.enum(PAYMENT_METHODS).nullable().describe("Solo si cambia cómo pagó; si dice una tarjeta, su tipo"),
    date: z.string().nullable().describe("Nueva fecha YYYY-MM-DD, solo si la corrige"),
    msi_months: z.number().int().nullable().describe("Meses sin intereses si los corrige; 0 si dice que no fue a meses"),
  });
  try {
    const cardLines = cards.map((c) => `"${c.name}" (${c.kind}${c.bank ? `, ${c.bank}` : ""})`).join(", ") || "ninguna";
    const { output } = await generateText({
      model: google(MODEL),
      output: Output.object({ schema }),
      instructions: [
        "El usuario corrige un gasto que ya registró. Devuelve SOLO los campos que quiere cambiar; todo lo demás null.",
        `Hoy es ${today}. Gasto actual: ${JSON.stringify(current)}.`,
        `Categorías: ${categoryNames.join(", ")}. Tarjetas: ${cardLines}.`,
        "Ejemplos: 'era 150' → amount 150. 'no, 180 no 150' → amount 180. 'con la nu' → card Nu y su método. 'en efectivo' → payment_method efectivo, card null. 'es comida' → category. 'fue ayer' → date. 'a 6 meses' → msi_months 6. 'bórralo' → delete true.",
      ].join("\n"),
      prompt: text,
    });
    const date = output.date && /^\d{4}-\d{2}-\d{2}$/.test(output.date) && output.date <= today ? output.date : null;
    return {
      delete: output.delete,
      amount: output.amount != null && output.amount < 10_000_000 ? output.amount : null,
      description: output.description?.trim().slice(0, 80) || null,
      category: output.category && categoryNames.includes(output.category) ? output.category : null,
      card: output.card && cardNames.includes(output.card) ? output.card : null,
      payment_method: output.payment_method,
      date,
      msi_months: output.msi_months === 0 ? 0 : validMsi(output.msi_months),
    };
  } catch (err) {
    console.error("Gemini falló al corregir, usando reglas:", err);
    return correctionWithRules(text, categoryNames, cards, today);
  }
}

export type Ref = { kind: "gasto" | "ingreso" | "pago" | "prestamo"; id: number };

type Replied = { reply_markup?: { inline_keyboard?: { callback_data?: string }[][] } };

/** Qué registro es el mensaje al que respondiste, según sus botones. */
export function refFromReply(m: Replied): Ref | null {
  for (const row of m.reply_markup?.inline_keyboard ?? []) {
    for (const b of row) {
      const [action, id] = (b.callback_data ?? "").split(":");
      const n = Number(id);
      if (!n) continue;
      if (["cat", "pm", "del", "msi", "back"].includes(action)) return { kind: "gasto", id: n };
      if (action === "incdel") return { kind: "ingreso", id: n };
      if (action === "cpdel") return { kind: "pago", id: n };
      if (action === "lndel") return { kind: "prestamo", id: n };
    }
  }
  return null;
}

/** Traduce la corrección a columnas del gasto, respetando las reglas de tarjeta y meses. */
export function correctionPatch(corr: ExpenseCorrection, expense: Expense, cats: Category[], cards: Card[]): Partial<Expense> {
  const patch: Partial<Expense> = {};
  if (corr.amount != null) patch.amount = corr.amount;
  if (corr.description) patch.description = corr.description;
  if (corr.date) patch.spent_at = corr.date;
  const cat = corr.category ? cats.find((c) => c.name === corr.category) : null;
  if (cat && cat.id !== expense.category_id) patch.category_id = cat.id;

  const card = corr.card ? cards.find((c) => c.name === corr.card) : null;
  if (card) {
    patch.card_id = card.id;
    patch.payment_method = card.kind;
  } else if (corr.payment_method && corr.payment_method !== expense.payment_method) {
    // Cambió a crédito o débito sin decir cuál: si solo tienes una de ese tipo, esa.
    const same = cards.filter((c) => c.kind === corr.payment_method);
    patch.payment_method = corr.payment_method;
    patch.card_id = same.length === 1 ? same[0].id : null;
  }

  const method = patch.payment_method ?? expense.payment_method;
  if (corr.msi_months === 0) patch.msi_months = null;
  else if (corr.msi_months != null) {
    patch.msi_months = corr.msi_months;
    if (method !== "credito") {
      patch.payment_method = "credito";
      const credit = cards.filter((c) => c.kind === "credito");
      if (!card && credit.length === 1) patch.card_id = credit[0].id;
    }
  }
  // Sin crédito no hay meses sin intereses.
  if ((patch.payment_method ?? expense.payment_method) !== "credito") patch.msi_months = null;
  return patch;
}

export function isEmptyCorrection(c: ExpenseCorrection): boolean {
  return !c.delete && Object.entries(c).every(([k, v]) => k === "delete" || v == null);
}
