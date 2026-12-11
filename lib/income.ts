import { daysBetween, type StatementDue } from "./cards";
import { addDays, nextMonthStart } from "./dates";
import { extractAmounts, normalize } from "./parser/rules";
import type { Income, Recurrence } from "./types";

/** Lógica pura de ingresos y "cuánto me queda". Fechas en YYYY-MM-DD. */

function daysInMonth(y: number, m1: number): number {
  return new Date(Date.UTC(y, m1, 0)).getUTCDate();
}

function iso(y: number, m1: number, d: number): string {
  // Normaliza meses fuera de rango (13 → enero del año siguiente).
  const dt = new Date(Date.UTC(y, m1 - 1, 1, 12));
  const yy = dt.getUTCFullYear();
  const mm = dt.getUTCMonth() + 1;
  return `${yy}-${String(mm).padStart(2, "0")}-${String(Math.min(d, daysInMonth(yy, mm))).padStart(2, "0")}`;
}

function parts(date: string): [number, number, number] {
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10))];
}

/** Fechas de pago de un ingreso recurrente alrededor de `date` (dos meses antes y después). */
function occurrencesAround(rec: Exclude<Recurrence, "unica">, anchor: string, date: string): string[] {
  const [y, m] = parts(date);
  const out: string[] = [];
  if (rec === "quincenal") {
    for (let k = -2; k <= 2; k++) out.push(iso(y, m + k, 15), iso(y, m + k, 31));
  } else if (rec === "mensual") {
    const day = parts(anchor)[2];
    for (let k = -2; k <= 2; k++) out.push(iso(y, m + k, day));
  } else {
    // semanal: cada 7 días desde el ancla
    const offset = ((daysBetween(anchor, date) % 7) + 7) % 7;
    const base = addDays(date, -offset); // ocurrencia en o antes de `date`
    for (let k = -9; k <= 9; k++) out.push(addDays(base, 7 * k));
  }
  return out.sort();
}

/** Próxima fecha de pago estrictamente después de `date`. */
export function nextOccurrence(rec: Exclude<Recurrence, "unica">, anchor: string, date: string): string {
  return occurrencesAround(rec, anchor, date).find((d) => d > date)!;
}

/** Última fecha de pago en o antes de `date`. */
export function prevOccurrence(rec: Exclude<Recurrence, "unica">, anchor: string, date: string): string {
  return occurrencesAround(rec, anchor, date).filter((d) => d <= date).pop()!;
}

export type IncomePeriod = {
  start: string;
  /** Día en que llega el próximo ingreso (o el 1 del mes siguiente si no hay recurrentes). Exclusivo. */
  next: string;
  /** Nombre del ingreso que se espera, o null si el periodo es el mes. */
  nextName: string | null;
  basis: "recurrente" | "mes";
};

/**
 * Periodo actual para "cuánto me queda".
 * Con ingresos recurrentes: del último pago esperado al siguiente (el más cercano de todos).
 * Solo ingresos sueltos (o ninguno): el mes calendario.
 */
export function incomePeriod(incomes: Income[], today: string): IncomePeriod {
  // La fila más reciente de cada ingreso recurrente (por nombre) define cuándo se repite.
  const sources = new Map<string, Income>();
  for (const i of incomes) {
    if (i.recurrence === "unica" || i.received_on > today) continue;
    const key = `${normalize(i.name)}|${i.recurrence}`;
    const cur = sources.get(key);
    if (!cur || i.received_on > cur.received_on) sources.set(key, i);
  }
  let best: IncomePeriod | null = null;
  for (const s of sources.values()) {
    const rec = s.recurrence as Exclude<Recurrence, "unica">;
    const next = nextOccurrence(rec, s.received_on, today);
    if (!best || next < best.next) {
      best = { start: prevOccurrence(rec, s.received_on, today), next, nextName: s.name, basis: "recurrente" };
    }
  }
  return best ?? { start: `${today.slice(0, 7)}-01`, next: nextMonthStart(today), nextName: null, basis: "mes" };
}

export type LeftToSpend = {
  period: IncomePeriod;
  income: number;
  /** Gastos del periodo que ya salieron de tu dinero (efectivo, débito, transferencia). */
  spent: number;
  /** Pagos de tarjeta que vencen en el periodo (ya pagados o por pagar antes del próximo ingreso). */
  cardPayments: number;
  cardItems: StatementDue[];
  /** Lo comprado con crédito en el periodo: se resta cuando venza el pago de la tarjeta (informativo). */
  creditInPeriod: number;
  left: number;
  /** Días que faltan contando hoy, hasta el día antes del próximo ingreso. */
  days: number;
  perDay: number;
};

