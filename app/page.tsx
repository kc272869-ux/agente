import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { DailyChart } from "@/components/DailyChart";
import { LeftCard } from "@/components/LeftCard";
import { computeLeft } from "@/lib/queda";
import { requireAuth } from "@/lib/auth";
import { cardStatuses } from "@/lib/bot";
import { getCategories, spendingBetween } from "@/lib/db";
import { formatMoney, monthLabel, nextMonthStart, prevMonthStart, todayISO } from "@/lib/dates";
import { byCategory, byDay, sum, topMerchants } from "@/lib/summaries";
import { Ticket } from "@/components/Ticket";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

export default async function Resumen({ searchParams }: PageProps<"/">) {
  await requireAuth();
  const { mes } = await searchParams;
  const today = todayISO();
  const thisMonth = `${today.slice(0, 7)}-01`;
  const month = typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes) ? `${mes}-01` : thisMonth;
  const next = nextMonthStart(month);
  const prev = prevMonthStart(month);
  const isCurrent = month === thisMonth;

  const [expenses, prevExpenses, cats, statuses, left] = await Promise.all([
    spendingBetween(month, next),
    spendingBetween(prev, month),
    getCategories(),
    isCurrent ? cardStatuses(today) : Promise.resolve([]),
    isCurrent ? computeLeft(today) : Promise.resolve(null),
  ]);

  const total = sum(expenses);
  const days = byDay(expenses, month, next);
  const daysElapsed = isCurrent ? Number(today.slice(8, 10)) : days.length;
  const payments = statuses
    .filter((s) => s.statement && s.statement.amount > 0 && s.statement.state !== "pagado")
    .sort((a, b) => a.statement!.daysToDue - b.statement!.daysToDue);
  const merchants = topMerchants(expenses, 5);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <Link href={`/?mes=${prev.slice(0, 7)}`} className="btn-quiet !px-3" aria-label="Mes anterior">
          <ChevronLeft size={20} />
        </Link>
        <h1 className="text-xl font-semibold first-letter:uppercase">{isCurrent ? "Este mes" : monthLabel(month)}</h1>
        {isCurrent ? (
          <span className="w-11" />
        ) : (
          <Link href={`/?mes=${next.slice(0, 7)}`} className="btn-quiet !px-3" aria-label="Mes siguiente">
            <ChevronRight size={20} />
          </Link>
        )}
      </div>

      {isCurrent && <LeftCard left={left} />}

      <Ticket
        monthLabel={monthLabel(month)}
        total={total}
        count={expenses.length}
        prevTotal={sum(prevExpenses)}
        avgPerDay={daysElapsed ? total / daysElapsed : 0}
        categories={byCategory(expenses, cats)}
      />

      {payments.length > 0 && (
        <section aria-labelledby="pagos">
          <h2 id="pagos" className="mb-2 text-base font-semibold">Pagos de tarjeta</h2>
          <ul className="panel divide-y divide-line">
            {payments.map((s) => {
              const st = s.statement!;
              return (
                <li key={s.card.id}>
                  <Link href="/tarjetas" className="flex items-center gap-3 p-4">
                    <span className="h-8 w-1.5 rounded-full" style={{ background: s.card.color }} aria-hidden />
                    <span className="flex-1">
                      <span className="block font-medium">{s.card.name}</span>
                      <span className={`text-sm ${st.daysToDue <= 3 ? "font-semibold text-danger" : "text-ink-2"}`}>
                        {st.overdue
                          ? `Venció el ${short(st.due)}`
                          : `Vence el ${short(st.due)}${st.daysToDue === 0 ? ", hoy" : st.daysToDue === 1 ? ", mañana" : `, en ${st.daysToDue} días`}`}
                      </span>
                      {st.state === "parcial" && (
                        <span className="block text-sm text-ink-2">
                          Pagaste {formatMoney(st.paid)} de {formatMoney(st.amount)}
                        </span>
                      )}
                      {st.msi > 0 && (
                        <span className="block text-sm text-ink-2">Incluye {formatMoney(st.msi)} de MSI</span>
                      )}
                    </span>
                    <span className="tabular font-semibold">{formatMoney(st.remaining)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="panel p-4" aria-labelledby="dias">
        <h2 id="dias" className="mb-1 text-base font-semibold">Gasto por día</h2>
        <DailyChart data={days} today={isCurrent ? today : next} />
      </section>

      {merchants.length > 0 && (
        <section aria-labelledby="top">
          <h2 id="top" className="mb-2 text-base font-semibold">Donde más gastaste</h2>
          <ol className="panel divide-y divide-line">
            {merchants.map((m) => (
              <li key={m.name} className="flex justify-between gap-3 px-4 py-3">
                <span className="truncate first-letter:uppercase">{m.name}</span>
                <span className="tabular font-medium">{formatMoney(m.total)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
