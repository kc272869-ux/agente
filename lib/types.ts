export const PAYMENT_METHODS = ["efectivo", "debito", "credito", "transferencia", "otro"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  debito: "Débito",
  credito: "Crédito",
  transferencia: "Transferencia",
  otro: "Otro",
};

export type Category = {
  id: number;
  name: string;
  emoji: string;
  icon: string;
  monthly_budget: number | null;
  is_default: boolean;
};

export type Card = {
  id: number;
  name: string;
  bank: string | null;
  last4: string | null;
  kind: "credito" | "debito";
  cut_day: number | null;
  payment_day: number | null;
  credit_limit: number | null;
  color: string;
};

export type Expense = {
  id: number;
  amount: number;
  currency: string;
  category_id: number | null;
  card_id: number | null;
  payment_method: PaymentMethod;
  description: string;
  merchant: string | null;
  spent_at: string; // YYYY-MM-DD
  raw_text: string | null;
  source: string;
  created_at: string;
  /** Meses sin intereses (2..48). null = pago normal. `amount` siempre es el total de la compra. */
  msi_months: number | null;
};

export const RECURRENCES = ["unica", "semanal", "quincenal", "mensual"] as const;
export type Recurrence = (typeof RECURRENCES)[number];

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
  unica: "Una vez",
  semanal: "Cada semana",
  quincenal: "Cada quincena",
  mensual: "Cada mes",
};

export type Income = {
  id: number;
  amount: number;
  name: string;
  received_on: string; // YYYY-MM-DD
  recurrence: Recurrence;
  raw_text: string | null;
  source: string;
  created_at: string;
};

/** Pago a una tarjeta de crédito. No es un gasto: abona a lo que ya gastaste con ella. */
export type CardPayment = {
  id: number;
  card_id: number;
  amount: number;
  paid_on: string; // YYYY-MM-DD
  raw_text: string | null;
  source: string;
  created_at: string;
};

/** Ajuste de saldo de una tarjeta (lo que ya debías, o una corrección). No es un gasto. */
export type CardAdjustment = {
  id: number;
  card_id: number;
  amount: number;
  dated_on: string; // YYYY-MM-DD
  created_at: string;
};

export type SubscriptionStatus = "confirmada" | "descartada";

/** Una suscripción que el usuario confirmó o descartó. Las candidatas se detectan al vuelo. */
export type Subscription = {
  id: number;
  key: string;
  name: string;
  amount: number;
  day: number;
  status: SubscriptionStatus;
  category_id: number | null;
  card_id: number | null;
  created_at: string;
  updated_at: string;
};

/** Resultado del parser, antes de resolver la categoría a un id. */
export type ParsedExpense = {
  amount: number;
  category: string; // nombre de categoría
  payment_method: PaymentMethod;
  description: string;
  merchant: string | null;
  date: string; // YYYY-MM-DD
  card: string | null; // nombre de tarjeta si se menciona
  /** Meses sin intereses. 0 = dijo "a meses" sin decir cuántos. null = no es a meses. */
  msi_months: number | null;
};
