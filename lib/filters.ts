import { nextMonthStart, todayISO } from "./dates";
import type { Expense } from "./types";

export type ExpenseFilters = { month: string; categoria?: number; metodo?: string };

export function readFilters(sp: Record<string, string | string[] | undefined>): ExpenseFilters {
  const mes = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : todayISO().slice(0, 7);
  const categoria = typeof sp.categoria === "string" && sp.categoria ? Number(sp.categoria) : undefined;
  const metodo = typeof sp.metodo === "string" && sp.metodo ? sp.metodo : undefined;
  return { month: `${mes}-01`, categoria, metodo };
}

export function monthRange(f: ExpenseFilters): [string, string] {
  return [f.month, nextMonthStart(f.month)];
}

export function applyFilters(expenses: Expense[], f: ExpenseFilters): Expense[] {
  return expenses.filter(
    (e) => (f.categoria == null || e.category_id === f.categoria) && (f.metodo == null || e.payment_method === f.metodo),
  );
}
