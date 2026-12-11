import { formatMoney } from "@/lib/dates";
import type { CategoryTotal } from "@/lib/summaries";

type Props = {
  monthLabel: string;
  total: number;
  count: number;
  prevTotal: number;
  avgPerDay: number;
  categories: CategoryTotal[];
};

/** Resumen del mes con forma de ticket de compra. */
export function Ticket({ monthLabel, total, count, prevTotal, avgPerDay, categories }: Props) {
  const delta = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
  return (
    <section className="ticket print-in px-5 pt-5 pb-7 font-mono text-[13px] leading-relaxed" aria-label="Resumen del mes">
      <header className="mb-4 text-center">
        <p className="font-semibold capitalize">{monthLabel}</p>
        <p className="text-[color:var(--ticket-ink-2)]">{count === 1 ? "1 gasto" : `${count} gastos`}</p>
      </header>

      {categories.length === 0 ? (
        <p className="py-6 text-center text-[color:var(--ticket-ink-2)]">
          Todavía no hay gastos este mes. Mándale uno al bot o regístralo en Gastos.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {categories.map((c) => {
            const pct = c.budget ? Math.round((c.total / c.budget) * 100) : null;
            return (
              <li key={c.categoryId ?? "none"}>
                <div className="ticket-line">
                  <span className="truncate">{c.name}</span>
                  <span className="tabular">{formatMoney(c.total)}</span>
                </div>
                {pct != null && (
                  <p
                    className={`text-[11px] ${pct >= 100 ? "font-semibold text-[#c8372d]" : "text-[color:var(--ticket-ink-2)]"}`}
                  >
                    {pct >= 100 ? `Presupuesto excedido: ${pct}%` : `${pct}% de ${formatMoney(c.budget!)}`}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="my-4 border-t border-dashed border-current opacity-40" />

      <div className="flex items-baseline justify-between">
        <span className="font-semibold">Total</span>
        <span className="tabular text-[28px] leading-none font-semibold tracking-tight">{formatMoney(total)}</span>
      </div>
      <div className="mt-3 space-y-1 text-[12px] text-[color:var(--ticket-ink-2)]">
        <div className="ticket-line">
          <span>Promedio por día</span>
          <span className="tabular">{formatMoney(avgPerDay)}</span>
        </div>
        <div className="ticket-line">
          <span>Mes anterior</span>
          <span className="tabular">
            {formatMoney(prevTotal)}
            {delta != null && ` (${delta > 0 ? "+" : ""}${delta}%)`}
          </span>
        </div>
      </div>
    </section>
  );
}
