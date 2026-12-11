import { addDays, lastWeekday } from "../dates";
import type { ParsedExpense, PaymentMethod } from "../types";

/** Parser sin IA: se usa como respaldo si Gemini falla o no hay API key. */

export function normalize(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const METHOD_PATTERNS: [RegExp, PaymentMethod][] = [
  [/\b(efectivo|cash|en fisico)\b/, "efectivo"],
  [/\b(debito|tdd)\b/, "debito"],
  [/\b(credito|tdc|amex|msi)\b/, "credito"],
  [/\b(transferencia|transferi|spei|transfer)\b/, "transferencia"],
  [/\btarjeta\b/, "credito"],
];

// Palabras clave → categoría (nombres deben existir en la tabla categories).
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Comida: [
    "taco", "tacos", "comida", "comer", "desayuno", "almuerzo", "cena", "torta", "tortas", "pizza",
    "hamburguesa", "sushi", "restaurante", "cafe", "starbucks", "pan", "antojo", "elote", "quesadilla",
    "tamal", "tamales", "pollo", "mcdonalds", "kfc", "dominos", "rappi", "didi food", "uber eats",
    "helado", "postre", "refresco", "agua", "botana", "cerveza", "chela", "chelas", "bar",
  ],
  Despensa: ["super", "supermercado", "despensa", "walmart", "soriana", "chedraui", "costco", "sams", "oxxo", "mercado", "bodega aurrera", "aurrera", "la comer", "heb", "tienda", "abarrotes", "fruta", "verdura"],
  Transporte: ["uber", "didi", "taxi", "gasolina", "gas", "metro", "metrobus", "camion", "pasaje", "estacionamiento", "caseta", "peaje", "cabify", "bici", "ecobici", "vuelo", "avion", "autobus"],
  "Hogar y servicios": ["renta", "luz", "cfe", "agua potable", "internet", "telmex", "izzi", "totalplay", "telefono", "celular", "recarga", "predial", "limpieza", "mantenimiento", "gas lp"],
  Salud: ["farmacia", "medicina", "medicamento", "doctor", "medico", "consulta", "dentista", "hospital", "analisis", "gym", "gimnasio", "similares", "guadalajara"],
  Entretenimiento: ["cine", "cinepolis", "cinemex", "concierto", "fiesta", "boletos", "juego", "videojuego", "steam", "salida", "antro", "museo", "viaje"],
  Ropa: ["ropa", "zapatos", "tenis", "playera", "camisa", "pantalon", "zara", "shein", "liverpool", "vestido", "chamarra"],
  Suscripciones: ["netflix", "spotify", "disney", "hbo", "max", "prime", "amazon prime", "youtube premium", "icloud", "chatgpt", "suscripcion", "apple music", "xbox", "playstation plus"],
  Educación: ["libro", "libros", "curso", "colegiatura", "escuela", "universidad", "udemy", "papeleria", "utiles", "clase", "clases"],
};

const FILLER = new Set([
  "gaste", "gasto", "gastamos", "pague", "pago", "compre", "compra", "fueron", "fue", "me", "costo", "costaron",
  "en", "de", "del", "con", "el", "la", "los", "las", "un", "una", "unos", "unas", "por", "para", "al", "a",
  "pesos", "peso", "mxn", "varo", "varos", "baros", "mil", "y", "hoy", "ayer", "antier", "anteayer",
  "efectivo", "tarjeta", "debito", "credito", "transferencia", "tdd", "tdc", "spei", "cash", "mi", "mis",
  "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo", "pasado",
]);

/** Encuentra montos: "$1,200", "45.50", "2 mil", "1.5k". */
const AMOUNT_RE = /\$?\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(mil|k)?\b/g;

export function extractAmounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    let n = Number(m[1].replace(/,/g, ""));
    if (m[2]) n *= 1000;
    if (n > 0) out.push(n);
  }
  return out;
}

export function detectMethod(norm: string): PaymentMethod | null {
  for (const [re, method] of METHOD_PATTERNS) if (re.test(norm)) return method;
  return null;
}

export function detectDate(norm: string, today: string): string {
  if (/\b(antier|anteayer|antes de ayer)\b/.test(norm)) return addDays(today, -2);
  if (/\bayer\b/.test(norm)) return addDays(today, -1);
  const wd = norm.match(/\b(?:el )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
  if (wd) return lastWeekday(today, wd[1]) ?? today;
  return today;
}

export function detectCategory(norm: string, categoryNames: string[]): string {
  let best: { name: string; len: number } | null = null;
  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
    if (!categoryNames.includes(cat)) continue;
    for (const w of words) {
      const re = new RegExp(`\\b${w}\\b`);
      if (re.test(norm) && (!best || w.length > best.len)) best = { name: cat, len: w.length };
    }
  }
  // Coincidencia directa con nombres de categorías personalizadas.
  for (const name of categoryNames) {
    const n = normalize(name);
    if (norm.includes(n) && (!best || n.length > best.len)) best = { name, len: n.length };
  }
  return best?.name ?? (categoryNames.includes("Otros") ? "Otros" : categoryNames[0] ?? "Otros");
}

