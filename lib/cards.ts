import { addDays } from "./dates";
import type { Card, CardAdjustment, CardPayment, Expense } from "./types";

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

type Charge = { date: string; amount: number; msi: boolean; adj: boolean };

/** `source` de los ajustes de saldo cuando se mezclan con los gastos de la tarjeta. */
export const ADJUST_SOURCE = "ajuste";

/** Un ajuste de saldo como cargo de la tarjeta (solo para cálculos de tarjeta, nunca para resúmenes de gasto). */
export function adjustmentAsCharge(a: CardAdjustment): Expense {
  return {
    id: -a.id,
    amount: Number(a.amount),
    currency: "MXN",
    category_id: null,
    card_id: a.card_id,
    payment_method: "credito",
    description: "Ajuste de saldo",
    merchant: null,
    spent_at: a.dated_on,
    raw_text: null,
    source: ADJUST_SOURCE,
    created_at: a.created_at,
    msi_months: null,
  };
}

/** Cargos reales de la tarjeta: gastos normales el día de la compra y mensualidades MSI en cada corte. */
function chargesOf(card: Card, expenses: Expense[]): Charge[] {
  return expenses
    .filter((e) => e.card_id === card.id)
    .flatMap((e): Charge[] =>
      isMsi(e)
        ? installmentsOf(e, card.cut_day).map((i) => ({ date: i.date, amount: i.amount, msi: true, adj: false }))
        : [{ date: e.spent_at, amount: Number(e.amount), msi: false, adj: e.source === ADJUST_SOURCE }],
    );
}

// ---------------------------------------------------------------------------
// Pagos a la tarjeta
// ---------------------------------------------------------------------------

export type PayState = "pagado" | "parcial" | "pendiente";

/** Margen para dar por pagado un estado (redondeos del banco). */
const PAID_TOLERANCE = 1;

/**
 * Lo pagado al estado de cuenta que cerró en `cut`: los pagos hechos después de ese corte
 * y hasta el siguiente (inclusive). Un pago el mismo día del corte abona al estado anterior.
 */
export function paidToward(card: Card, payments: Pick<CardPayment, "card_id" | "amount" | "paid_on">[], cut: string, upTo?: string): number {
  const end = card.cut_day ? cutAfter(cut, card.cut_day) : "9999-12-31";
  const limit = upTo && upTo < end ? upTo : end;
  const total = payments
    .filter((p) => p.card_id === card.id && p.paid_on > cut && p.paid_on <= limit)
    .reduce((s, p) => s + Number(p.amount), 0);
  return round2(total);
}

