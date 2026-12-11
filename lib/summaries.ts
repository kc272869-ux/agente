import type { Category, Expense } from "./types";

export type CategoryTotal = {
  categoryId: number | null;
  name: string;
  emoji: string;
  total: number;
  budget: number | null;
  count: number;
};

export function sum(expenses: Expense[]): number {
  return expenses.reduce((s, e) => s + Number(e.amount), 0);
}

export function byCategory(expenses: Expense[], categories: Category[]): CategoryTotal[] {
  const map = new Map<number | null, CategoryTotal>();
  for (const e of expenses) {
    const cat = categories.find((c) => c.id === e.category_id);
    const key = cat?.id ?? null;
    const cur = map.get(key) ?? {
      categoryId: key,
      name: cat?.name ?? "Sin categoría",
      emoji: cat?.emoji ?? "❔",
      total: 0,
      budget: cat?.monthly_budget != null ? Number(cat.monthly_budget) : null,
      count: 0,
    };
    cur.total += Number(e.amount);
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export function byDay(expenses: Expense[], from: string, toExclusive: string) {
  const totals = new Map<string, number>();
  for (const e of expenses) totals.set(e.spent_at, (totals.get(e.spent_at) ?? 0) + Number(e.amount));
  const days: { date: string; day: number; total: number }[] = [];
  const d = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${toExclusive}T12:00:00Z`);
  while (d < end) {
    const iso = d.toISOString().slice(0, 10);
    days.push({ date: iso, day: d.getUTCDate(), total: totals.get(iso) ?? 0 });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return days;
}

export function topMerchants(expenses: Expense[], limit = 5) {
  const map = new Map<string, number>();
  for (const e of expenses) {
    const key = (e.merchant || e.description || "").trim();
    if (!key) continue;
    map.set(key, (map.get(key) ?? 0) + Number(e.amount));
  }
  return [...map.entries()]
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

export function byMethod(expenses: Expense[]) {
  const map = new Map<string, number>();
  for (const e of expenses) map.set(e.payment_method, (map.get(e.payment_method) ?? 0) + Number(e.amount));
  return [...map.entries()].map(([method, total]) => ({ method, total })).sort((a, b) => b.total - a.total);
}
