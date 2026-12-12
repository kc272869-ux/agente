import { detectDate, extractAmounts, normalize } from "./parser/rules";
import type { Card } from "./types";

/**
 * Reconoce pagos a tarjetas de crédito en un mensaje, sin IA:
 * "pagué la nu 3,400", "abono a la bbva 2000", "pagué 3,400 a la nu", "pagué la tarjeta".
 * "pagué 300 de uber con la nu" NO es un pago: es un gasto hecho con la tarjeta.
 */

export type ParsedCardPayment = {
  /** null si dijo "la tarjeta" y tienes varias de crédito: hay que preguntar cuál. */
  cardId: number | null;
  /** null si no dijo monto: se usa lo que falta del estado de cuenta. */
  amount: number | null;
  date: string;
};

function escapeRe(s: string): string {
  return s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
}

/** Cómo puedes nombrar la tarjeta: nombre, banco, últimos 4 o una palabra del nombre ("la azul" por "BBVA Azul"). */
function keysOf(c: Card): string[] {
  const full = [c.name, c.bank, c.last4].filter((k): k is string => !!k).map((k) => normalize(k).trim()).filter(Boolean);
  const words = normalize(c.name).split(/\s+/).filter((w) => w.length >= 3);
  // Las más largas primero, para quitar "bbva azul" completo antes que "azul".
  return [...new Set([...full, ...words])].sort((a, b) => b.length - a.length);
}

const VERB = "(?:pague|abone|liquide|deposite|pago|abono)";
// Palabras que pueden ir entre el verbo y la tarjeta: "pagué el total de mi tarjeta nu".
const FILL = "(?:(?:a|al|de|del|la|el|mi|lo|que|debo|total|todo|saldo|minimo|tarjeta|credito)\\s+){0,5}";
const AMOUNT = "\\$?\\s?[\\d.,]+\\s*(?:mil|k)?\\s*(?:pesos\\s+)?";
// "pagué 850 a la de crédito de didi", "abono 500 a mi tarjeta de la nu"
const TO_CARD = "(?:a|al)\\s+(?:(?:la|mi|el|de|del|tarjeta|credito)\\s+){0,5}";

/** `k` ya es un patrón (usa escapeRe para texto literal). */
function mentions(norm: string, k: string): boolean {
  return (
    new RegExp(`\\b${VERB}\\s+${FILL}${k}\\b`).test(norm) ||
    new RegExp(`\\b${VERB}\\s+${AMOUNT}${TO_CARD}${k}\\b`).test(norm)
  );
}

export function detectCardPayment(text: string, cards: Card[], today: string): ParsedCardPayment | null {
  const norm = normalize(text);
  // "con la nu" es pagar algo usando la tarjeta, no pagarle a la tarjeta.
  if (!new RegExp(`\\b${VERB}\\b`).test(norm)) return null;
  const credit = cards.filter((c) => c.kind === "credito");
  if (credit.length === 0) return null;

  let card: Card | null = null;
  let matchedKeys: string[] = [];
  for (const c of credit) {
    const keys = keysOf(c);
    if (keys.some((k) => mentions(norm, escapeRe(k)))) {
      card = c;
      matchedKeys = keys;
      break;
    }
  }
  let ambiguous = false;
  if (!card) {
    if (!mentions(norm, "tarjeta(?: de credito)?")) return null;
    // "pagué la tarjeta 3,400 de la nu": la tarjeta se nombra más adelante.
    const named = credit.filter((c) =>
      keysOf(c).some((k) => new RegExp(`(?<!\\bcon (?:la |mi |el )?)\\b${escapeRe(k)}\\b`).test(norm)),
    );
    const pick = credit.length === 1 ? credit[0] : named.length === 1 ? named[0] : null;
    if (pick) {
      card = pick;
      matchedKeys = keysOf(pick);
    } else ambiguous = true;
  }

  // Quita el nombre y los últimos 4 dígitos para que "1234" no se lea como monto.
  let rest = norm;
  for (const k of matchedKeys) rest = rest.replace(new RegExp(`\\b${escapeRe(k)}\\b`, "g"), " ");
  const amount = extractAmounts(rest)[0] ?? null;
  if (amount != null && amount >= 10_000_000) return null;

  return { cardId: ambiguous ? null : card!.id, amount, date: detectDate(norm, today) };
}
