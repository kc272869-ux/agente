import { normalize } from "./parser/rules";

/**
 * Préstamos entre personas. No son gastos ni ingresos.
 * Cada movimiento se guarda con signo: positivo = esa persona te debe más; negativo = te debe menos (o tú le debes).
 */

export const LOAN_DIRECTIONS = ["le_preste", "me_pago", "me_prestaron", "le_pague"] as const;
export type LoanDirection = (typeof LOAN_DIRECTIONS)[number];

export type Loan = {
  id: number;
  person: string;
  amount: number;
  dated_on: string;
  raw_text: string | null;
  source: string;
  created_at: string;
};

/** Monto con signo según quién le debe a quién. */
export function signedAmount(direction: LoanDirection, amount: number): number {
  return direction === "le_preste" || direction === "le_pague" ? amount : -amount;
}

/** "ana", "Ana " → "Ana": el mismo nombre siempre igual, para que se sumen. */
export function personName(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ").slice(0, 40);
  return clean
    .split(" ")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

export function personKey(name: string): string {
  return normalize(name).trim().replace(/\s+/g, " ");
}

// ---------------------------------------------------------------------------
// Reconocer préstamos sin IA: frases claras, para no gastar cuota de Gemini
// ---------------------------------------------------------------------------

const A = "\\$?\\s?(\\d[\\d.,]*\\s*(?:mil|k)?)";
const N = "([a-zñáéíóúü]+(?:\\s+[a-zñáéíóúü]+)?)";
const NAME_STOP = new Set(["pesos", "peso", "ayer", "hoy", "antier", "mil", "de", "que", "lo", "le", "me", "en", "y", "el", "la"]);

type Found = { person: string; amount: number; direction: LoanDirection };

function cleanPerson(raw: string): string | null {
  const words = raw.split(/\s+/).filter(Boolean);
  if (words[0] === "mi" || words[0] === "a") words.shift();
  while (words.length && NAME_STOP.has(words[words.length - 1])) words.pop();
  if (!words.length || NAME_STOP.has(words[0]) || words[0].length < 2) return null;
  return personName(words.join(" "));
}

function money(s: string): number | null {
  const m = s.replace(/\s+/g, "").match(/^(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(mil|k)?$/);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
  return n > 0 && n < 10_000_000 ? n : null;
}

/**
 * "le presté 500 a Ana", "Ana me devolvió 200", "me prestó 1000 Juan".
 * "Ana me pagó 200" solo cuenta si Ana tiene un préstamo abierto (si no, puede ser un ingreso).
 */
export function detectLoan(text: string, knownPeople: string[] = []): Found | null {
  const low = text.toLowerCase().replace(/[¡!¿?.]/g, " ").replace(/\s+/g, " ").trim();
  const known = new Set(knownPeople.map(personKey));
  const tries: [RegExp, LoanDirection, "pa" | "ap", boolean][] = [
    [new RegExp(`\\b(?:le\\s+)?prest[eé]\\s+${A}\\s+(?:pesos\\s+)?a\\s+${N}`), "le_preste", "ap", false],
    [new RegExp(`\\b(?:le\\s+)?prest[eé]\\s+a\\s+${N}\\s+${A}`), "le_preste", "pa", false],
    [new RegExp(`\\bme\\s+prest[oó]\\s+${N}\\s+${A}`), "me_prestaron", "pa", false],
    [new RegExp(`\\bme\\s+prest[oó]\\s+${A}\\s+(?:pesos\\s+)?${N}`), "me_prestaron", "ap", false],
    [new RegExp(`\\b${N}\\s+me\\s+prest[oó]\\s+${A}`), "me_prestaron", "pa", false],
    [new RegExp(`\\b${N}\\s+me\\s+(?:devolvi[oó]|regres[oó])\\s+${A}`), "me_pago", "pa", false],
    [new RegExp(`\\b${N}\\s+me\\s+pag[oó]\\s+${A}`), "me_pago", "pa", true],
    [new RegExp(`\\ble\\s+(?:devolv[ií]|regres[eé])\\s+${A}\\s+(?:pesos\\s+)?a\\s+${N}`), "le_pague", "ap", false],
    [new RegExp(`\\ble\\s+(?:devolv[ií]|regres[eé])\\s+a\\s+${N}\\s+${A}`), "le_pague", "pa", false],
    [new RegExp(`\\ble\\s+pagu[eé]\\s+${A}\\s+(?:pesos\\s+)?a\\s+${N}`), "le_pague", "ap", true],
    [new RegExp(`\\ble\\s+pagu[eé]\\s+a\\s+${N}\\s+${A}`), "le_pague", "pa", true],
  ];
  for (const [re, direction, order, needsKnown] of tries) {
    const m = low.match(re);
    if (!m) continue;
    const [rawPerson, rawAmount] = order === "pa" ? [m[1], m[2]] : [m[2], m[1]];
    const person = cleanPerson(rawPerson);
    const amount = money(rawAmount);
    if (!person || !amount) continue;
    if (needsKnown && !known.has(personKey(person))) continue;
    return { person, amount, direction };
  }
  return null;
}

export type LoanBalance ={ person: string; balance: number; last: string };

/** Saldo por persona; sin los que ya quedaron en cero. Primero quien más te debe. */
export function loanBalances(loans: Pick<Loan, "person" | "amount" | "dated_on">[]): LoanBalance[] {
  const map = new Map<string, LoanBalance>();
  for (const l of loans) {
    const k = personKey(l.person);
    const cur = map.get(k) ?? { person: l.person, balance: 0, last: l.dated_on };
    cur.balance = Math.round((cur.balance + Number(l.amount)) * 100) / 100;
    if (l.dated_on >= cur.last) {
      cur.last = l.dated_on;
      cur.person = l.person;
    }
    map.set(k, cur);
  }
  return [...map.values()].filter((b) => Math.abs(b.balance) >= 0.01).sort((a, b) => b.balance - a.balance);
}
