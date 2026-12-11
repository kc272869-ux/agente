import { ChevronRight, Wallet } from "lucide-react";
import Link from "next/link";
import { formatMoney } from "@/lib/dates";
import type { LeftToSpend } from "@/lib/income";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** "Cuánto me queda" arriba del ticket. Sin ingresos, invita a registrar el primero. */
export function LeftCard({ left }: { left: LeftToSpend | null }) {
  if (!left || (left.income === 0 && left.period.basis === "mes")) {
    return (
      <Link href="/ingresos" className="panel flex items-center gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <Wallet size={20} aria-hidden />
        </span>
        <span className="flex-1">
          <span className="block font-medium">¿Cuánto te queda?</span>
          <span className="block text-sm text-ink-2">
            {left ? "Aún no registras ingresos este mes." : "Registra tu primer ingreso y te digo cuánto puedes gastar al día."}
          </span>
        </span>
        <ChevronRight size={20} className="text-ink-2" aria-hidden />
      </Link>
    );
  }

  const until = left.period.basis === "recurrente" ? `hasta el ${short(left.period.next)}` : "hasta fin de mes";
  const negative = left.left < 0;
  return (
    <section className="panel p-4" aria-labelledby="queda">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="queda" className="text-sm text-ink-2">
            {negative ? "Vas abajo" : "Te quedan"} {until}
            {left.period.nextName ? ` (${left.period.nextName})` : ""}
          </h2>
          <p className={`tabular text-3xl font-semibold tracking-tight ${negative ? "text-danger" : ""}`}>
            {formatMoney(Math.abs(left.left))}
          </p>
          {!negative && (
            <p className="mt-0.5 text-sm">
              <span className="tabular font-semibold">{formatMoney(left.perDay)}</span> al día
              <span className="text-ink-2"> · {left.days === 1 ? "queda 1 día" : `quedan ${left.days} días`}</span>
            </p>
          )}
        </div>
        <Link href="/ingresos" className="btn-quiet shrink-0 !px-3 text-sm">
          Ingresos
        </Link>
      </div>

      <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-ink-2">Ingresos del periodo</dt>
          <dd className="tabular">{formatMoney(left.income)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-2">Gastos</dt>
          <dd className="tabular">−{formatMoney(left.spent)}</dd>
        </div>
        {left.cardItems.map((c) => (
          <div key={`${c.card.id}-${c.cut}`} className="flex justify-between">
            <dt className="text-ink-2">
              Pago {c.card.name}, {short(c.due)}
              {c.state === "pagado" ? " (pagado)" : c.state === "parcial" ? ` (pagaste ${formatMoney(c.paid)})` : ""}
            </dt>
            <dd className="tabular">−{formatMoney(c.amount)}</dd>
          </div>
        ))}
      </dl>
      {left.creditInPeriod > 0 && (
        <p className="mt-2 text-xs text-ink-2">
          Con crédito llevas {formatMoney(left.creditInPeriod)}; se resta cuando venza el pago de la tarjeta.
        </p>
      )}
    </section>
  );
}
