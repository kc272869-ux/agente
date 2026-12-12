import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { addDays, monthStart, nextMonthStart } from "./dates";
import { spendingInRange, type SpendItem } from "./spending";
import { adjustmentAsCharge } from "./cards";
import type { Loan } from "./loans";
import type { Card, CardAdjustment, CardPayment, Category, Expense, Income, ParsedExpense, Recurrence, Subscription } from "./types";

let client: SupabaseClient | null = null;

/** Cliente con service role: solo se usa en el servidor. RLS bloquea todo lo demás. */
export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export async function getCategories(): Promise<Category[]> {
  return check(await db().from("categories").select("*").order("id"));
}

export async function getMerchantRule(merchant: string): Promise<number | null> {
  const res = await db()
    .from("merchant_rules")
    .select("category_id")
    .eq("merchant", merchant.toLowerCase().trim())
    .maybeSingle();
  return check(res)?.category_id ?? null;
}

export async function saveMerchantRule(merchant: string, categoryId: number) {
  check(
    await db()
      .from("merchant_rules")
      .upsert({ merchant: merchant.toLowerCase().trim(), category_id: categoryId, updated_at: new Date().toISOString() }),
  );
}

export async function insertExpenses(
  items: (ParsedExpense & { category_id: number | null; card_id: number | null })[],
  rawText: string,
  source = "telegram",
): Promise<Expense[]> {
  const rows = items.map((e) => ({
    amount: e.amount,
    category_id: e.category_id,
    card_id: e.card_id,
    payment_method: e.payment_method,
    description: e.description,
    merchant: e.merchant,
    spent_at: e.date,
    raw_text: rawText,
    source,
    msi_months: e.msi_months && e.msi_months >= 2 ? e.msi_months : null,
  }));
  return check(await db().from("expenses").insert(rows).select("*"));
}

export async function getExpense(id: number): Promise<Expense | null> {
  return check(await db().from("expenses").select("*").eq("id", id).maybeSingle());
}

export async function updateExpense(id: number, patch: Partial<Omit<Expense, "id">>) {
  return check(await db().from("expenses").update(patch).eq("id", id).select("*").single()) as Expense;
}

export async function deleteExpense(id: number) {
  check(await db().from("expenses").delete().eq("id", id));
}

export async function lastExpense(): Promise<Expense | null> {
  return check(
    await db().from("expenses").select("*").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  );
}

export async function expensesBetween(from: string, toExclusive: string): Promise<Expense[]> {
  return check(
    await db()
      .from("expenses")
      .select("*")
      .gte("spent_at", from)
      .lt("spent_at", toExclusive)
      .order("spent_at", { ascending: false })
      .order("created_at", { ascending: false }),
  );
}

/** Compras a MSI hechas en el periodo (el registro de la compra, no sus mensualidades). */
export async function msiPurchasesBetween(from: string, toExclusive: string): Promise<Expense[]> {
  return check(
    await db()
      .from("expenses")
      .select("*")
      .not("msi_months", "is", null)
      .gte("spent_at", from)
      .lt("spent_at", toExclusive)
      .order("spent_at", { ascending: false }),
  );
}

/**
 * Lo que cuenta como gasto en el periodo: gastos normales + mensualidades MSI que caen ahí.
 * Úsala para cualquier total o resumen; ver lib/spending.ts.
 */
export async function spendingBetween(from: string, toExclusive: string): Promise<SpendItem[]> {
  const [normal, msi, cards] = await Promise.all([
    db()
      .from("expenses")
      .select("*")
      .is("msi_months", null)
      .gte("spent_at", from)
      .lt("spent_at", toExclusive)
      .then(check<Expense[]>),
    // Una compra a 24 meses puede tener mensualidades hasta ~25 meses después.
    db()
      .from("expenses")
      .select("*")
      .not("msi_months", "is", null)
      .lt("spent_at", toExclusive)
      .gte("spent_at", addDays(from, -31 * 50))
      .then(check<Expense[]>),
    getCards(),
  ]);
  return spendingInRange([...normal, ...msi], cards, from, toExclusive);
}

export async function monthTotalForCategory(categoryId: number, anyDateInMonth: string): Promise<number> {
  const items = await spendingBetween(monthStart(anyDateInMonth), nextMonthStart(anyDateInMonth));
  return items.filter((e) => e.category_id === categoryId).reduce((s, e) => s + Number(e.amount), 0);
}

export async function upsertCategory(c: { id?: number; name: string; icon: string; monthly_budget: number | null }) {
  const row = { name: c.name, icon: c.icon, monthly_budget: c.monthly_budget };
  if (c.id) check(await db().from("categories").update(row).eq("id", c.id));
  else check(await db().from("categories").insert(row));
}

export async function getCards(): Promise<Card[]> {
  return check(await db().from("cards").select("*").order("id"));
}

export async function upsertCard(c: Omit<Card, "id"> & { id?: number }) {
  const { id, ...row } = c;
  if (id) check(await db().from("cards").update(row).eq("id", id));
  else check(await db().from("cards").insert(row));
}

export async function deleteCard(id: number) {
  check(await db().from("cards").delete().eq("id", id));
}

/**
 * Cargos de tarjeta desde una fecha (para calcular cortes, deuda y pagos; NO para resúmenes de gasto):
 * gastos con tarjeta, todas las compras a MSI y los ajustes de saldo (como cargos con source "ajuste").
 */
