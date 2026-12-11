import type { ParsedExpense } from "../types";
import { parseWithGemini } from "./gemini";
import { parseWithRules, type CardHint } from "./rules";

export type ParseResult = { expenses: ParsedExpense[]; engine: "gemini" | "reglas" };

/** 2..48 meses, 0 = "a meses" sin número, null = no es a meses. */
export function validMsi(n: number | null | undefined): number | null {
  if (n == null) return null;
  if (n === 0) return 0;
  return Number.isInteger(n) && n >= 2 && n <= 48 ? n : null;
}

/** Intenta con Gemini (gratis); si falla o no hay key, usa reglas. */
export async function parseExpenses(
  text: string,
  categoryNames: string[],
  today: string,
  cards: CardHint[] = [],
): Promise<ParseResult> {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    try {
      const expenses = await parseWithGemini(text, categoryNames, today, cards);
      const valid = expenses.map((e) => ({
        ...e,
        date: /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.date <= today ? e.date : today,
        msi_months: validMsi(e.msi_months),
      }));
      return { expenses: valid, engine: "gemini" };
    } catch (err) {
      console.error("Gemini falló, usando reglas:", err);
    }
  }
  return { expenses: parseWithRules(text, categoryNames, today, cards), engine: "reglas" };
}
