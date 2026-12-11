import { CircleCheck } from "lucide-react";
import type { CardStatus, StatementInfo } from "@/lib/cards";
import { formatMoney } from "@/lib/dates";
import type { Card } from "@/lib/types";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const inDays = (n: number) => (n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`);

/** La tarjeta como objeto físico; abajo, su ciclo de corte → pago. */
export function CardVisual({ card, status }: { card: Card; status: CardStatus | null }) {
  return (
    <div>
      <div
        className="relative aspect-[1.586] w-full overflow-hidden rounded-2xl p-5 text-white shadow-[0_10px_30px_-12px_rgba(0,0,0,0.45)]"
        style={{ background: `linear-gradient(140deg, ${card.color}, color-mix(in oklab, ${card.color} 65%, black))` }}
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-lg font-semibold leading-tight">{card.name}</p>
            {card.bank && <p className="text-sm opacity-80">{card.bank}</p>}
          </div>
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
            {card.kind === "credito" ? "Crédito" : "Débito"}
          </span>
        </div>
        <div className="absolute inset-x-5 bottom-5 flex items-end justify-between">
          <p className="font-mono text-base tracking-[0.2em] opacity-90">•••• {card.last4 ?? "····"}</p>
          {status?.utilization != null && (
            <p className="text-right text-xs opacity-85">
              Línea usada
              <span className="block text-base font-semibold tabular">{Math.round(status.utilization * 100)}%</span>
            </p>
          )}
        </div>
      </div>

      {status && <CycleBar status={status} />}
    </div>
  );
}

function StatementLine({ st }: { st: StatementInfo }) {
  if (st.state === "pagado") {
    return (
      <p className="flex items-center gap-1.5 text-sm text-accent">
        <CircleCheck size={16} aria-hidden />
        <span>
          Pagaste completo el corte del {short(st.cut)} (<span className="tabular">{formatMoney(st.amount)}</span>)
        </span>
      </p>
    );
  }
  if (st.overdue) {
    return (
      <p className="text-sm font-semibold text-danger">
        Venció el {short(st.due)} y faltan <span className="tabular">{formatMoney(st.remaining)}</span>
        {st.paid > 0 && <span className="font-normal"> de {formatMoney(st.amount)}</span>}
      </p>
    );
  }
  const urgent = st.daysToDue <= 3;
  if (st.state === "parcial") {
    return (
      <p className={`text-sm ${urgent ? "font-semibold text-danger" : ""}`}>
        Pago parcial: faltan <span className="tabular font-semibold">{formatMoney(st.remaining)}</span> de{" "}
        <span className="tabular">{formatMoney(st.amount)}</span>, antes del {short(st.due)}, {inDays(st.daysToDue)}
      </p>
    );
  }
  return (
    <p className={`text-sm ${urgent ? "font-semibold text-danger" : ""}`}>
      Paga <span className="tabular font-semibold">{formatMoney(st.amount)}</span> antes del {short(st.due)}, {inDays(st.daysToDue)}
    </p>
  );
}

function CycleBar({ status: s }: { status: CardStatus }) {
  const due = s.statement && s.statement.amount > 0 ? s.statement : null;
  return (
    <div className="mt-3 space-y-3 px-1">
      {due ? (
        <div>
          <StatementLine st={due} />
          {due.msi > 0 && due.state !== "pagado" && (
            <p className="text-sm text-ink-2">
              Incluye <span className="tabular">{formatMoney(due.msi)}</span> de MSI
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-2">Sin pago pendiente de este corte. Siguiente pago el {short(s.nextDue)}.</p>
      )}
      {s.card.kind === "credito" && (
        <p className="text-sm text-ink-2">
          Deuda aprox.: <span className="tabular text-ink">{formatMoney(s.debt)}</span>
        </p>
      )}

      <div>
        <div className="relative h-1.5 rounded-full bg-track">
          <div className="h-full rounded-full bg-accent" style={{ width: `${s.cycleProgress * 100}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-xs text-ink-2">
          <span>Corte anterior</span>
          <span className="tabular">
            {formatMoney(s.cycleSpent)} desde el corte
          </span>
          <span>Corte {short(s.nextCut)}</span>
        </div>
      </div>

      {s.goodTimeToBuy && (
        <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm">
          Recién pasó el corte: lo que compres hoy lo pagas hasta el {short(s.cycleDue)}.
        </p>
      )}
    </div>
  );
}
