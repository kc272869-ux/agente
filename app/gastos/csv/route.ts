import { isLoggedIn } from "@/lib/auth";
import { expensesBetween, getCards, getCategories } from "@/lib/db";
import { applyFilters, monthRange, readFilters } from "@/lib/filters";

function cell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: Request) {
  if (!(await isLoggedIn())) return new Response("unauthorized", { status: 401 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = readFilters(sp);
  const [from, to] = monthRange(f);
  const [all, cats, cards] = await Promise.all([expensesBetween(from, to), getCategories(), getCards()]);
  const rows = applyFilters(all, f).map((e) =>
    [e.spent_at, e.amount, cats.find((c) => c.id === e.category_id)?.name ?? "", e.payment_method, cards.find((c) => c.id === e.card_id)?.name ?? "", e.description, e.merchant, e.source]
      .map(cell)
      .join(","),
  );
  const csv = "﻿" + ["fecha,monto,categoria,metodo,tarjeta,descripcion,comercio,origen", ...rows].join("\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="gastos-${f.month.slice(0, 7)}.csv"`,
    },
  });
}
