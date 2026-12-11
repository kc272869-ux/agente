import { formatMoney } from "@/lib/dates";
import type { CategoryTotal } from "@/lib/summaries";

/** Barras horizontales por categoría: un solo color, ordenadas, con presupuesto si existe. */
export function CategoryBars({ rows, monthTotal }: { rows: CategoryTotal[]; monthTotal: number }) {
  if (rows.length === 0) return <p className="text-sm text-ink-2">Sin gastos este mes.</p>;
  const max = Math.max(...rows.map((r) => Math.max(r.total, r.budget ?? 0)));
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => {
        const pct = r.budget ? Math.round((r.total / r.budget) * 100) : null;
        const status = pct == null ? null : pct >= 100 ? "critical" : pct >= 80 ? "warning" : null;
        return (
          <li key={r.categoryId ?? "none"} title={`${r.name}: ${formatMoney(r.total)} en ${r.count} gastos`}>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
              <span>
                {r.emoji} {r.name}
                <span className="ml-2 text-xs text-ink-2">{Math.round((r.total / monthTotal) * 100)}%</span>
              </span>
              <span className="tabular font-semibold">{formatMoney(r.total)}</span>
            </div>
            <div className="relative h-2.5 rounded-full bg-track">
              <div
                className="h-full rounded-full bg-series"
                style={{ width: `${Math.max(1, (r.total / max) * 100)}%` }}
              />
              {r.budget != null && (
                <div
                  className="absolute -top-1 h-[18px] w-0.5 bg-ink"
                  style={{ left: `${(r.budget / max) * 100}%` }}
                  aria-hidden
                />
              )}
            </div>
            {r.budget != null && (
              <p className="mt-1 text-xs text-ink-2">
                {status === "critical" ? "🚨 Excedido · " : status === "warning" ? "⚠️ Cerca del límite · " : ""}
                {pct}% de {formatMoney(r.budget)}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
