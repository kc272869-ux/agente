import "server-only";
import { cardStatuses, shortDate } from "./bot";
import { getCategories, spendingBetween } from "./db";
import { addDays, formatMoney } from "./dates";
import { computeLeft } from "./queda";
import { byCategory, sum, topMerchants } from "./summaries";
import { escapeHtml } from "./telegram";

/** Resumen de los últimos 7 días para mandarlo el domingo. null si no hubo nada que contar. */
export async function weeklySummary(today: string): Promise<string | null> {
  const from = addDays(today, -6);
  const prevFrom = addDays(today, -13);
  const [items, cats, statuses, left] = await Promise.all([
    spendingBetween(prevFrom, addDays(today, 1)),
    getCategories(),
    cardStatuses(today),
    computeLeft(today),
  ]);
  const week = items.filter((e) => e.spent_at >= from);
  const prev = items.filter((e) => e.spent_at < from);
  if (week.length === 0 && prev.length === 0) return null;

  const total = sum(week);
  const prevTotal = sum(prev);
  const lines = [`<b>Tu semana: ${formatMoney(total)}</b> en ${week.length} ${week.length === 1 ? "gasto" : "gastos"}`];
  if (prevTotal > 0) {
    const pct = Math.round(((total - prevTotal) / prevTotal) * 100);
    lines.push(pct === 0 ? "Igual que la semana anterior." : `${Math.abs(pct)}% ${pct > 0 ? "más" : "menos"} que la semana anterior (${formatMoney(prevTotal)}).`);
  }

  if (week.length > 0) {
    lines.push("");
    for (const c of byCategory(week, cats).slice(0, 4)) {
      lines.push(`${escapeHtml(c.name)}: ${formatMoney(c.total)} (${Math.round((c.total / total) * 100)}%)`);
    }
    const top = topMerchants(week, 1)[0];
    const times = top ? week.filter((e) => (e.merchant || e.description || "").trim() === top.name).length : 0;
    if (top && times >= 2) lines.push("", `Lo que más se repitió: ${escapeHtml(top.name)}, ${times} veces, ${formatMoney(top.total)}.`);
  }

  const soon = statuses.filter(
    (s) => s.statement && s.statement.amount > 0 && s.statement.state !== "pagado" && s.statement.daysToDue <= 7,
  );
  if (soon.length > 0) {
    lines.push("");
    for (const s of soon) {
      const st = s.statement!;
      lines.push(`${st.overdue ? "Venció" : "Vence"} ${escapeHtml(s.card.name)} el ${shortDate(st.due)}: ${formatMoney(st.remaining)}`);
    }
  }

  if (left) {
    lines.push(
      "",
      left.left > 0
        ? `Puedes gastar ${formatMoney(left.perDay)} al día hasta tu próximo ingreso.`
        : `Vas ${formatMoney(-left.left)} abajo hasta tu próximo ingreso.`,
    );
  }
  return lines.join("\n");
}
