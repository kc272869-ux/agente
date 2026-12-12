import { addDays } from "./dates";
import { normalize } from "./parser/rules";
import type { SpendItem } from "./spending";
import type { Card, Category } from "./types";

/**
 * Preguntas sobre tus gastos: la IA solo traduce la pregunta a estos filtros;
 * las sumas se hacen aquí, con tus datos, para que nunca invente cifras.
 */

export const QUESTION_TOPICS = ["gastos", "queda", "tarjetas", "ingresos", "suscripciones", "presupuesto", "prestamos", "otro"] as const;
export type QuestionTopic = (typeof QUESTION_TOPICS)[number];

export const GROUP_BY = ["nada", "categoria", "comercio", "dia", "tarjeta"] as const;
export type GroupBy = (typeof GROUP_BY)[number];

export type SpendingQuery = {
  from: string;
  /** Inclusivo. */
  to: string;
  category: string | null;
  merchant: string | null;
  card: string | null;
  groupBy: GroupBy;
  comparePrevious: boolean;
};

export type ParsedQuestion = { topic: QuestionTopic } & SpendingQuery;

/** Rango más largo que se consulta: poco más de un año. */
const MAX_DAYS = 400;

/** Fechas válidas, nunca en el futuro y con un rango razonable. Sin fechas: este mes. */
export function cleanRange(from: string | null, to: string | null, today: string): { from: string; to: string } {
  const ok = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  let t = ok(to) ?? today;
  if (t > today) t = today;
  let f = ok(from) ?? `${t.slice(0, 7)}-01`;
  if (f > t) f = t;
  if (f < addDays(t, -MAX_DAYS)) f = addDays(t, -MAX_DAYS);
  return { from: f, to: t };
}

export function matchesQuery(e: SpendItem, q: Pick<SpendingQuery, "category" | "merchant" | "card">, cats: Category[], cards: Card[]): boolean {
  if (q.category) {
    const cat = cats.find((c) => c.id === e.category_id);
    if (!cat || cat.name !== q.category) return false;
  }
  if (q.card) {
    const card = cards.find((c) => c.id === e.card_id);
    if (!card || card.name !== q.card) return false;
  }
  if (q.merchant) {
    const needle = normalize(q.merchant).trim();
    const hay = normalize(`${e.merchant ?? ""} ${e.description ?? ""}`);
    if (needle && !hay.includes(needle)) return false;
  }
  return true;
}

export type Group = { label: string; total: number; count: number };

export type SpendingAnswer = {
  total: number;
  count: number;
  groups: Group[];
  /** Mismo número de días justo antes, si se pidió comparar. */
  previous: number | null;
};

const WEEKDAY = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

function groupLabel(e: SpendItem, by: GroupBy, cats: Category[], cards: Card[]): string {
  if (by === "categoria") return cats.find((c) => c.id === e.category_id)?.name ?? "Sin categoría";
  if (by === "tarjeta") return cards.find((c) => c.id === e.card_id)?.name ?? "Sin tarjeta";
  if (by === "dia") {
    const dow = new Date(`${e.spent_at}T12:00:00Z`).getUTCDay();
    return `${WEEKDAY[dow]} ${Number(e.spent_at.slice(8))}`;
  }
  const raw = (e.merchant || e.description || "Sin nombre").trim();
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * `items`: lo que cuenta como gasto desde el inicio del periodo anterior (si se compara) hasta `to`.
 */
export function answerSpending(items: SpendItem[], q: SpendingQuery, cats: Category[], cards: Card[]): SpendingAnswer {
  const match = items.filter((e) => matchesQuery(e, q, cats, cards));
  const inRange = match.filter((e) => e.spent_at >= q.from && e.spent_at <= q.to);
  const total = round(inRange.reduce((s, e) => s + Number(e.amount), 0));

  let previous: number | null = null;
  if (q.comparePrevious) {
    const [pf, pt] = previousRange(q.from, q.to);
    previous = round(match.filter((e) => e.spent_at >= pf && e.spent_at <= pt).reduce((s, e) => s + Number(e.amount), 0));
  }

  const groups: Group[] = [];
  if (q.groupBy !== "nada") {
    const map = new Map<string, Group>();
    for (const e of inRange) {
      const label = groupLabel(e, q.groupBy, cats, cards);
      const key = normalize(label);
      const g = map.get(key) ?? { label, total: 0, count: 0 };
      g.total = round(g.total + Number(e.amount));
      g.count += 1;
      map.set(key, g);
    }
    groups.push(...map.values());
    if (q.groupBy === "dia") groups.reverse();
    else groups.sort((a, b) => b.total - a.total);
  }
  return { total, count: inRange.length, groups, previous };
}

/** El periodo del mismo largo justo antes. */
export function previousRange(from: string, to: string): [string, string] {
  const days = Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
  return [addDays(from, -days), addDays(from, -1)];
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
