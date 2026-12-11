import "server-only";
import { statementsDueBetween } from "./cards";
import { cardExpensesSince, cardPaymentsSince, getCards, incomesSince, spendingBetween } from "./db";
import { addDays, todayISO } from "./dates";
import { incomePeriod, leftToSpend, type LeftToSpend } from "./income";

/**
 * Cuánto te queda hasta el próximo ingreso. null si no has registrado ningún ingreso.
 * Trae ~14 meses de ingresos para saber cuándo se repiten los recurrentes.
 */
export async function computeLeft(today = todayISO()): Promise<LeftToSpend | null> {
  const incomes = await incomesSince(addDays(today, -400));
  if (incomes.length === 0) return null;
  const period = incomePeriod(incomes, today);
  const [spending, cards, cardExpenses, payments] = await Promise.all([
    spendingBetween(period.start, addDays(today, 1)),
    getCards(),
    cardExpensesSince(addDays(period.start, -70)),
    cardPaymentsSince(addDays(period.start, -70)),
  ]);
  const statements = cards.flatMap((c) => statementsDueBetween(c, cardExpenses, period.start, period.next, payments));
  return leftToSpend({
    incomes,
    spending: spending.map((e) => ({ ...e, amount: Number(e.amount) })),
    creditCardIds: cards.filter((c) => c.kind === "credito").map((c) => c.id),
    statements,
    today,
  });
}
