import "server-only";
import { addDays, todayISO } from "./dates";
import { expensesForSubscriptions, getSubscriptions } from "./db";
import { detectSubscriptions, subscriptionOverview, type SubscriptionOverview } from "./subscriptions";

/** Cuántos días de gastos se revisan: alcanza para rachas de hasta ~6 meses. */
const LOOKBACK_DAYS = 200;

/** Suscripciones confirmadas, por revisar y descartadas, con su costo mensual y anual. */
export async function loadSubscriptions(today = todayISO()): Promise<SubscriptionOverview> {
  const [saved, expenses] = await Promise.all([getSubscriptions(), expensesForSubscriptions(addDays(today, -LOOKBACK_DAYS))]);
  return subscriptionOverview(saved, detectSubscriptions(expenses, today), today);
}
