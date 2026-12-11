import type { CardStatus } from "@/lib/cards";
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

function CycleBar({ status: s }: { status: CardStatus }) {
  const due = s.statement && s.statement.amount > 0 ? s.statement : null;
  const urgent = due && due.daysToDue <= 3;
  return (
    <div className="mt-3 space-y-3 px-1">
      {due ? (
        <div>
          <p className={`text-sm ${urgent ? "font-semibold text-danger" : ""}`}>
            Paga <span className="tabular font-semibold">{formatMoney(due.amount)}</span> antes del {short(due.due)}, {inDays(due.daysToDue)}
          </p>
          {due.msi > 0 && (
            <p className="text-sm text-ink-2">
              Incluye <span className="tabular">{formatMoney(due.msi)}</span> de MSI
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-2">Sin pago pendiente de este corte. Siguiente pago el {short(s.nextDue)}.</p>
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
