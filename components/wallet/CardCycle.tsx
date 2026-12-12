import { CircleCheck } from "lucide-react";
import type { CardStatus, StatementInfo } from "@/lib/cards";
import { formatMoney } from "@/lib/dates";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const inDays = (n: number) => (n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`);

function StatementLine({ st }: { st: StatementInfo }) {
  if (st.state === "pagado") {
    return (
      <p className="flex items-center gap-1.5 text-accent">
        <CircleCheck size={18} aria-hidden />
        <span>
          Pagaste completo el corte del {short(st.cut)} (<span className="tabular">{formatMoney(st.amount)}</span>)
        </span>
      </p>
    );
  }
  if (st.overdue) {
    return (
      <div>
        <p className="text-sm text-danger">Venció el {short(st.due)}</p>
        <p className="tabular text-2xl font-semibold text-danger">{formatMoney(st.remaining)}</p>
        {st.paid > 0 && <p className="text-sm text-ink-2">Pagaste {formatMoney(st.paid)} de {formatMoney(st.amount)}</p>}
      </div>
    );
  }
  const urgent = st.daysToDue <= 3;
  return (
    <div>
      <p className={`text-sm ${urgent ? "font-semibold text-danger" : "text-ink-2"}`}>
        {st.state === "parcial" ? "Te falta pagar" : "Paga"} antes del {short(st.due)}, {inDays(st.daysToDue)}
      </p>
      <p className={`tabular text-2xl font-semibold ${urgent ? "text-danger" : ""}`}>{formatMoney(st.remaining)}</p>
      {st.state === "parcial" && (
        <p className="text-sm text-ink-2">
          Pagaste {formatMoney(st.paid)} de {formatMoney(st.amount)}
        </p>
      )}
    </div>
  );
}

/** Cuánto pagar del último corte y cómo va el ciclo actual. */
export function CardCycle({ status: s }: { status: CardStatus }) {
  const due = s.statement && s.statement.amount > 0 ? s.statement : null;
  return (
    <div className="panel space-y-4 p-4">
      {due ? (
        <div>
          <StatementLine st={due} />
          {due.msi > 0 && due.state !== "pagado" && (
            <p className="text-sm text-ink-2">
              Incluye <span className="tabular">{formatMoney(due.msi)}</span> de MSI
            </p>
          )}
          {due.adjust > 0 && due.state !== "pagado" && (
            <p className="text-sm text-ink-2">
              Incluye <span className="tabular">{formatMoney(due.adjust)}</span> que ya debías
            </p>
          )}
        </div>
      ) : (
        <div>
          <p className="text-sm text-ink-2">
            Siguiente pago el {short(s.cycleDue)}, {inDays(Math.max(0, s.daysToNextDue))}
          </p>
          <p className="tabular text-2xl font-semibold">{formatMoney(s.cycleOwed)}</p>
          <p className="text-sm text-ink-2">Lo que llevas hasta hoy; sube con lo que gastes antes del corte del {short(s.nextCut)}.</p>
        </div>
      )}

      <div>
        <div className="flex justify-between text-sm">
          <span className="text-ink-2">Gastado desde el corte</span>
          <span className="tabular font-medium">{formatMoney(s.cycleSpent - s.cycleAdjust)}</span>
        </div>
        {s.cycleAdjust !== 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-ink-2">{s.cycleAdjust > 0 ? "Saldo que ya debías" : "Corrección de saldo"}</span>
            <span className="tabular font-medium">{formatMoney(s.cycleAdjust)}</span>
          </div>
        )}
        {s.laterAdjust > 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-ink-2">Saldo para pagos siguientes</span>
            <span className="tabular font-medium">{formatMoney(s.laterAdjust)}</span>
          </div>
        )}
        <div className="mt-2 h-1.5 rounded-full bg-track">
          <div className="h-full rounded-full bg-accent" style={{ width: `${s.cycleProgress * 100}%` }} />
        </div>
        <div className="mt-1.5 flex justify-between text-xs text-ink-2">
          <span>Corte anterior</span>
          <span>
            Próximo corte {short(s.nextCut)}, {inDays(s.daysToCut)}
          </span>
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
