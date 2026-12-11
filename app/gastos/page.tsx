import { CalendarClock, Download, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { CategoryBadge } from "@/components/CategoryIcon";
import { PaymentOptions } from "@/components/PaymentOptions";
import { requireAuth } from "@/lib/auth";
import { dateLabel, msiLine } from "@/lib/bot";
import { MSI_OPTIONS } from "@/lib/cards";
import { getCards, getCategories, msiPurchasesBetween, spendingBetween } from "@/lib/db";
import { formatMoney, todayISO, addDays } from "@/lib/dates";
import { applyFilters, monthRange, readFilters } from "@/lib/filters";
import { spendKey, type SpendItem } from "@/lib/spending";
import { sum } from "@/lib/summaries";
import { PAYMENT_LABELS, type Card, type Category, type Expense } from "@/lib/types";
import { deleteExpenseAction, quickAddAction, updateExpenseAction } from "./actions";

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function dayTitle(iso: string, today: string): string {
  if (iso === today) return "Hoy";
  if (iso === addDays(today, -1)) return "Ayer";
  const d = new Date(`${iso}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
}

function paymentLabel(e: Expense, cards: Card[]): string {
  const card = cards.find((c) => c.id === e.card_id);
  return card ? card.name : PAYMENT_LABELS[e.payment_method];
}

/** Formulario para editar el gasto original (en compras a MSI, la compra completa). */
function EditExpense({ e, cats, cards }: { e: Expense; cats: Category[]; cards: Card[] }) {
  return (
    <div className="space-y-3 bg-paper/60 px-4 py-4">
      <form action={updateExpenseAction} className="grid grid-cols-2 gap-3">
        <input type="hidden" name="id" value={e.id} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">{e.msi_months ? "Total de la compra" : "Monto"}</span>
          <input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={e.amount} className="field" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Fecha</span>
          <input name="spent_at" type="date" defaultValue={e.spent_at} className="field" />
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Descripción</span>
          <input name="description" defaultValue={e.description} className="field" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Categoría</span>
          <select name="category_id" defaultValue={e.category_id ?? ""} className="field">
            <option value="">Sin categoría</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Pago</span>
          <select name="pago" defaultValue={e.card_id ? `c:${e.card_id}` : `m:${e.payment_method}`} className="field">
            <PaymentOptions cards={cards} />
          </select>
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Meses sin intereses (solo crédito)</span>
          <select name="msi_months" defaultValue={e.msi_months ?? ""} className="field">
            <option value="">No, pago normal</option>
            {MSI_OPTIONS.map((n) => (
              <option key={n} value={n}>{n} meses</option>
            ))}
          </select>
        </label>
        <button className="btn col-span-2">Guardar cambios</button>
      </form>
      <form action={deleteExpenseAction} className="flex items-center justify-between gap-3">
        <input type="hidden" name="id" value={e.id} />
        {e.raw_text ? (
          <p className="min-w-0 truncate text-xs text-ink-2">Escribiste: “{e.raw_text}”</p>
        ) : (
          <span />
        )}
        <button className="shrink-0 text-sm font-medium text-danger">
          {e.msi_months ? "Borrar compra" : "Borrar gasto"}
        </button>
      </form>
    </div>
  );
}

export default async function GastosPage({ searchParams }: PageProps<"/gastos">) {
  await requireAuth();
  const f = readFilters(await searchParams);
  const [from, to] = monthRange(f);
  const [all, msiBought, cats, cards] = await Promise.all([
    spendingBetween(from, to),
    msiPurchasesBetween(from, to),
    getCategories(),
    getCards(),
  ]);
  const expenses = applyFilters(all, f);
  const purchases = applyFilters(msiBought, f);
  const today = todayISO();
  const filtered = f.categoria != null || f.pago != null;
  const qs = new URLSearchParams({
    mes: f.month.slice(0, 7),
    ...(f.categoria ? { categoria: String(f.categoria) } : {}),
    ...(f.pago ? { pago: f.pago } : {}),
  });

  const byDay = new Map<string, SpendItem[]>();
  for (const e of expenses) byDay.set(e.spent_at, [...(byDay.get(e.spent_at) ?? []), e]);

  return (
    <div className="flex flex-col gap-5">
      <form action={quickAddAction} className="flex gap-2">
        <input
          name="text"
          className="field flex-1"
          placeholder="150 tacos efectivo"
          aria-label="Registrar gasto, escríbelo como al bot"
          autoComplete="off"
          enterKeyHint="send"
          required
        />
        <button className="btn">Agregar</button>
      </form>

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          <span className="tabular text-2xl font-semibold text-ink">{formatMoney(sum(expenses))}</span>
          <span className="ml-2">{expenses.length} gastos</span>
        </p>
        <a href={`/gastos/csv?${qs}`} className="btn-quiet !px-3" aria-label="Descargar CSV">
          <Download size={18} />
        </a>
      </div>

      <details className="panel group" open={filtered}>
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium">
          <SlidersHorizontal size={16} aria-hidden />
          Filtros{filtered ? " activos" : ""}
        </summary>
        <form method="get" className="grid grid-cols-1 gap-3 border-t border-line p-4 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Mes</span>
            <input type="month" name="mes" defaultValue={f.month.slice(0, 7)} className="field" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Categoría</span>
            <select name="categoria" defaultValue={f.categoria ?? ""} className="field">
              <option value="">Todas</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">Pago</span>
            <select name="pago" defaultValue={f.pago ?? ""} className="field">
              <option value="">Todos</option>
              <PaymentOptions cards={cards} />
            </select>
          </label>
          <div className="flex gap-2 sm:col-span-3">
            <button className="btn flex-1">Aplicar</button>
            {filtered && (
              <a href={`/gastos?mes=${f.month.slice(0, 7)}`} className="btn-quiet">Quitar</a>
            )}
          </div>
        </form>
      </details>

      {purchases.length > 0 && (
        <section aria-labelledby="msi-compras">
          <h2 id="msi-compras" className="mb-1 px-1 text-sm font-medium">Compras a meses de este mes</h2>
          <p className="mb-2 px-1 text-xs text-ink-2">
            No suman al total de hoy: cada mes cuenta solo su mensualidad, el día del corte.
          </p>
          <ul className="panel divide-y divide-line overflow-hidden">
            {purchases.map((e) => {
              const cat = cats.find((c) => c.id === e.category_id);
              return (
                <li key={e.id}>
                  <details>
                    <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-track">
                      <CategoryBadge name={cat?.icon} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium first-letter:uppercase">{e.description || "Compra"}</span>
                        <span className="block text-sm text-ink-2">{msiLine(e, cards)}</span>
                      </span>
                      <span className="tabular text-ink-2">{formatMoney(Number(e.amount))}</span>
                    </summary>
                    <EditExpense e={e} cats={cats} cards={cards} />
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {expenses.length === 0 && (
        <p className="py-10 text-center text-ink-2">
          {filtered ? "Ningún gasto coincide con estos filtros." : "Aún no hay gastos este mes. Escribe uno arriba o mándalo al bot."}
        </p>
      )}

      {[...byDay.entries()].map(([day, items]) => (
        <section key={day} aria-label={dayTitle(day, today)}>
          <h2 className="mb-2 flex justify-between px-1 text-sm">
            <span className="font-medium first-letter:uppercase">{dayTitle(day, today)}</span>
            <span className="tabular text-ink-2">{formatMoney(sum(items))}</span>
          </h2>
          <ul className="panel divide-y divide-line overflow-hidden">
            {items.map((e) => {
              const cat = cats.find((c) => c.id === e.category_id);
              const inst = e.installment;
              return (
                <li key={spendKey(e)}>
                  <details>
                    <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-track">
                      <CategoryBadge name={cat?.icon} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium first-letter:uppercase">{e.description || "Gasto"}</span>
                        <span className="block truncate text-sm text-ink-2">
                          {inst ? `Mensualidad ${inst.n} de ${inst.of}` : cat?.name ?? "Sin categoría"}, {paymentLabel(e, cards)}
                        </span>
                      </span>
                      <span className="tabular font-semibold">{formatMoney(Number(e.amount))}</span>
                    </summary>
                    {inst ? (
                      <div className="flex items-start gap-3 bg-paper/60 px-4 py-4 text-sm">
                        <CalendarClock size={18} className="mt-0.5 shrink-0 text-ink-2" aria-hidden />
                        <div className="flex-1 space-y-3">
                          <p>
                            Es la mensualidad {inst.n} de {inst.of} de una compra de {formatMoney(inst.total)} del{" "}
                            {dateLabel(inst.purchaseDate, today)}.
                          </p>
                          <Link href={`/gastos?mes=${inst.purchaseDate.slice(0, 7)}`} className="btn-quiet">
                            Editar la compra
                          </Link>
                        </div>
                      </div>
                    ) : (
                      <EditExpense e={e} cats={cats} cards={cards} />
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
