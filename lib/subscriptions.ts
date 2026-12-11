import { daysBetween } from "./cards";
import { addDays } from "./dates";
import { normalize } from "./parser/rules";
import type { Expense, Subscription } from "./types";

/**
 * Detección de suscripciones, sin IA. Fechas en YYYY-MM-DD.
 * Una suscripción es un cargo con el mismo comercio o descripción, monto parecido (±10%)
 * y día parecido (±5 días) en 2 o más meses seguidos, una sola vez por mes.
 */

export const AMOUNT_TOLERANCE = 0.1;
export const DAY_TOLERANCE = 5;
/** Si el último cargo tiene más de esto, la suscripción ya no está activa. */
const MAX_DAYS_SINCE_LAST = 45;

const KEY_FILLER = new Set([
  "pago", "pague", "cargo", "cobro", "suscripcion", "mensualidad", "mensual", "plan",
  "de", "del", "la", "el", "los", "las", "mi", "en", "con", "a", "al", "y",
]);

/** Clave para agrupar: comercio (o descripción) sin acentos, números ni palabras de relleno. */
export function subscriptionKey(e: Pick<Expense, "merchant" | "description">): string | null {
  const raw = e.merchant?.trim() || e.description?.trim() || "";
  const words = normalize(raw)
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !KEY_FILLER.has(w));
  const key = words.join(" ");
  return key && key !== "gasto" ? key : null;
}

function monthIndex(iso: string): number {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

function daysInMonth(y: number, m1: number): number {
  return new Date(Date.UTC(y, m1, 0)).getUTCDate();
}

/** Diferencia entre dos días del mes, dando la vuelta: el 30 y el 1 están a 2 días. */
export function dayDistance(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, 31 - d);
}

export function similarAmount(a: number, b: number): boolean {
  return Math.abs(a - b) <= AMOUNT_TOLERANCE * Math.max(a, b);
}

/** Primera fecha en o después de `from` que cae en ese día del mes (en meses cortos, su último día). */
export function nextChargeOn(day: number, from: string): string {
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  for (let i = 0; i < 3; i++) {
    const d = Math.min(day, daysInMonth(y, m));
    const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (iso >= from) return iso;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return from; // no ocurre
}

/**
 * Próximo cobro esperado. Si ya registraste el cargo de este mes (hasta 7 días antes de la fecha),
 * el próximo es el del mes siguiente.
 */
export function upcomingCharge(day: number, today: string, lastCharge: string | null): string {
  const d = nextChargeOn(day, today);
  if (lastCharge && lastCharge <= today && daysBetween(lastCharge, d) <= 7) return nextChargeOn(day, addDays(d, 1));
  return d;
}

export type DetectedSubscription = {
  key: string;
  name: string;
  /** Monto del último cargo. */
  amount: number;
  /** Día del mes del último cargo. */
  day: number;
  /** Meses seguidos en que apareció. */
  months: number;
  lastDate: string;
  nextDate: string;
  categoryId: number | null;
  cardId: number | null;
  /** Los cargos de la racha, del más reciente al más viejo. */
  charges: { date: string; amount: number }[];
};

type Row = Pick<Expense, "amount" | "spent_at" | "merchant" | "description" | "category_id" | "card_id" | "msi_months">;

export function detectSubscriptions(expenses: Row[], today: string): DetectedSubscription[] {
  const groups = new Map<string, Row[]>();
  for (const e of expenses) {
    if (e.msi_months != null || e.spent_at > today) continue; // las mensualidades MSI no son suscripciones
    const key = subscriptionKey(e);
    if (!key) continue;
    const g = groups.get(key);
    if (g) g.push(e);
    else groups.set(key, [e]);
  }

  const out: DetectedSubscription[] = [];
  for (const [key, rows] of groups) {
    rows.sort((a, b) => b.spent_at.localeCompare(a.spent_at));
    const latest = rows[0];
    if (daysBetween(latest.spent_at, today) > MAX_DAYS_SINCE_LAST) continue;

    const perMonth = new Map<number, Row[]>();
    for (const r of rows) {
      const k = monthIndex(r.spent_at);
      perMonth.set(k, [...(perMonth.get(k) ?? []), r]);
    }
    // Una suscripción se cobra una vez al mes; algo que compras seguido (Uber, Oxxo) no lo es.
    const once = (r: Row) => perMonth.get(monthIndex(r.spent_at))!.length === 1;
    if (!once(latest)) continue;

    const run: Row[] = [latest];
    for (;;) {
      const cur = run[run.length - 1];
      const prev = (perMonth.get(monthIndex(cur.spent_at) - 1) ?? []).find(
        (r) =>
          once(r) &&
          similarAmount(Number(r.amount), Number(cur.amount)) &&
          dayDistance(Number(r.spent_at.slice(8)), Number(cur.spent_at.slice(8))) <= DAY_TOLERANCE,
      );
      if (!prev) break;
      run.push(prev);
    }
    if (run.length < 2) continue;

    const day = Number(latest.spent_at.slice(8));
    const raw = latest.merchant?.trim() || latest.description.trim();
    out.push({
      key,
      name: raw.charAt(0).toUpperCase() + raw.slice(1),
      amount: Number(latest.amount),
      day,
      months: run.length,
      lastDate: latest.spent_at,
      nextDate: upcomingCharge(day, today, latest.spent_at),
      categoryId: latest.category_id,
      cardId: latest.card_id,
      charges: run.map((r) => ({ date: r.spent_at, amount: Number(r.amount) })),
    });
  }
  return out.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

export type SubscriptionView = {
  sub: Subscription;
  /** Monto actual: el del último cargo si se sigue detectando; si no, el que guardaste. */
  amount: number;
  nextDate: string;
  lastDate: string | null;
};

export type SubscriptionOverview = {
  confirmed: SubscriptionView[];
  /** Detectadas que aún no confirmas ni descartas. */
  candidates: DetectedSubscription[];
  discarded: Subscription[];
  monthly: number;
  annual: number;
};

/** Junta lo detectado con lo que ya decidiste. */
export function subscriptionOverview(saved: Subscription[], detected: DetectedSubscription[], today: string): SubscriptionOverview {
  const byKey = new Map(detected.map((d) => [d.key, d]));
  const decided = new Set(saved.map((s) => s.key));
  const confirmed = saved
    .filter((s) => s.status === "confirmada")
    .map((sub): SubscriptionView => {
      const d = byKey.get(sub.key);
      // Si cambió el precio, se usa el último cargo; el día guardado manda (lo puedes corregir).
      const amount = d ? d.amount : Number(sub.amount);
      const lastDate = d?.lastDate ?? null;
      return { sub, amount, lastDate, nextDate: upcomingCharge(sub.day, today, lastDate) };
    })
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const monthly = Math.round(confirmed.reduce((s, c) => s + c.amount, 0) * 100) / 100;
  return {
    confirmed,
    candidates: detected.filter((d) => !decided.has(d.key)),
    discarded: saved.filter((s) => s.status === "descartada"),
    monthly,
    annual: Math.round(monthly * 12 * 100) / 100,
  };
}
