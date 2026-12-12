import { subscriptionKey } from "./subscriptions";
import type { Expense, Subscription } from "./types";

/** Avisos al registrar un gasto: algo que se sale de lo normal. Lógica pura, sin IA. */

export type ExpenseAlert =
  | { kind: "duplicado" }
  | { kind: "inusual"; typical: number }
  | { kind: "precio"; name: string; before: number; after: number };

type Row = Pick<Expense, "id" | "amount" | "spent_at" | "merchant" | "description" | "category_id" | "msi_months">;

/** Mínimo de gastos previos en la categoría para saber qué es "normal". */
const MIN_HISTORY = 5;
/** Veces la mediana para considerarlo inusual. */
const UNUSUAL_FACTOR = 3;
/** Debajo de esto no se avisa: un café caro no es noticia. */
const UNUSUAL_MIN_AMOUNT = 300;

function median(ns: number[]): number {
  const s = [...ns].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * `recent`: gastos de los últimos ~90 días (puede incluir al propio `e`, se ignora).
 * `subs`: suscripciones guardadas; solo cuentan las confirmadas.
 */
export function expenseAlerts(e: Row, recent: Row[], subs: Pick<Subscription, "key" | "name" | "amount" | "status">[]): ExpenseAlert[] {
  if (e.msi_months != null) return [];
  const others = recent.filter((r) => r.id !== e.id && r.msi_months == null);
  const amount = Number(e.amount);
  const key = subscriptionKey(e);
  const out: ExpenseAlert[] = [];

  // Mismo monto, mismo comercio, mismo día: probablemente lo mandaste dos veces.
  if (key && others.some((r) => r.spent_at === e.spent_at && Number(r.amount) === amount && subscriptionKey(r) === key)) {
    out.push({ kind: "duplicado" });
  }

  // Una suscripción confirmada que ahora cobra distinto.
  const sub = key ? subs.find((s) => s.status === "confirmada" && s.key === key) : null;
  if (sub && Math.abs(Number(sub.amount) - amount) >= Math.max(1, Number(sub.amount) * 0.02)) {
    out.push({ kind: "precio", name: sub.name, before: Number(sub.amount), after: amount });
  }

  // Mucho más de lo que sueles gastar en esa categoría.
  if (e.category_id != null && amount >= UNUSUAL_MIN_AMOUNT && !sub) {
    const history = others.filter((r) => r.category_id === e.category_id).map((r) => Number(r.amount));
    if (history.length >= MIN_HISTORY) {
      const typical = median(history);
      if (amount >= typical * UNUSUAL_FACTOR) out.push({ kind: "inusual", typical: Math.round(typical) });
    }
  }
  return out;
}
