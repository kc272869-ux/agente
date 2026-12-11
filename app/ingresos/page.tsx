import { ChevronLeft } from "lucide-react";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { deleteIncome, incomesSince, insertIncome, updateIncome } from "@/lib/db";
import { addDays, formatMoney, monthLabel, todayISO } from "@/lib/dates";
import { RECURRENCE_LABELS, RECURRENCES, type Income, type Recurrence } from "@/lib/types";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

function readIncome(formData: FormData) {
  const amount = Number(formData.get("amount"));
  const rec = String(formData.get("recurrence") ?? "unica");
  const date = String(formData.get("received_on") ?? "");
  const today = todayISO();
  return {
    amount,
    name: String(formData.get("name") ?? "").trim() || (rec === "quincenal" ? "Quincena" : "Ingreso"),
    received_on: /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? date : today,
    recurrence: (RECURRENCES.includes(rec as Recurrence) ? rec : "unica") as Recurrence,
  };
}

async function saveIncome(formData: FormData) {
  "use server";
  await requireAuth();
  const data = readIncome(formData);
  if (!(data.amount > 0)) return;
  const id = Number(formData.get("id"));
  if (id) await updateIncome(id, data);
  else await insertIncome({ ...data, source: "web" });
  revalidatePath("/", "layout");
}

async function removeIncome(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteIncome(id);
  revalidatePath("/", "layout");
}

function IncomeForm({ income, today, submitLabel }: { income?: Income; today: string; submitLabel: string }) {
  return (
    <form action={saveIncome} className="grid grid-cols-2 gap-3">
      {income && <input type="hidden" name="id" value={income.id} />}
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Monto</span>
        <input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={income?.amount} className="field" required />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Fecha</span>
        <input name="received_on" type="date" max={today} defaultValue={income?.received_on ?? today} className="field" />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-sm">
        <span className="text-ink-2">De qué es</span>
        <input name="name" defaultValue={income?.name} placeholder="Quincena, venta, trabajo extra…" className="field" />
      </label>
      <label className="col-span-2 flex flex-col gap-1 text-sm">
        <span className="text-ink-2">¿Se repite?</span>
        <select name="recurrence" defaultValue={income?.recurrence ?? "unica"} className="field">
          {RECURRENCES.map((r) => (
            <option key={r} value={r}>
              {r === "quincenal" ? "Cada quincena (15 y último del mes)" : RECURRENCE_LABELS[r]}
            </option>
          ))}
        </select>
      </label>
      <button className="btn col-span-2">{submitLabel}</button>
    </form>
  );
}

export default async function IngresosPage() {
  await requireAuth();
  const today = todayISO();
  const incomes = await incomesSince(addDays(today, -95));

  const byMonth = new Map<string, Income[]>();
  for (const i of incomes) {
    const key = i.received_on.slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), i]);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-2">
        <Link href="/" className="btn-quiet !px-3" aria-label="Volver al resumen">
          <ChevronLeft size={20} />
        </Link>
        <h1 className="text-xl font-semibold">Ingresos</h1>
      </div>

      <section className="panel p-4" aria-labelledby="nuevo">
        <h2 id="nuevo" className="mb-1 text-base font-semibold">Registrar ingreso</h2>
        <p className="mb-3 text-sm text-ink-2">
          También puedes escribirle al bot: <i>me pagaron 9,500</i>. Registra cada ingreso por separado, aunque sean varios en la semana.
        </p>
        <IncomeForm today={today} submitLabel="Guardar ingreso" />
      </section>

      {incomes.length === 0 && <p className="py-6 text-center text-ink-2">Aún no hay ingresos registrados.</p>}

      {[...byMonth.entries()].map(([month, items]) => (
        <section key={month} aria-label={monthLabel(`${month}-01`)}>
          <h2 className="mb-2 flex justify-between px-1 text-sm">
            <span className="font-medium first-letter:uppercase">{monthLabel(`${month}-01`)}</span>
            <span className="tabular text-ink-2">{formatMoney(items.reduce((s, i) => s + Number(i.amount), 0))}</span>
          </h2>
          <ul className="panel divide-y divide-line overflow-hidden">
            {items.map((i) => (
              <li key={i.id}>
                <details>
                  <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-track">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{i.name}</span>
                      <span className="block text-sm text-ink-2">
                        {short(i.received_on)}, {RECURRENCE_LABELS[i.recurrence].toLowerCase()}
                      </span>
                    </span>
                    <span className="tabular font-semibold text-accent">+{formatMoney(Number(i.amount))}</span>
                  </summary>
                  <div className="space-y-3 bg-paper/60 px-4 py-4">
                    <IncomeForm income={i} today={today} submitLabel="Guardar cambios" />
                    <form action={removeIncome} className="flex justify-end">
                      <input type="hidden" name="id" value={i.id} />
                      <button className="min-h-11 text-sm font-medium text-danger">Borrar ingreso</button>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
