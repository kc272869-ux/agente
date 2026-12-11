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

/** Primer corte en o después de la fecha: el que cierra el ciclo donde cae esa compra. */
export function cutClosing(date: string, cutDay: number): string {
  const [y, m] = shiftMonth(date, 0);
  const thisMonth = dateWithDay(y, m, cutDay);
  return thisMonth >= date ? thisMonth : cutAfter(thisMonth, cutDay);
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

// ---------------------------------------------------------------------------
// Meses sin intereses
// ---------------------------------------------------------------------------

/** Plazos que ofrecen los bancos en México; se usan en los selectores. */
export const MSI_OPTIONS = [3, 6, 9, 10, 12, 13, 15, 18, 20, 24] as const;

export function isMsi(e: Pick<Expense, "msi_months">): boolean {
  return (e.msi_months ?? 0) >= 2;
}

/** Reparte el total en mensualidades iguales; los centavos que sobran van en la última. */
export function installmentAmounts(total: number, months: number): number[] {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / months);
  const rest = cents - base * months;
  return Array.from({ length: months }, (_, i) => (base + (i === months - 1 ? rest : 0)) / 100);
}

/**
 * Fecha en que se carga cada mensualidad.
 * Con día de corte: el corte que cierra el ciclo de la compra y los siguientes (así lo cobra el banco).
 * Sin día de corte: el mismo día de cada mes, empezando el de la compra.
 */
export function installmentDates(purchase: string, months: number, cutDay: number | null): string[] {
  const out: string[] = [];
  if (cutDay) {
    let cut = cutClosing(purchase, cutDay);
    for (let i = 0; i < months; i++) {
      out.push(cut);
      cut = cutAfter(cut, cutDay);
    }
  } else {
    const day = Number(purchase.slice(8, 10));
    for (let i = 0; i < months; i++) {
      const [y, m] = shiftMonth(purchase, i);
      out.push(dateWithDay(y, m, day));
    }
  }
  return out;
}

export type Installment = { n: number; of: number; date: string; amount: number };

export function installmentsOf(e: Expense, cutDay: number | null): Installment[] {
  if (!isMsi(e)) return [];
  const months = e.msi_months!;
  const amounts = installmentAmounts(Number(e.amount), months);
  return installmentDates(e.spent_at, months, cutDay).map((date, i) => ({ n: i + 1, of: months, date, amount: amounts[i] }));
}

/** Día de corte que rige las mensualidades de un gasto (null si no es tarjeta de crédito con corte). */
export function cutDayFor(e: Expense, cards: Card[]): number | null {
  const card = cards.find((c) => c.id === e.card_id);
  return card?.kind === "credito" ? card.cut_day : null;
}

export type MsiPlan = {
  expense: Expense;
  monthly: number;
  months: number;
  /** Mensualidades que faltan por cargarse (fecha posterior a hoy). */
  remaining: number;
  remainingAmount: number;
  nextDate: string | null;
  /** Fecha de la última mensualidad. */
  endDate: string;
};

export function msiPlan(e: Expense, cutDay: number | null, today: string): MsiPlan | null {
  const inst = installmentsOf(e, cutDay);
  if (inst.length === 0) return null;
  const pending = inst.filter((i) => i.date > today);
  return {
    expense: e,
    monthly: inst[0].amount,
    months: inst.length,
    remaining: pending.length,
    remainingAmount: pending.reduce((s, i) => s + i.amount, 0),
    nextDate: pending[0]?.date ?? null,
    endDate: inst[inst.length - 1].date,
  };
}

// ---------------------------------------------------------------------------
// Estado de la tarjeta
// ---------------------------------------------------------------------------

type Charge = { date: string; amount: number; msi: boolean };

/** Cargos reales de la tarjeta: gastos normales el día de la compra y mensualidades MSI en cada corte. */
function chargesOf(card: Card, expenses: Expense[]): Charge[] {
  return expenses
    .filter((e) => e.card_id === card.id)
    .flatMap((e): Charge[] =>
      isMsi(e)
        ? installmentsOf(e, card.cut_day).map((i) => ({ date: i.date, amount: i.amount, msi: true }))
        : [{ date: e.spent_at, amount: Number(e.amount), msi: false }],
    );
}

