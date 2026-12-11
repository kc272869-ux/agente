"use client";

import { useState } from "react";

type Day = { date: string; day: number; total: number };

const money = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const label = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Barras por día. Tocar (o enfocar) una barra muestra su monto arriba. */
export function DailyChart({ data, today }: { data: Day[]; today: string }) {
  const max = Math.max(1, ...data.map((d) => d.total));
  const initial = data.find((d) => d.date === today) ?? data.findLast((d) => d.total > 0) ?? data[0];
  const [sel, setSel] = useState<Day | undefined>(initial);

  return (
    <div>
      <p className="mb-3 flex items-baseline justify-between text-sm">
        <span className="text-ink-2">{sel ? label(sel.date) : ""}</span>
        <span className="tabular text-lg font-semibold">{sel ? money(sel.total) : ""}</span>
      </p>
      <div className="flex h-32 items-end gap-[2px]" role="group" aria-label="Gasto por día">
        {data.map((d) => {
          const active = sel?.date === d.date;
          return (
            <button
              key={d.date}
              type="button"
              aria-label={`${label(d.date)}: ${money(d.total)}`}
              aria-pressed={active}
              onClick={() => setSel(d)}
              onFocus={() => setSel(d)}
              disabled={d.date > today}
              className="group flex h-full flex-1 items-end"
            >
              <span
                className={`block w-full rounded-t-[4px] ${active ? "bg-ink" : "bg-accent"} ${d.date > today ? "opacity-0" : ""}`}
                style={{ height: d.total > 0 ? `${Math.max(4, (d.total / max) * 100)}%` : "2px", opacity: d.total > 0 ? undefined : 0.25 }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between border-t border-line pt-1.5 text-[11px] text-ink-2 tabular">
        <span>1</span>
        <span>{Math.ceil(data.length / 2)}</span>
        <span>{data.length}</span>
      </div>
    </div>
  );
}
