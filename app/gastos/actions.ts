"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { deleteExpense, getCards, insertCardPayment, insertIncome, updateExpense } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { ingestText } from "@/lib/ingest";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/types";

/** Captura rápida desde la web, con el mismo parser que el bot. */
export async function quickAddAction(formData: FormData) {
  await requireAuth();
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return;
  const { incomes, cardPayments, cards } = await ingestText(text, "web");
  for (const { date, ...i } of incomes) await insertIncome({ ...i, received_on: date, raw_text: text, source: "web" });
  const credit = cards.filter((c) => c.kind === "credito");
  for (const p of cardPayments) {
    // Sin monto o sin saber a qué tarjeta no se puede registrar aquí; el bot sí pregunta.
    const card = credit.find((c) => c.name === p.card) ?? (credit.length === 1 ? credit[0] : null);
    if (card && p.amount) await insertCardPayment({ card_id: card.id, amount: p.amount, paid_on: p.date, raw_text: text, source: "web" });
  }
  revalidatePath("/", "layout");
}

/** "pago" viene como "m:efectivo" (método) o "c:3" (tarjeta). */
async function parsePayment(value: string): Promise<{ payment_method: PaymentMethod; card_id: number | null }> {
  if (value.startsWith("c:")) {
    const card = (await getCards()).find((c) => c.id === Number(value.slice(2)));
    if (card) return { payment_method: card.kind, card_id: card.id };
  }
  const m = value.slice(2) as PaymentMethod;
  return { payment_method: PAYMENT_METHODS.includes(m) ? m : "efectivo", card_id: null };
}

export async function updateExpenseAction(formData: FormData) {
  await requireAuth();
  const id = Number(formData.get("id"));
  const amount = Number(formData.get("amount"));
  if (!id || !(amount > 0)) return;
  const categoryId = Number(formData.get("category_id"));
  const payment = await parsePayment(String(formData.get("pago") ?? "m:efectivo"));
  const months = Number(formData.get("msi_months"));
  await updateExpense(id, {
    amount,
    description: String(formData.get("description") ?? "").trim(),
    category_id: categoryId || null,
    spent_at: String(formData.get("spent_at") || todayISO()),
    ...payment,
    // Meses sin intereses solo con crédito.
    msi_months: payment.payment_method === "credito" && Number.isInteger(months) && months >= 2 && months <= 48 ? months : null,
  });
  revalidatePath("/", "layout");
}

export async function deleteExpenseAction(formData: FormData) {
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteExpense(id);
  revalidatePath("/", "layout");
}
