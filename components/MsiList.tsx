import { CalendarClock } from "lucide-react";
import type { CardStatus } from "@/lib/cards";
import { formatMoney } from "@/lib/dates";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const label = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** Compras a meses sin intereses de una tarjeta que aún tienen mensualidades por cargar. */
export function MsiList({ status }: { status: CardStatus }) {
  if (status.msiActive.length === 0) return null;
  const monthly = status.msiActive.reduce((s, p) => s + p.monthly, 0);
  return (
    <div className="panel">
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <CalendarClock size={16} className="text-ink-2" aria-hidden />
        <h3 className="flex-1 text-sm font-semibold">Meses sin intereses</h3>
        <span className="tabular text-sm text-ink-2">{formatMoney(monthly)} al mes</span>
      </div>
      <ul className="divide-y divide-line">
        {status.msiActive.map((p) => {
          const paid = p.months - p.remaining;
          return (
            <li key={p.expense.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium first-letter:uppercase">{p.expense.description || "Compra"}</span>
                <span className="tabular font-semibold">{formatMoney(p.monthly)}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-track" aria-hidden>
                <div className="h-full rounded-full bg-accent" style={{ width: `${(paid / p.months) * 100}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-ink-2">
                Faltan {p.remaining} de {p.months} ({formatMoney(p.remainingAmount)}). Termina el {label(p.endDate)}.
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
