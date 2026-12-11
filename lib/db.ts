import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { monthStart, nextMonthStart } from "./dates";
import type { Card, Category, Expense, ParsedExpense } from "./types";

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

export async function monthTotalForCategory(categoryId: number, anyDateInMonth: string): Promise<number> {
  const rows: { amount: number }[] = check(
    await db()
      .from("expenses")
      .select("amount")
      .eq("category_id", categoryId)
      .gte("spent_at", monthStart(anyDateInMonth))
      .lt("spent_at", nextMonthStart(anyDateInMonth)),
  );
  return rows.reduce((s, r) => s + Number(r.amount), 0);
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

/** Gastos con tarjeta desde una fecha (para calcular cortes y pagos). */
export async function cardExpensesSince(from: string): Promise<Expense[]> {
  return check(await db().from("expenses").select("*").not("card_id", "is", null).gte("spent_at", from));
}

export async function deleteCategory(id: number) {
  check(await db().from("categories").delete().eq("id", id));
}