export function payState(amount: number, paid: number): PayState {
  if (amount <= 0 || paid >= amount - PAID_TOLERANCE) return "pagado";
  return paid > 0 ? "parcial" : "pendiente";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export type StatementInfo = {
  amount: number;
  /** Parte de mensualidades MSI. */
  msi: number;
  /** Parte que viene de ajustes de saldo (lo que ya debías). */
  adjust: number;
  cut: string;
  due: string;
  /** Negativo si la fecha límite ya pasó. */
  daysToDue: number;
  /** Pagos registrados a este estado. */
  paid: number;
  /** Lo que falta por pagar (0 si ya está cubierto). */
  remaining: number;
  state: PayState;
  /** Ya pasó la fecha límite y no está cubierto. */
  overdue: boolean;
};

export type CardStatus = {
  card: Card;
  /** Lo gastado desde el último corte (aún no te lo cobran). Incluye ajustes de saldo del ciclo. */
  cycleSpent: number;
  /** Parte de `cycleSpent` que viene de ajustes de saldo. */
  cycleAdjust: number;
  /** Fecha del último corte. */
  lastCut: string;
  /** Monto del estado de cuenta del último corte (aunque ya no se muestre). */
  lastAmount: number;
  cycleStart: string; // día siguiente al último corte
  nextCut: string;
  daysToCut: number;
  /**
   * Estado de cuenta del último corte: se muestra mientras su fecha límite no pase
   * o, si ya pasó, mientras no esté cubierto con pagos registrados.
   */
  statement: StatementInfo | null;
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
  /**
   * Deuda real aproximada: estado del último corte + lo gastado desde el corte − pagos registrados
   * desde el corte, más lo que falta por cargar de las compras a MSI.
   */
  debt: number;
  /** Lo pagado desde el último corte. */
  paidSinceCut: number;
  /** Lo que llevas para el pago del ciclo actual (lo gastado desde el corte menos lo pagado de más). */
  cycleOwed: number;
  /** Saldo que ya debías y se cobra después del próximo corte (ajustes con fecha futura). */
  laterAdjust: number;
  /** Uso de la línea de crédito con la deuda real. */
  utilization: number | null;
  /** Hoy está a 3 días o menos del corte reciente: las compras se pagan hasta dentro de ~50 días. */
  goodTimeToBuy: boolean;
};

export function cardStatus(
  card: Card,
  expenses: Expense[],
  today: string,
  payments: Pick<CardPayment, "card_id" | "amount" | "paid_on">[] = [],
): CardStatus | null {
  if (!card.cut_day || !card.payment_day) return null;
  const charges = chargesOf(card, expenses);
  const total = (from: string, toInclusive: string, only?: "msi" | "adj") =>
    charges
      .filter((c) => c.date > from && c.date <= toInclusive && (!only || c[only]))
      .reduce((s, c) => s + c.amount, 0);

  const last = lastCut(today, card.cut_day);
  const prev = cutBefore(last, card.cut_day);
  const next = cutAfter(last, card.cut_day);
  const dueLast = paymentFor(last, card.payment_day);
  const dueNext = paymentFor(next, card.payment_day);

  const cycleSpent = total(last, today);
  const lastAmount = round2(total(prev, last));
  const paidSinceCut = paidToward(card, payments, last, today);
  const remaining = Math.max(0, round2(lastAmount - paidSinceCut));
  const state = payState(lastAmount, paidSinceCut);
  const overdue = dueLast < today && state !== "pagado";
  const statement: StatementInfo | null =
    dueLast >= today || overdue
      ? {
          amount: lastAmount,
          msi: total(prev, last, "msi"),
          adjust: round2(total(prev, last, "adj")),
          cut: last,
          due: dueLast,
          daysToDue: daysBetween(today, dueLast),
          paid: paidSinceCut,
          remaining: state === "pagado" ? 0 : remaining,
          state,
          overdue,
        }
      : null;
  const nextDue = dueLast >= today ? dueLast : dueNext;

  const msiActive = expenses
    .filter((e) => e.card_id === card.id && isMsi(e))
    .map((e) => msiPlan(e, card.cut_day, today))
    .filter((p): p is MsiPlan => p !== null && p.remaining > 0)
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
  // El banco aparta de tu línea todo lo que falta de cada compra a meses.
  const msiPending = msiActive.reduce((s, p) => s + p.remainingAmount, 0);
  // Lo que ya debías y dijiste que se paga después del próximo corte.
  const laterAdjust = round2(charges.filter((c) => c.adj && c.date > today).reduce((s, c) => s + c.amount, 0));
  // Lo de cortes anteriores se da por pagado; lo pagado de más baja lo del ciclo actual.
  const owedNow = Math.max(0, lastAmount + cycleSpent - paidSinceCut);
  const debt = round2(owedNow + laterAdjust + msiPending);
  const cycleOwed = round2(statement && statement.remaining > 0 ? Math.max(0, owedNow - statement.remaining) : owedNow);

  return {
    card,
    cycleSpent,
    cycleAdjust: round2(total(last, today, "adj")),
    lastCut: last,
    lastAmount,
    cycleStart: addDays(last, 1),
    nextCut: next,
    daysToCut: daysBetween(today, next),
    statement,
    nextDue,
    daysToNextDue: daysBetween(today, nextDue),
    cycleDue: dueNext,
    msiNextCut: total(today, next, "msi"),
    msiActive,
    cycleProgress: Math.min(1, Math.max(0, daysBetween(last, today) / Math.max(1, daysBetween(last, next)))),
    debt,
    paidSinceCut,
    cycleOwed,
    laterAdjust,
    utilization: card.credit_limit ? debt / Number(card.credit_limit) : null,
    goodTimeToBuy: card.kind === "credito" && daysBetween(last, today) <= 3,
  };
}

/**
 * Ajustes para que la deuda de la app quede igual a la del banco.
 * `total`: lo que debes hoy, sin contar compras a meses que faltan por cargar.
 * `statementTarget`: de eso, lo que falta pagar del último estado de cuenta (null = dejarlo como está).
 * `nextTarget`: sin estado de cuenta pendiente, de eso lo que pagas en la próxima fecha límite
 * (null = todo va al ciclo actual). El resto se cobra después del próximo corte.
 * Devuelve hasta tres cargos (pueden ser negativos): uno en el día del último corte (estado de cuenta),
 * otro hoy (ciclo actual) y otro el día después del próximo corte (lo que se paga más adelante).
 */
export function balanceAdjustments(
  status: CardStatus,
  today: string,
  total: number,
  statementTarget: number | null,
  nextTarget: number | null = null,
): { dated_on: string; amount: number }[] {
  const st = status.statement;
  const paid = status.paidSinceCut;
  const currentRemaining = st ? st.remaining : 0;
  // Si el estado ya se pagó y venció, no se toca: todo va al ciclo actual.
  const target = st ? Math.min(Math.max(0, statementTarget ?? currentRemaining), Math.max(0, total)) : null;

  let deltaStatement = 0;
  if (target != null) {
    if (target > 0) deltaStatement = round2(paid + target - status.lastAmount);
    else if (currentRemaining > 0) deltaStatement = -currentRemaining;
  }

  const want = Math.max(0, total);
  // Lo que se cobra después del próximo corte: lo que no es del pago que viene.
  let laterWant = status.laterAdjust;
  if (want === 0) laterWant = 0;
  else if (!st && nextTarget != null) laterWant = want - Math.min(Math.max(0, nextTarget), want);
  else laterWant = Math.min(laterWant, want);
  const deltaLater = round2(laterWant - status.laterAdjust);

  // Deuda sin MSI ni lo de después, tras ajustar el estado: max(0, estado + ciclo − pagos).
  const before = status.lastAmount + deltaStatement + status.cycleSpent - paid;
  const wantNow = want - laterWant;
  const deltaCycle = round2(wantNow > 0 ? wantNow - before : before > 0 ? -before : 0);

  return [
    { dated_on: status.lastCut, amount: round2(deltaStatement) },
    { dated_on: today, amount: deltaCycle },
    { dated_on: addDays(status.nextCut, 1), amount: deltaLater },
  ].filter((r) => Math.abs(r.amount) >= 0.01);
}

export type StatementDue ={ card: Card; cut: string; due: string; amount: number; paid: number; state: PayState };

/**
 * Estados de cuenta cuya fecha límite cae en [from, toExclusive): lo que esa tarjeta te cobra en ese rango.
 * Necesita los gastos de la tarjeta desde ~2 meses antes de `from` (y las compras a MSI).
 */
export function statementsDueBetween(
  card: Card,
  expenses: Expense[],
  from: string,
  toExclusive: string,
  payments: Pick<CardPayment, "card_id" | "amount" | "paid_on">[] = [],
): StatementDue[] {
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
    if (amount > 0) {
      const rounded = round2(amount);
      const paid = paidToward(card, payments, cut);
      out.push({ card, cut, due, amount: rounded, paid, state: payState(rounded, paid) });
    }
  }
  return out;
}

/** Desde qué fecha hay que traer gastos normales para calcular todos los estados (las compras a MSI se traen todas). */
export function cardsLookbackStart(today: string): string {
  return addDays(today, -70);
}
