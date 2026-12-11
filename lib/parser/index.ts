import type { ParsedExpense } from "../types";
import { parseWithGemini } from "./gemini";
import { validMsi } from "./msi";
import { parseWithRules, type CardHint } from "./rules";

export type ParseResult = { expenses: ParsedExpense[]; engine: "gemini" | "reglas" };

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
