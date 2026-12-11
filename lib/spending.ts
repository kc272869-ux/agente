import { cutDayFor, installmentsOf, isMsi } from "./cards";
import type { Card, Expense } from "./types";

/**
 * Lo que cuenta como gasto en un periodo.
 *
 * Regla para compras a meses sin intereses: NO cuenta el total el día de la compra;
 * cuenta cada mensualidad en la fecha en que el banco la carga (el corte de la tarjeta).
 * Así una TV de $12,000 a 12 MSI suma $1,000 en cada uno de 12 meses y nunca $12,000 de golpe.
 * Todas las pantallas (Resumen, Gastos, Categorías, CSV y el bot) pasan por aquí.
 */
export type SpendItem = Expense & {
  /** Solo en mensualidades MSI: de qué compra viene. `id` sigue siendo el de la compra original. */
  installment?: { n: number; of: number; total: number; purchaseDate: string };
};

export function spendingInRange(expenses: Expense[], cards: Card[], from: string, toExclusive: string): SpendItem[] {
  const out: SpendItem[] = [];
  const inRange = (d: string) => d >= from && d < toExclusive;
  for (const e of expenses) {
    if (!isMsi(e)) {
      if (inRange(e.spent_at)) out.push(e);
      continue;
    }
    for (const i of installmentsOf(e, cutDayFor(e, cards))) {
      if (!inRange(i.date)) continue;
      out.push({
        ...e,
        amount: i.amount,
        spent_at: i.date,
        installment: { n: i.n, of: i.of, total: Number(e.amount), purchaseDate: e.spent_at },
      });
    }
  }
  return out.sort((a, b) => b.spent_at.localeCompare(a.spent_at) || b.created_at.localeCompare(a.created_at));
}

/** Clave única para listas de React: una compra MSI aparece varias veces. */
export function spendKey(e: SpendItem): string {
  return e.installment ? `${e.id}-${e.installment.n}` : String(e.id);
}
