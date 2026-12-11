"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { deleteExpense, updateExpense } from "@/lib/db";
import { todayISO } from "@/lib/dates";
import { ingestText } from "@/lib/ingest";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/types";

function method(v: FormDataEntryValue | null): PaymentMethod {
  return PAYMENT_METHODS.includes(v as PaymentMethod) ? (v as PaymentMethod) : "efectivo";
}

/** Captura rápida desde la web, con el mismo parser que el bot. */
export async function quickAddAction(formData: FormData) {
  await requireAuth();
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return;
  await ingestText(text, "web");
  revalidatePath("/", "layout");
}

export async function updateExpenseAction(formData: FormData) {
  await requireAuth();
  const id = Number(formData.get("id"));
  const amount = Number(formData.get("amount"));
  if (!id || !(amount > 0)) return;
  const categoryId = Number(formData.get("category_id"));
  await updateExpense(id, {
    amount,
    description: String(formData.get("description") ?? "").trim(),
    category_id: categoryId || null,
    payment_method: method(formData.get("payment_method")),
    spent_at: String(formData.get("spent_at") ?? todayISO()),
  });
  revalidatePath("/", "layout");
}

export async function deleteExpenseAction(formData: FormData) {
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteExpense(id);
  revalidatePath("/", "layout");
}
