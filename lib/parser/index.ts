import type { ParsedExpense, Recurrence } from "../types";
import { parseWithGemini } from "./gemini";
import { validMsi } from "./msi";
import { parseWithRules, type CardHint } from "./rules";

export type ParsedIncomeAI = { amount: number; name: string; recurrence: Recurrence; date: string };
export type ParsedPaymentAI = { card: string | null; amount: number | null; date: string };

export type ParseResult = {
  expenses: ParsedExpense[];
  incomes: ParsedIncomeAI[];
  cardPayments: ParsedPaymentAI[];
  engine: "gemini" | "reglas";
};

const MAX_AMOUNT = 10_000_000;

/** Intenta con Gemini (gratis); si falla o no hay key, usa reglas (solo gastos). */
export async function parseExpenses(
  text: string,
  categoryNames: string[],
  today: string,
  cards: CardHint[] = [],
): Promise<ParseResult> {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    try {
      const r = await parseWithGemini(text, categoryNames, today, cards);
      const fixDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : today);
      return {
        expenses: r.expenses
          .filter((e) => e.amount < MAX_AMOUNT)
          .map((e) => ({ ...e, date: fixDate(e.date), msi_months: validMsi(e.msi_months) })),
        incomes: r.incomes
          .filter((i) => i.amount > 0 && i.amount < MAX_AMOUNT)
          .map((i) => ({ ...i, name: i.name.trim().slice(0, 40) || "Ingreso", date: fixDate(i.date) })),
        cardPayments: r.cardPayments
          .filter((p) => p.amount == null || (p.amount > 0 && p.amount < MAX_AMOUNT))
          .map((p) => ({ ...p, date: fixDate(p.date) })),
        engine: "gemini",
      };
    } catch (err) {
      console.error("Gemini falló, usando reglas:", err);
    }
  }
  return { expenses: parseWithRules(text, categoryNames, today, cards), incomes: [], cardPayments: [], engine: "reglas" };
}
