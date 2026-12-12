import "server-only";
import { getCards, getCategories, getLoans, getMerchantRule, insertExpenses } from "./db";
import { todayISO } from "./dates";
import { loanBalances } from "./loans";
import { parseExpenses } from "./parser";
import type { Card, Category, ParsedExpense } from "./types";

export type IngestSource = "telegram" | "web" | "voz" | "foto" | "atajo";

/** Personas con préstamos abiertos (si aún no existe la tabla, ninguna). */
export async function openLoanPeople(): Promise<string[]> {
  try {
    return loanBalances(await getLoans()).map((b) => b.person);
  } catch {
    return [];
  }
}

/**
 * Texto libre → lo que la IA entendió, con los gastos ya guardados.
 * Ingresos, pagos de tarjeta, préstamos y preguntas se regresan para que quien llama decida qué hacer.
 */
export async function ingestText(text: string, source: IngestSource) {
  const [cats, cards, people] = await Promise.all([getCategories(), getCards(), openLoanPeople()]);
  const parsed = await parseExpenses(text, cats.map((c) => c.name), todayISO(), cards, people);
  const { expenses, ...rest } = parsed;
  return { ...(await saveParsed(expenses, text, source, cats, cards)), ...rest };
}

/**
 * Guarda gastos ya interpretados (de texto, voz o un ticket):
 * aplica lo aprendido por comercio, resuelve la tarjeta y marca los "a meses" sin plazo.
 */
export async function saveParsed(parsed: ParsedExpense[], rawText: string, source: IngestSource, cats: Category[], cards: Card[]) {
  if (parsed.length === 0) return { saved: [], cats, cards, askMsi: [] as number[] };

  const creditCards = cards.filter((c) => c.kind === "credito");
  const debitCards = cards.filter((c) => c.kind === "debito");

  const items = await Promise.all(
    parsed.map(async (p) => {
      // Lo aprendido por comercio tiene prioridad sobre lo que adivinó el parser.
      const key = p.merchant || p.description;
      const learned = key ? await getMerchantRule(key) : null;
      const byName = cats.find((c) => c.name.toLowerCase() === p.category.toLowerCase())?.id ?? null;

      // Tarjeta: la mencionada; si no, la única de ese tipo.
      // A meses solo se compra con crédito.
      const method = p.msi_months != null ? "credito" : p.payment_method;
      let card = cards.find((c) => c.name === p.card) ?? null;
      if (!card && method === "credito" && creditCards.length === 1) card = creditCards[0];
      if (!card && method === "debito" && debitCards.length === 1) card = debitCards[0];

      return {
        ...p,
        payment_method: card ? card.kind : method,
        category_id: learned ?? byName,
        card_id: card?.id ?? null,
      };
    }),
  );
  const saved = await insertExpenses(items, rawText, source);
  // Dijo "a meses" sin decir cuántos: se guarda normal y el bot pregunta el plazo.
  const askMsi = saved.filter((_, i) => items[i].msi_months === 0).map((e) => e.id);
  return { saved, cats, cards, askMsi };
}