export type CardStatus = {
  card: Card;
  /** Lo gastado desde el último corte (aún no te lo cobran). */
  cycleSpent: number;
  cycleStart: string; // día siguiente al último corte
  nextCut: string;
  daysToCut: number;
  /** Estado de cuenta por pagar (cerrado en el último corte), si su fecha límite no ha pasado. `msi` es la parte de mensualidades. */
  statement: { amount: number; msi: number; cut: string; due: string; daysToDue: number } | null;
  /** Próxima fecha límite (del estado cerrado o, si ya pasó, del ciclo actual). */
  nextDue: string;
  daysToNextDue: number;
  /** Fecha límite para lo que compres en el ciclo actual. */
  cycleDue: string;
  /** Mensualidades MSI que entrarán en el próximo corte. */
  msiNextCut: number;
  /** Compras a MSI con mensualidades pendientes. */
  msiActive: MsiPlan[];
  /** Fracción del ciclo transcurrida, 0..1, para la barra. */
  cycleProgress: number;
  /** Uso de la línea de crédito con lo gastado no pagado (aprox.), incluido el saldo MSI por cargar. */
  utilization: number | null;
  /** Hoy está a 3 días o menos del corte reciente: las compras se pagan hasta dentro de ~50 días. */
  goodTimeToBuy: boolean;
};

export function cardStatus(card: Card, expenses: Expense[], today: string): CardStatus | null {
  if (!card.cut_day || !card.payment_day) return null;
  const charges = chargesOf(card, expenses);
  const total = (from: string, toInclusive: string, onlyMsi = false) =>
    charges
      .filter((c) => c.date > from && c.date <= toInclusive && (!onlyMsi || c.msi))
      .reduce((s, c) => s + c.amount, 0);

  const last = lastCut(today, card.cut_day);
  const prev = cutBefore(last, card.cut_day);
  const next = cutAfter(last, card.cut_day);
  const dueLast = paymentFor(last, card.payment_day);
  const dueNext = paymentFor(next, card.payment_day);

  const cycleSpent = total(last, today);
  const statement =
    dueLast >= today
      ? { amount: total(prev, last), msi: total(prev, last, true), cut: last, due: dueLast, daysToDue: daysBetween(today, dueLast) }
      : null;
  const nextDue = statement ? dueLast : dueNext;

  const msiActive = expenses
    .filter((e) => e.card_id === card.id && isMsi(e))
    .map((e) => msiPlan(e, card.cut_day, today))
    .filter((p): p is MsiPlan => p !== null && p.remaining > 0)
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
  // El banco aparta de tu línea todo lo que falta de cada compra a meses.
  const msiPending = msiActive.reduce((s, p) => s + p.remainingAmount, 0);
  const owed = cycleSpent + (statement?.amount ?? 0) + msiPending;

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
    msiNextCut: total(today, next, true),
    msiActive,
    cycleProgress: Math.min(1, Math.max(0, daysBetween(last, today) / Math.max(1, daysBetween(last, next)))),
    utilization: card.credit_limit ? owed / Number(card.credit_limit) : null,
    goodTimeToBuy: card.kind === "credito" && daysBetween(last, today) <= 3,
  };
}

export type StatementDue = { card: Card; cut: string; due: string; amount: number };

/**
 * Estados de cuenta cuya fecha límite cae en [from, toExclusive): lo que esa tarjeta te cobra en ese rango.
 * Necesita los gastos de la tarjeta desde ~2 meses antes de `from` (y las compras a MSI).
 */
export function statementsDueBetween(card: Card, expenses: Expense[], from: string, toExclusive: string): StatementDue[] {
  if (card.kind !== "credito" || !card.cut_day || !card.payment_day) return [];
  const charges = chargesOf(card, expenses);
  const out: StatementDue[] = [];
  let cut = lastCut(addDays(from, -62), card.cut_day);
  for (let i = 0; i < 6; i++, cut = cutAfter(cut, card.cut_day)) {
    const due = paymentFor(cut, card.payment_day);
    if (due >= toExclusive) break;
    if (due < from) continue;
    const prev = cutBefore(cut, card.cut_day);
    const amount = charges.filter((c) => c.date > prev && c.date <= cut).reduce((s, c) => s + c.amount, 0);
    if (amount > 0) out.push({ card, cut, due, amount: Math.round(amount * 100) / 100 });
  }
  return out;
}

/** Desde qué fecha hay que traer gastos normales para calcular todos los estados (las compras a MSI se traen todas). */
export function cardsLookbackStart(today: string): string {
  return addDays(today, -70);
}
