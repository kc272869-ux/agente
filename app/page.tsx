import Link from "next/link";
import { CategoryBars } from "@/components/CategoryBars";
import { DailyChart } from "@/components/DailyChart";
import { requireAuth } from "@/lib/auth";
import { expensesBetween, getCategories } from "@/lib/db";
import { formatMoney, monthLabel, nextMonthStart, prevMonthStart, todayISO } from "@/lib/dates";
import { byCategory, byDay, byMethod, sum, topMerchants } from "@/lib/summaries";
import { PAYMENT_LABELS, type PaymentMethod } from "@/lib/types";

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  await requireAuth();
  const { mes } = await searchParams;
  const today = todayISO();
  const month = typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : `${today.slice(0, 7)}-01`;
  const next = nextMonthStart(month);
  const prev = prevMonthStart(month);
  const isCurrent = month === `${today.slice(0, 7)}-01`;

  const [expenses, prevExpenses, cats] = await Promise.all([
    expensesBetween(month, next),
    expensesBetween(prev, month),
    getCategories(),
  ]);

  const total = sum(expenses);
  const prevTotal = sum(prevExpenses);
  const delta = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  const daysElapsed = isCurrent ? Number(today.slice(8, 10)) : byDay([], month, next).length;
  const avg = daysElapsed ? total / daysElapsed : 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <Link href={`/?mes=${prev.slice(0, 7)}`} className="btn-ghost" aria-label="Mes anterior">←</Link>
        <h1 className="text-lg font-bold capitalize">{monthLabel(month)}</h1>
        {isCurrent ? (
          <span className="w-10" />
        ) : (
          <Link href={`/?mes=${next.slice(0, 7)}`} className="btn-ghost" aria-label="Mes siguiente">→</Link>
        )}
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total del mes" value={formatMoney(total)} />
        <Stat
          label="vs. mes anterior"
          value={delta == null ? "—" : `${delta > 0 ? "▲" : "▼"} ${Math.abs(delta)}%`}
          hint={prevTotal ? formatMoney(prevTotal) : undefined}
          tone={delta == null ? undefined : delta > 0 ? "bad" : "good"}
        />
        <Stat label="Promedio diario" value={formatMoney(avg)} />
        <Stat label="Gastos" value={String(expenses.length)} />
      </section>

      <div className="grid gap-5 md:grid-cols-5">
        <section className="card p-4 md:col-span-3">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">Gasto por día</h2>
          <DailyChart data={byDay(expenses, month, next)} />
        </section>
        <section className="card p-4 md:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">Por categoría</h2>
          <CategoryBars rows={byCategory(expenses, cats)} monthTotal={total || 1} />
        </section>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <section className="card p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">En qué más gastas</h2>
          <List rows={topMerchants(expenses).map((m) => ({ label: m.name, value: m.total }))} />
        </section>
        <section className="card p-4">
          <h2 className="mb-3 text-sm font-semibold text-ink-2">Método de pago</h2>
          <List
            rows={byMethod(expenses).map((m) => ({ label: PAYMENT_LABELS[m.method as PaymentMethod] ?? m.method, value: m.total }))}
          />
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "bad" }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-ink-2">{label}</p>
      <p className={`mt-1 text-xl font-bold ${tone === "good" ? "text-good" : tone === "bad" ? "text-critical" : ""}`}>
        {value}
      </p>
      {hint && <p className="text-xs text-ink-2">{hint}</p>}
    </div>
  );
}

function List({ rows }: { rows: { label: string; value: number }[] }) {
  if (rows.length === 0) return <p className="text-sm text-ink-2">Sin datos.</p>;
  return (
    <ul className="divide-y divide-line text-sm">
      {rows.map((r) => (
        <li key={r.label} className="flex justify-between py-2">
          <span className="capitalize">{r.label}</span>
          <span className="tabular font-semibold">{formatMoney(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
