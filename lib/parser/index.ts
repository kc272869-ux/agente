import { cleanRange, type ParsedQuestion } from "../questions";
import type { ParsedExpense, Recurrence } from "../types";
import { parseWithGemini, type CardAdviceAI, type ParsedLoanAI } from "./gemini";
import { validMsi } from "./msi";
import { normalize, parseWithRules, type CardHint } from "./rules";

export type ParsedIncomeAI = { amount: number; name: string; recurrence: Recurrence; date: string };
export type ParsedPaymentAI = { card: string | null; amount: number | null; date: string };

export type ParseResult = {
  expenses: ParsedExpense[];
  incomes: ParsedIncomeAI[];
  cardPayments: ParsedPaymentAI[];
  loans: ParsedLoanAI[];
  /** Si el mensaje es una pregunta: nada más se registra. */
  question: ParsedQuestion | null;
  /** Si pregunta con qué tarjeta pagar: nada más se registra. */
  cardAdvice: CardAdviceAI | null;
  engine: "gemini" | "reglas";
};

const MAX_AMOUNT = 10_000_000;

export function looksLikeQuestion(text: string): boolean {
  const t = normalize(text.trim());
  return t.startsWith("¿") || t.endsWith("?") || /^(cuanto|cuantos|cuanta|en que|que|cual|cuales|como voy|donde)\b/.test(t);
}
const okAmount = (n: number | null) => n == null || (n > 0 && n < MAX_AMOUNT);

/** Intenta con Gemini (gratis); si falla o no hay key, usa reglas (solo gastos). */
export async function parseExpenses(
  text: string,
  categoryNames: string[],
  today: string,
  cards: CardHint[] = [],
  openLoans: string[] = [],
): Promise<ParseResult> {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    try {
      const r = await parseWithGemini(text, categoryNames, today, cards, openLoans);
      const fixDate = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today ? d : today);
      const question = r.question
        ? {
            topic: r.question.topic,
            ...cleanRange(r.question.from, r.question.to, today),
            category: r.question.category,
            merchant: r.question.merchant?.trim() || null,
            card: r.question.card,
            groupBy: r.question.group_by,
            comparePrevious: r.question.compare_previous,
          }
        : null;
      const cardAdvice = r.cardAdvice && okAmount(r.cardAdvice.amount) ? { ...r.cardAdvice, msi_months: validMsi(r.cardAdvice.msi_months) } : null;
      // Una pregunta no registra nada, aunque la IA haya visto montos en ella.
      const asks = question != null || cardAdvice != null;
      return {
        expenses: asks
          ? []
          : r.expenses.filter((e) => okAmount(e.amount)).map((e) => ({ ...e, date: fixDate(e.date), msi_months: validMsi(e.msi_months) })),
        incomes: asks
          ? []
          : r.incomes
              .filter((i) => okAmount(i.amount))
              .map((i) => ({ ...i, name: i.name.trim().slice(0, 40) || "Ingreso", date: fixDate(i.date) })),
        cardPayments: asks ? [] : r.cardPayments.filter((p) => okAmount(p.amount)).map((p) => ({ ...p, date: fixDate(p.date) })),
        loans: asks ? [] : r.loans.filter((l) => okAmount(l.amount) && l.person.trim()).map((l) => ({ ...l, date: fixDate(l.date) })),
        question,
        cardAdvice: question ? null : cardAdvice,
        engine: "gemini",
      };
    } catch (err) {
      console.error("Gemini falló, usando reglas:", err);
    }
  }
  // Sin IA no se contestan preguntas, pero tampoco se registran como gasto.
  return {
    expenses: looksLikeQuestion(text) ? [] : parseWithRules(text, categoryNames, today, cards),
    incomes: [],
    cardPayments: [],
    loans: [],
    question: null,
    cardAdvice: null,
    engine: "reglas",
  };
}