/**
 * ingresos del periodo − gastos del periodo − pagos de tarjeta que vencen antes del próximo ingreso.
 * Las compras con tarjeta de crédito no cuentan como gasto al comprarlas: cuentan cuando vence
 * su pago. Así no se restan dos veces (compra + pago de la tarjeta).
 */
export function leftToSpend(args: {
  incomes: Income[];
  /** Lo que cuenta como gasto en el periodo (lib/spending.ts), con tarjeta o sin ella. */
  spending: { amount: number; payment_method: string; card_id: number | null; spent_at: string }[];
  /** Ids de las tarjetas de crédito (sus compras se cuentan por su pago). */
  creditCardIds: number[];
  statements: StatementDue[];
  today: string;
}): LeftToSpend {
  const period = incomePeriod(args.incomes, args.today);
  const inPeriod = (d: string) => d >= period.start && d <= args.today;
  const isCredit = (e: { payment_method: string; card_id: number | null }) =>
    e.card_id != null ? args.creditCardIds.includes(e.card_id) : e.payment_method === "credito";

  const income = round(args.incomes.filter((i) => inPeriod(i.received_on)).reduce((s, i) => s + Number(i.amount), 0));
  const periodSpending = args.spending.filter((e) => inPeriod(e.spent_at));
  const spent = round(periodSpending.filter((e) => !isCredit(e)).reduce((s, e) => s + Number(e.amount), 0));
  const creditInPeriod = periodSpending.filter(isCredit).reduce((s, e) => s + Number(e.amount), 0);
  const cardItems = args.statements.filter((s) => s.due >= period.start && s.due < period.next);
  const cardPayments = round(cardItems.reduce((s, c) => s + c.amount, 0));
  const left = round(income - spent - cardPayments);
  const days = Math.max(1, daysBetween(args.today, period.next));
  return {
    period,
    income,
    spent,
    cardPayments,
    cardItems,
    creditInPeriod: round(creditInPeriod),
    left,
    days,
    perDay: left > 0 ? Math.floor((left / days) * 100) / 100 : 0,
  };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Reconocer ingresos en mensajes: "me pagaron 9,500", "ingreso 9,500 quincena"
// ---------------------------------------------------------------------------

const INCOME_PATTERNS = [
  /\bme (?:pagaron|depositaron|transfirieron|cayo|llego|dieron)\b/,
  /\b(?:cobre|recibi|gane)\b/,
  /\bingreso\b/,
  /\b(?:sueldo|nomina|quincena)\b.*\b(?:llego|cayo|deposito|pagaron)\b/,
  /\bvendi\b/,
];

export type ParsedIncome = { amount: number; name: string; recurrence: Recurrence; date: string };

/** Detecta si el mensaje es un ingreso, sin IA. null si no lo es (y se trata como gasto). */
export function detectIncome(text: string, today: string): ParsedIncome | null {
  const norm = normalize(text);
  if (!INCOME_PATTERNS.some((re) => re.test(norm))) return null;
  // "pagué la quincena de la muchacha" es un gasto.
  if (/\b(?:pague|gaste|compre)\b/.test(norm)) return null;
  const amount = extractAmounts(text)[0];
  if (!amount) return null;

  // Solo se vuelve recurrente si lo dice claro. "Me pagaron 500 esta semana" sigue siendo suelto.
  let recurrence: Recurrence = "unica";
  if (/\bquincena(?:l)?\b/.test(norm)) recurrence = "quincenal";
  else if (/\b(?:semanal|cada semana|la semana|mi semana)\b/.test(norm)) recurrence = "semanal";
  else if (/\b(?:mensual|cada mes|el mes|sueldo del mes)\b/.test(norm)) recurrence = "mensual";

  const date = /\bantier\b/.test(norm) ? addDays(today, -2) : /\bayer\b/.test(norm) ? addDays(today, -1) : today;
  return { amount, name: incomeName(text, norm, recurrence), recurrence, date };
}

const NAME_STOP = /\b(pesos|mil|ayer|hoy|antier|quincena|semana|mes)\b/g;

function incomeName(text: string, norm: string, rec: Recurrence): string {
  if (rec === "quincenal") return "Quincena";
  if (/\b(?:sueldo|nomina)\b/.test(norm)) return "Sueldo";
  // "me pagaron 2,000 de la chamba" → "Chamba"; se toma del texto original para conservar acentos.
  const m = text.toLowerCase().match(/\b(?:de|por|del)\s+(?:la |el |los |las |un |una |mi |unos |unas )?([a-záéíóúñü]+(?: [a-záéíóúñü]+)?)/);
  const word = m?.[1]?.replace(NAME_STOP, "").trim();
  if (word && word.length > 2) return word.charAt(0).toUpperCase() + word.slice(1);
  if (/\bvendi\b/.test(norm)) return "Venta";
  if (rec === "semanal") return "Pago semanal";
  if (rec === "mensual") return "Sueldo";
  return "Ingreso";
}