function removeWords(segment: string, card: CardHint): string {
  const words = new Set([card.name, card.bank, card.last4].filter(Boolean).flatMap((k) => normalize(k!).split(/\s+/)));
  return segment.split(/\s+/).filter((w) => !words.has(normalize(w))).join(" ");
}

function cleanDescription(segment: string): string {
  const words = segment
    .replace(AMOUNT_RE, " ")
    .replace(/[$.,!¡¿?]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(normalize(w)));
  return words.join(" ").trim();
}

/** Divide "café 45 y pan 30" en segmentos, cada uno con su monto. */
function splitSegments(text: string): string[] {
  const parts = text.split(/\s+y\s+|;|\n|,\s+/i).map((p) => p.trim()).filter(Boolean);
  const withAmount = parts.filter((p) => extractAmounts(p).length > 0);
  if (withAmount.length > 1 && withAmount.length === parts.length) return parts;
  return [text];
}

export type CardHint = { name: string; bank: string | null; last4: string | null; kind: "credito" | "debito" };

function escapeRe(s: string): string {
  return s.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&");
}

/** Busca la tarjeta mencionada por nombre, banco o últimos 4 dígitos. */
export function detectCard(norm: string, cards: CardHint[]): CardHint | null {
  for (const c of cards) {
    const keys = [c.name, c.bank, c.last4].filter(Boolean).map((k) => normalize(k!));
    if (keys.some((k) => new RegExp(`\\b${escapeRe(k)}\\b`).test(norm))) return c;
  }
  return null;
}

// Meses sin intereses. El grupo 1, si existe, es el número de meses.
// Van de más a menos específico; "a 12 meses" exige la "a" para no confundir "renta de 3 meses".
const MSI_PATTERNS: RegExp[] = [
  /\b(?:a\s+)?(\d{1,2})\s*msi\b/i,
  /\b(?:a\s+)?(\d{1,2})\s+meses\s+sin\s+intereses\b/i,
  /\ba\s+(\d{1,2})\s+meses\b/i,
  /\b(?:a\s+)?meses\s+sin\s+intereses\b/i,
  /\b(?:a\s+)?msi\b/i,
];

/**
 * Busca "12 MSI", "a 12 meses", "a meses sin intereses".
 * Devuelve los meses (0 si no dijo cuántos o el número no es válido) y el texto sin esa frase,
 * para que el "12" no se confunda con el monto ni quede en la descripción.
 */
export function extractMsi(text: string): { months: number | null; text: string } {
  for (const re of MSI_PATTERNS) {
    const m = text.match(re);
    if (!m) continue;
    const n = m[1] ? Number(m[1]) : 0;
    return { months: n >= 2 && n <= 48 ? n : 0, text: text.replace(re, " ").replace(/\s+/g, " ").trim() };
  }
  return { months: null, text };
}

export function parseWithRules(
  input: string,
  categoryNames: string[],
  today: string,
  cards: CardHint[] = [],
): ParsedExpense[] {
  const { months: msi, text } = extractMsi(input);
  const normAll = normalize(text);
  const globalCard = detectCard(normAll, cards);
  const globalMethod = detectMethod(normAll) ?? globalCard?.kind ?? "efectivo";
  const date = detectDate(normAll, today);

  const results: ParsedExpense[] = [];
  for (const seg of splitSegments(text)) {
    const amounts = extractAmounts(seg);
    if (amounts.length === 0) continue;
    const norm = normalize(seg);
    const card = detectCard(norm, cards) ?? globalCard;
    const description = cleanDescription(card ? removeWords(seg, card) : seg) || "Gasto";
    results.push({
      amount: amounts[0],
      category: detectCategory(norm, categoryNames),
      payment_method: detectMethod(norm) ?? card?.kind ?? globalMethod,
      description,
      merchant: null,
      date,
      card: card?.name ?? null,
      msi_months: null,
    });
  }

  // Los meses aplican a la compra más grande del mensaje, y solo existen con crédito.
  if (msi !== null && results.length > 0) {
    const big = results.reduce((a, b) => (b.amount > a.amount ? b : a));
    big.msi_months = msi;
    big.payment_method = "credito";
  }
  return results;
}
