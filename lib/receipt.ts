import { addDays } from "./dates";
import { validMsi } from "./parser/msi";
import { detectCard, detectMethod, extractAmounts, extractMsi, normalize, type CardHint } from "./parser/rules";
import { PAYMENT_METHODS, type ParsedExpense, type PaymentMethod } from "./types";

/** Lo que Gemini lee de la foto de un ticket. */
export type ReceiptRead = {
  legible: boolean;
  total: number | null;
  merchant: string | null;
  date: string | null; // YYYY-MM-DD
  category: string;
  description: string;
  payment_method: PaymentMethod | null;
  card_last4: string | null;
};

/** Lo que aporta el texto que acompaña la foto ("con la nu", "a 12 msi", "fueron 300"). */
export type CaptionHints = {
  card: CardHint | null;
  method: PaymentMethod | null;
  msi: number | null;
  amount: number | null;
};

export function captionHints(caption: string | undefined, cards: CardHint[]): CaptionHints {
  if (!caption?.trim()) return { card: null, method: null, msi: null, amount: null };
  const { months, text } = extractMsi(caption);
  const norm = normalize(text);
  const card = detectCard(norm, cards);
  return {
    card,
    method: months !== null ? "credito" : detectMethod(norm) ?? card?.kind ?? null,
    msi: validMsi(months),
    amount: extractAmounts(text)[0] ?? null,
  };
}

/** Un ticket más viejo que esto casi seguro es una fecha mal leída. */
const MAX_TICKET_AGE_DAYS = 120;

function ticketDate(date: string | null, today: string): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return today;
  if (date > today || date < addDays(today, -MAX_TICKET_AGE_DAYS)) return today;
  return date;
}

/**
 * Un ticket = un gasto por el total.
 * El texto de la foto manda sobre lo que se lee en el ticket para tarjeta, método y MSI;
 * el monto del texto solo se usa si no se pudo leer el total.
 * null = no hay monto confiable: hay que pedirlo por texto.
 */
export function mergeReceipt(
  r: ReceiptRead | null,
  hints: CaptionHints,
  categoryNames: string[],
  cards: CardHint[],
  today: string,
): ParsedExpense | null {
  const readable = r?.legible && r.total != null && r.total > 0 && r.total < 1_000_000;
  const amount = readable ? Math.round(r!.total! * 100) / 100 : hints.amount;
  if (!amount || amount <= 0) return null;

  const byLast4 = r?.card_last4 ? cards.find((c) => c.last4 && c.last4 === r.card_last4) ?? null : null;
  const card = hints.card ?? byLast4;
  const ticketMethod = r?.payment_method && PAYMENT_METHODS.includes(r.payment_method) ? r.payment_method : null;
  const method: PaymentMethod = hints.method ?? card?.kind ?? ticketMethod ?? "efectivo";
  const category = r && categoryNames.includes(r.category) ? r.category : categoryNames.includes("Otros") ? "Otros" : categoryNames[0];
  const merchant = r?.merchant?.trim() || null;

  return {
    amount,
    category,
    payment_method: hints.msi !== null ? "credito" : method,
    description: (r?.description?.trim() || merchant || "Ticket").slice(0, 60),
    merchant,
    date: readable ? ticketDate(r!.date, today) : today,
    card: card?.name ?? null,
    msi_months: hints.msi,
  };
}
