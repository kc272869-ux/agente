import { addDays } from "./dates";
import type { Card, Expense } from "./types";

/** Lógica de ciclos de tarjeta de crédito. Fechas en YYYY-MM-DD. */

function daysInMonth(y: number, m0: number): number {
  return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
}

/** Fecha con el día dado en ese mes; si el mes es corto, usa su último día. */
function dateWithDay(y: number, m0: number, day: number): string {
  const d = new Date(Date.UTC(y, m0, Math.min(day, daysInMonth(y, m0)), 12));
  return d.toISOString().slice(0, 10);
}

function shiftMonth(iso: string, n: number): [number, number] {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return [d.getUTCFullYear(), d.getUTCMonth()];
}

/** Último corte en o antes de hoy. */
export function lastCut(today: string, cutDay: number): string {
  const [y, m] = shiftMonth(today, 0);
  const thisMonth = dateWithDay(y, m, cutDay);
  if (thisMonth <= today) return thisMonth;
  const [py, pm] = shiftMonth(today, -1);
  return dateWithDay(py, pm, cutDay);
}

export function cutAfter(cut: string, cutDay: number): string {
  const [y, m] = shiftMonth(cut, 1);
  return dateWithDay(y, m, cutDay);
}

export function cutBefore(cut: string, cutDay: number): string {
  const [y, m] = shiftMonth(cut, -1);
  return dateWithDay(y, m, cutDay);
}

/** Fecha límite de pago del estado de cuenta que cerró en `cut`. */
export function paymentFor(cut: string, paymentDay: number): string {
  const [y, m] = shiftMonth(cut, 0);
  const same = dateWithDay(y, m, paymentDay);
  if (same > cut) return same;
  const [ny, nm] = shiftMonth(cut, 1);
  return dateWithDay(ny, nm, paymentDay);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export type CardStatus = {
  card: Card;
  /** Lo gastado desde el último corte (aún no te lo cobran). */
  cycleSpent: number;
  cycleStart: string; // día siguiente al último corte
  nextCut: string;
  daysToCut: number;
  /** Estado de cuenta por pagar (cerrado en el último corte), si su fecha límite no ha pasado. */
  statement: { amount: number; cut: string; due: string; daysToDue: number } | null;
  /** Próxima fecha límite (del estado cerrado o, si ya pasó, del ciclo actual). */
  nextDue: string;
  daysToNextDue: number;
  /** Fecha límite para lo que compres en el ciclo actual. */
  cycleDue: string;
  /** Fracción del ciclo transcurrida, 0..1, para la barra. */
  cycleProgress: number;
  /** Uso de la línea de crédito con lo gastado no pagado (aprox.). */
  utilization: number | null;
  /** Hoy está a 3 días o menos del corte reciente: las compras se pagan hasta dentro de ~50 días. */
  goodTimeToBuy: boolean;
};

export function cardStatus(card: Card, expenses: Expense[], today: string): CardStatus | null {
  if (!card.cut_day || !card.payment_day) return null;
  const mine = expenses.filter((e) => e.card_id === card.id);
  const total = (from: string, toInclusive: string) =>
    mine.filter((e) => e.spent_at > from && e.spent_at <= toInclusive).reduce((s, e) => s + Number(e.amount), 0);

  const last = lastCut(today, card.cut_day);
  const prev = cutBefore(last, card.cut_day);
  const next = cutAfter(last, card.cut_day);
  const dueLast = paymentFor(last, card.payment_day);
  const dueNext = paymentFor(next, card.payment_day);

  const cycleSpent = total(last, today);
  const statementAmount = total(prev, last);
  const statement =
    dueLast >= today ? { amount: statementAmount, cut: last, due: dueLast, daysToDue: daysBetween(today, dueLast) } : null;
  const nextDue = statement ? dueLast : dueNext;
  const owed = cycleSpent + (statement?.amount ?? 0);

  return {
    card,
    cycleSpent,
    cycleStart: addDays(last, 1),
    nextCut: next,
    daysToCut: daysBetween(today, next),
    statement,
    nextDue,
    daysToNextDue: daysBetween(today, nextDue),
    cycleDue: dueNext,
    cycleProgress: Math.min(1, Math.max(0, daysBetween(last, today) / Math.max(1, daysBetween(last, next)))),
    utilization: card.credit_limit ? owed / Number(card.credit_limit) : null,
    goodTimeToBuy: card.kind === "credito" && daysBetween(last, today) <= 3,
  };
}

/** Desde qué fecha hay que traer gastos para calcular todos los estados. */
export function cardsLookbackStart(today: string): string {
  return addDays(today, -70);
}
