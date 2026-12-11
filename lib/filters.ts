import { nextMonthStart, todayISO } from "./dates";
import type { Expense } from "./types";

export type ExpenseFilters = { month: string; categoria?: number; pago?: string };

export function readFilters(sp: Record<string, string | string[] | undefined>): ExpenseFilters {
  const mes = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : todayISO().slice(0, 7);
  const categoria = typeof sp.categoria === "string" && sp.categoria ? Number(sp.categoria) : undefined;
  const pago = typeof sp.pago === "string" && sp.pago ? sp.pago : undefined;
  return { month: `${mes}-01`, categoria, pago };
}

export function monthRange(f: ExpenseFilters): [string, string] {
  return [f.month, nextMonthStart(f.month)];
}

/** pago: "m:efectivo" (método sin tarjeta) o "c:3" (tarjeta). */
export function applyFilters<T extends Expense>(expenses: T[], f: ExpenseFilters): T[] {
  return expenses.filter((e) => {
    if (f.categoria != null && e.category_id !== f.categoria) return false;
    if (f.pago?.startsWith("c:")) return e.card_id === Number(f.pago.slice(2));
    if (f.pago?.startsWith("m:")) return e.payment_method === f.pago.slice(2) && e.card_id == null;
    return true;
  });
}
