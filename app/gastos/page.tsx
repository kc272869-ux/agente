import { requireAuth } from "@/lib/auth";
import { expensesBetween, getCategories } from "@/lib/db";
import { formatMoney } from "@/lib/dates";
import { applyFilters, monthRange, readFilters } from "@/lib/filters";
import { sum } from "@/lib/summaries";
import { PAYMENT_LABELS, PAYMENT_METHODS } from "@/lib/types";
import { deleteExpenseAction, quickAddAction, updateExpenseAction } from "./actions";

export default async function GastosPage({ searchParams }: PageProps<"/gastos">) {
  await requireAuth();
  const sp = await searchParams;
  const f = readFilters(sp);
  const [from, to] = monthRange(f);
  const [all, cats] = await Promise.all([expensesBetween(from, to), getCategories()]);
  const expenses = applyFilters(all, f);
  const qs = new URLSearchParams({
    mes: f.month.slice(0, 7),
    ...(f.categoria ? { categoria: String(f.categoria) } : {}),
    ...(f.metodo ? { metodo: f.metodo } : {}),
  });

  return (
    <div className="flex flex-col gap-5">
      <form action={quickAddAction} className="card flex gap-2 p-3">
        <input
          name="text"
          className="input flex-1"
          placeholder='Registrar rápido: "gasté 150 en tacos en efectivo"'
          aria-label="Registrar gasto"
          required
        />
        <button className="btn">Agregar</button>
      </form>

      <form className="flex flex-wrap items-end gap-2 text-sm" method="get">
        <label className="flex flex-col gap-1">
          <span className="text-ink-2">Mes</span>
          <input type="month" name="mes" defaultValue={f.month.slice(0, 7)} className="input" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ink-2">Categoría</span>
          <select name="categoria" defaultValue={f.categoria ?? ""} className="input">
            <option value="">Todas</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-ink-2">Método</span>
          <select name="metodo" defaultValue={f.metodo ?? ""} className="input">
            <option value="">Todos</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{PAYMENT_LABELS[m]}</option>
            ))}
          </select>
        </label>
        <button className="btn-ghost">Filtrar</button>
        <a href={`/gastos/csv?${qs}`} className="btn-ghost ml-auto">⬇ CSV</a>
      </form>

      <p className="text-sm text-ink-2">
        {expenses.length} gastos · <b className="text-ink">{formatMoney(sum(expenses))}</b>
      </p>

      <ul className="card divide-y divide-line">
        {expenses.length === 0 && <li className="p-4 text-sm text-ink-2">No hay gastos con estos filtros.</li>}
        {expenses.map((e) => {
          const cat = cats.find((c) => c.id === e.category_id);
          return (
            <li key={e.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 p-3 text-sm">
                  <span className="text-lg" aria-hidden>{cat?.emoji ?? "❔"}</span>
                  <span className="flex-1">
                    <span className="block font-medium">{e.description || "Gasto"}</span>
                    <span className="text-xs text-ink-2">
                      {e.spent_at} · {cat?.name ?? "Sin categoría"} · {PAYMENT_LABELS[e.payment_method]}
                      {e.source === "web" ? " · web" : ""}
                    </span>
                  </span>
                  <span className="tabular font-semibold">{formatMoney(Number(e.amount))}</span>
                </summary>
                <div className="flex flex-wrap items-end gap-2 border-t border-line p-3 text-sm">
                  <form action={updateExpenseAction} className="flex flex-wrap items-end gap-2">
                    <input type="hidden" name="id" value={e.id} />
                    <input name="amount" type="number" step="0.01" min="0.01" defaultValue={e.amount} className="input w-28" aria-label="Monto" />
                    <input name="description" defaultValue={e.description} className="input w-40" aria-label="Descripción" />
                    <select name="category_id" defaultValue={e.category_id ?? ""} className="input" aria-label="Categoría">
                      <option value="">Sin categoría</option>
                      {cats.map((c) => (
                        <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>
                      ))}
                    </select>
                    <select name="payment_method" defaultValue={e.payment_method} className="input" aria-label="Método">
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>{PAYMENT_LABELS[m]}</option>
                      ))}
                    </select>
                    <input name="spent_at" type="date" defaultValue={e.spent_at} className="input" aria-label="Fecha" />
                    <button className="btn">Guardar</button>
                  </form>
                  <form action={deleteExpenseAction}>
                    <input type="hidden" name="id" value={e.id} />
                    <button className="btn-ghost text-critical">Borrar</button>
                  </form>
                  {e.raw_text && <p className="w-full text-xs text-ink-2">Mensaje original: “{e.raw_text}”</p>}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
