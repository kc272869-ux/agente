import { ChevronRight, Repeat } from "lucide-react";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { CATEGORY_ICONS, CategoryBadge } from "@/components/CategoryIcon";
import { requireAuth } from "@/lib/auth";
import { loadSubscriptions } from "@/lib/subs";
import { deleteCategory, getCategories, spendingBetween, upsertCategory } from "@/lib/db";
import { formatMoney, monthStart, nextMonthStart, todayISO } from "@/lib/dates";
import { byCategory } from "@/lib/summaries";
import type { Category } from "@/lib/types";
import { logoutAction } from "../login/actions";

async function saveCategory(formData: FormData) {
  "use server";
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const budget = Number(formData.get("monthly_budget"));
  const icon = String(formData.get("icon") ?? "tag");
  await upsertCategory({
    id: Number(formData.get("id")) || undefined,
    name,
    icon: icon in CATEGORY_ICONS ? icon : "tag",
    monthly_budget: budget > 0 ? budget : null,
  });
  revalidatePath("/", "layout");
}

async function removeCategory(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteCategory(id); // los gastos quedan "Sin categoría"
  revalidatePath("/", "layout");
}

function CategoryForm({ cat, submitLabel }: { cat?: Category; submitLabel: string }) {
  return (
    <form action={saveCategory} className="grid grid-cols-2 gap-3">
      {cat && <input type="hidden" name="id" value={cat.id} />}
      <label className="col-span-2 flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Nombre</span>
        <input name="name" defaultValue={cat?.name} className="field" required />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Ícono</span>
        <select name="icon" defaultValue={cat?.icon ?? "tag"} className="field">
          {Object.entries(CATEGORY_ICONS).map(([key, { label }]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Presupuesto al mes</span>
        <input name="monthly_budget" type="number" inputMode="numeric" min="0" defaultValue={cat?.monthly_budget ?? ""} placeholder="Sin límite" className="field" />
      </label>
      <button className="btn col-span-2">{submitLabel}</button>
    </form>
  );
}

export default async function CategoriasPage() {
  await requireAuth();
  const today = todayISO();
  const [cats, expenses, subs] = await Promise.all([
    getCategories(),
    spendingBetween(monthStart(today), nextMonthStart(today)),
    loadSubscriptions(today),
  ]);
  const totals = byCategory(expenses, cats);
  const pending = subs.candidates.length;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">Categorías</h1>
        <p className="mt-1 text-sm text-ink-2">Con presupuesto, el bot te avisa al llegar a 80% y a 100%.</p>
      </div>

      <Link href="/suscripciones" className="panel flex items-center gap-3 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <Repeat size={20} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Suscripciones</span>
          <span className="block text-sm text-ink-2">
            {subs.confirmed.length > 0
              ? `${formatMoney(subs.monthly)} al mes · ${formatMoney(subs.annual)} al año`
              : "Cargos que se repiten cada mes"}
          </span>
          {pending > 0 && (
            <span className="mt-0.5 block text-sm font-medium text-accent">
              {pending === 1 ? "1 por revisar" : `${pending} por revisar`}
            </span>
          )}
        </span>
        <ChevronRight size={20} className="text-ink-2" aria-hidden />
      </Link>

      <ul className="panel divide-y divide-line overflow-hidden">
        {cats.map((c) => {
          const spent = totals.find((t) => t.categoryId === c.id)?.total ?? 0;
          const budget = c.monthly_budget ? Number(c.monthly_budget) : null;
          const pct = budget ? spent / budget : null;
          return (
            <li key={c.id}>
              <details>
                <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-track">
                  <CategoryBadge name={c.icon} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{c.name}</span>
                    {pct != null ? (
                      <span className="mt-1.5 block">
                        <span className="block h-1.5 rounded-full bg-track">
                          <span
                            className={`block h-full rounded-full ${pct >= 1 ? "bg-danger" : pct >= 0.8 ? "bg-warn" : "bg-accent"}`}
                            style={{ width: `${Math.min(100, pct * 100)}%` }}
                          />
                        </span>
                        <span className={`mt-1 block text-xs ${pct >= 1 ? "font-semibold text-danger" : "text-ink-2"}`}>
                          {formatMoney(spent)} de {formatMoney(budget!)}
                          {pct >= 1 ? ", excedido" : ""}
                        </span>
                      </span>
                    ) : (
                      <span className="block text-sm text-ink-2">{formatMoney(spent)} este mes</span>
                    )}
                  </span>
                </summary>
                <div className="space-y-4 bg-paper/60 p-4">
                  <CategoryForm cat={c} submitLabel="Guardar cambios" />
                  <form action={removeCategory}>
                    <input type="hidden" name="id" value={c.id} />
                    <button className="text-sm font-medium text-danger">Eliminar categoría</button>
                  </form>
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      <section className="panel p-4" aria-labelledby="nueva">
        <h2 id="nueva" className="mb-3 text-base font-semibold">Nueva categoría</h2>
        <CategoryForm submitLabel="Agregar categoría" />
      </section>

      <form action={logoutAction} className="text-center">
        <button className="text-sm text-ink-2 underline underline-offset-4">Cerrar sesión</button>
      </form>
    </div>
  );
}
