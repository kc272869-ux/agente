import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth";
import { deleteCategory, getCategories, upsertCategory } from "@/lib/db";

async function saveCategory(formData: FormData) {
  "use server";
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const budget = Number(formData.get("monthly_budget"));
  await upsertCategory({
    id: Number(formData.get("id")) || undefined,
    name,
    emoji: String(formData.get("emoji") ?? "").trim() || "🏷️",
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

export default async function CategoriasPage() {
  await requireAuth();
  const cats = await getCategories();
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-bold">Categorías y presupuestos</h1>
        <p className="text-sm text-ink-2">
          El bot usa estas categorías. Con presupuesto mensual te avisa al llegar a 80% y 100%.
        </p>
      </div>
      <ul className="card divide-y divide-line">
        {cats.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 p-3">
            <form action={saveCategory} className="flex flex-1 flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={c.id} />
              <input name="emoji" defaultValue={c.emoji} className="input w-14 text-center" aria-label="Emoji" />
              <input name="name" defaultValue={c.name} className="input flex-1" aria-label="Nombre" required />
              <input
                name="monthly_budget"
                type="number"
                min="0"
                step="1"
                defaultValue={c.monthly_budget ?? ""}
                placeholder="Presupuesto/mes"
                className="input w-36"
                aria-label="Presupuesto mensual"
              />
              <button className="btn-ghost">Guardar</button>
            </form>
            <form action={removeCategory}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn-ghost text-critical" aria-label={`Borrar ${c.name}`}>✕</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={saveCategory} className="card flex flex-wrap items-center gap-2 p-3">
        <input name="emoji" placeholder="🏷️" className="input w-14 text-center" aria-label="Emoji" />
        <input name="name" placeholder="Nueva categoría" className="input flex-1" aria-label="Nombre" required />
        <input name="monthly_budget" type="number" min="0" placeholder="Presupuesto/mes" className="input w-36" aria-label="Presupuesto mensual" />
        <button className="btn">Añadir</button>
      </form>
    </div>
  );
}