export async function cardExpensesSince(from: string): Promise<Expense[]> {
  const [expenses, adjustments] = await Promise.all([
    db()
      .from("expenses")
      .select("*")
      .not("card_id", "is", null)
      .or(`spent_at.gte.${from},msi_months.not.is.null`)
      .then(check<Expense[]>),
    cardAdjustmentsSince(from),
  ]);
  return [...expenses, ...adjustments.map(adjustmentAsCharge)];
}

// ---------------------------------------------------------------------------
// Ajustes de saldo de tarjetas
// ---------------------------------------------------------------------------

export async function cardAdjustmentsSince(from: string): Promise<CardAdjustment[]> {
  return check(
    await db().from("card_adjustments").select("*").gte("dated_on", from).order("dated_on", { ascending: false }),
  );
}

export async function insertCardAdjustments(rows: { card_id: number; amount: number; dated_on: string }[]) {
  if (rows.length) check(await db().from("card_adjustments").insert(rows));
}

export async function deleteCardAdjustment(id: number) {
  check(await db().from("card_adjustments").delete().eq("id", id));
}

// ---------------------------------------------------------------------------
// Ingresos
// ---------------------------------------------------------------------------

export async function incomesSince(from: string): Promise<Income[]> {
  return check(
    await db()
      .from("incomes")
      .select("*")
      .gte("received_on", from)
      .order("received_on", { ascending: false })
      .order("created_at", { ascending: false }),
  );
}

export async function insertIncome(i: {
  amount: number;
  name: string;
  received_on: string;
  recurrence: Recurrence;
  raw_text?: string | null;
  source: string;
}): Promise<Income> {
  return check(await db().from("incomes").insert(i).select("*").single());
}

export async function getIncome(id: number): Promise<Income | null> {
  return check(await db().from("incomes").select("*").eq("id", id).maybeSingle());
}

export async function updateIncome(id: number, patch: Partial<Omit<Income, "id">>): Promise<Income> {
  return check(await db().from("incomes").update(patch).eq("id", id).select("*").single());
}

export async function deleteIncome(id: number) {
  check(await db().from("incomes").delete().eq("id", id));
}

// ---------------------------------------------------------------------------
// Pagos a tarjetas
// ---------------------------------------------------------------------------

export async function cardPaymentsSince(from: string): Promise<CardPayment[]> {
  return check(
    await db()
      .from("card_payments")
      .select("*")
      .gte("paid_on", from)
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false }),
  );
}

export async function insertCardPayment(p: {
  card_id: number;
  amount: number;
  paid_on: string;
  raw_text?: string | null;
  source: string;
}): Promise<CardPayment> {
  return check(await db().from("card_payments").insert(p).select("*").single());
}

export async function getCardPayment(id: number): Promise<CardPayment | null> {
  return check(await db().from("card_payments").select("*").eq("id", id).maybeSingle());
}

export async function deleteCardPayment(id: number) {
  check(await db().from("card_payments").delete().eq("id", id));
}

export async function updateCardPayment(id: number, patch: Partial<Pick<CardPayment, "amount" | "paid_on">>): Promise<CardPayment> {
  return check(await db().from("card_payments").update(patch).eq("id", id).select("*").single());
}

// ---------------------------------------------------------------------------
// Suscripciones
// ---------------------------------------------------------------------------

/** Gastos normales (sin MSI) desde una fecha, solo las columnas para detectar suscripciones. Paginado de 1000 en 1000. */
export async function expensesForSubscriptions(from: string) {
  type Row = Pick<Expense, "amount" | "spent_at" | "merchant" | "description" | "category_id" | "card_id" | "msi_months">;
  const out: Row[] = [];
  for (let page = 0; page < 10; page++) {
    const rows = check<Row[]>(
      await db()
        .from("expenses")
        .select("amount,spent_at,merchant,description,category_id,card_id,msi_months")
        .is("msi_months", null)
        .gte("spent_at", from)
        .order("id")
        .range(page * 1000, page * 1000 + 999),
    );
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Préstamos
// ---------------------------------------------------------------------------

export async function getLoans(): Promise<Loan[]> {
  return check(await db().from("loans").select("*").order("dated_on", { ascending: false }).order("id", { ascending: false }));
}

export async function insertLoan(l: { person: string; amount: number; dated_on: string; raw_text?: string | null; source: string }): Promise<Loan> {
  return check(await db().from("loans").insert(l).select("*").single());
}

export async function getLoan(id: number): Promise<Loan | null> {
  return check(await db().from("loans").select("*").eq("id", id).maybeSingle());
}

export async function deleteLoan(id: number) {
  check(await db().from("loans").delete().eq("id", id));
}

export async function getSubscriptions(): Promise<Subscription[]> {
  return check(await db().from("subscriptions").select("*").order("name"));
}

export async function saveSubscription(s: Omit<Subscription, "id" | "created_at" | "updated_at">) {
  check(
    await db()
      .from("subscriptions")
      .upsert({ ...s, updated_at: new Date().toISOString() }, { onConflict: "key" }),
  );
}

export async function updateSubscription(id: number, patch: Partial<Pick<Subscription, "amount" | "day" | "status" | "name">>) {
  check(await db().from("subscriptions").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
}

export async function deleteSubscription(id: number) {
  check(await db().from("subscriptions").delete().eq("id", id));
}

export async function deleteCategory(id: number) {
  check(await db().from("categories").delete().eq("id", id));
}
