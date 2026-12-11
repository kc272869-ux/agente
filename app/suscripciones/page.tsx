import { ChevronLeft } from "lucide-react";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { deleteSubscription, saveSubscription, updateSubscription } from "@/lib/db";
import { formatMoney, todayISO } from "@/lib/dates";
import { loadSubscriptions } from "@/lib/subs";
import { subscriptionKey } from "@/lib/subscriptions";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const short = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const monthShort = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];

function readDay(v: FormDataEntryValue | null): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

function optionalId(v: FormDataEntryValue | null): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Confirmar o descartar una suscripción detectada. */
async function decide(formData: FormData) {
  "use server";
  await requireAuth();
  const key = String(formData.get("key") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const amount = Number(formData.get("amount"));
  const day = readDay(formData.get("day"));
  const status = formData.get("status") === "confirmada" ? "confirmada" : "descartada";
  // La clave tiene que salir de un nombre real; no se acepta cualquier texto.
  if (!key || key !== subscriptionKey({ merchant: null, description: key }) || !name || !(amount > 0) || !day) return;
  await saveSubscription({
    key,
    name,
    amount,
    day,
    status,
    category_id: optionalId(formData.get("category_id")),
    card_id: optionalId(formData.get("card_id")),
  });
  revalidatePath("/", "layout");
}

async function edit(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  const amount = Number(formData.get("amount"));
  const day = readDay(formData.get("day"));
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !(amount > 0) || !day || !name) return;
  await updateSubscription(id, { amount, day, name });
  revalidatePath("/", "layout");
}

async function stop(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await updateSubscription(id, { status: "descartada" });
  revalidatePath("/", "layout");
}

/** Borra la decisión: si se sigue detectando, vuelve a aparecer en "Por revisar". */
async function forget(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteSubscription(id);
  revalidatePath("/", "layout");
}

export default async function SuscripcionesPage() {
  await requireAuth();
  const today = todayISO();
  const { confirmed, candidates, discarded, monthly, annual } = await loadSubscriptions(today);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-2">
        <Link href="/categorias" className="btn-quiet !px-3" aria-label="Volver a categorías">
          <ChevronLeft size={20} />
        </Link>
        <h1 className="text-xl font-semibold">Suscripciones</h1>
      </div>

      <section className="panel p-4" aria-labelledby="costo">
        <h2 id="costo" className="text-sm text-ink-2">Tus suscripciones te cuestan</h2>
        <p className="tabular text-3xl font-semibold tracking-tight">
          {formatMoney(monthly)} <span className="text-base font-normal text-ink-2">al mes</span>
        </p>
        <p className="mt-0.5 text-sm">
          <span className="tabular font-semibold">{formatMoney(annual)}</span> al año
          <span className="text-ink-2"> · {confirmed.length === 1 ? "1 confirmada" : `${confirmed.length} confirmadas`}</span>
        </p>
        <p className="mt-2 text-xs text-ink-2">El bot te avisa un día antes de cada cobro.</p>
      </section>

      {candidates.length > 0 && (
        <section aria-labelledby="revisar">
          <h2 id="revisar" className="mb-1 text-base font-semibold">Por revisar</h2>
          <p className="mb-2 text-sm text-ink-2">Estos cargos se repiten cada mes. ¿Son suscripciones?</p>
          <ul className="flex flex-col gap-3">
            {candidates.map((c) => (
              <li key={c.key} className="panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="text-sm text-ink-2">
                      Cada mes, alrededor del día {c.day}. Visto en{" "}
                      {c.charges.map((ch) => monthShort(ch.date)).reverse().join(", ")}.
                    </p>
                  </div>
                  <p className="tabular shrink-0 font-semibold">{formatMoney(c.amount)}</p>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(["confirmada", "descartada"] as const).map((status) => (
                    <form key={status} action={decide}>
                      <input type="hidden" name="key" value={c.key} />
                      <input type="hidden" name="name" value={c.name} />
                      <input type="hidden" name="amount" value={c.amount} />
                      <input type="hidden" name="day" value={c.day} />
                      <input type="hidden" name="category_id" value={c.categoryId ?? ""} />
                      <input type="hidden" name="card_id" value={c.cardId ?? ""} />
                      <input type="hidden" name="status" value={status} />
                      <button className={`${status === "confirmada" ? "btn" : "btn-quiet"} w-full`}>
                        {status === "confirmada" ? "Sí, es suscripción" : "No es"}
                      </button>
                    </form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="confirmadas">
        <h2 id="confirmadas" className="mb-2 text-base font-semibold">Confirmadas</h2>
        {confirmed.length === 0 ? (
          <p className="panel p-4 text-sm text-ink-2">
            {candidates.length > 0
              ? "Confirma arriba las que sí son suscripciones para sumar su costo."
              : "Aún no detecto cargos que se repitan. Cuando un mismo cargo aparezca 2 meses seguidos con un monto parecido, lo verás aquí."}
          </p>
        ) : (
          <ul className="panel divide-y divide-line overflow-hidden">
            {confirmed.map(({ sub, amount, nextDate }) => (
              <li key={sub.id}>
                <details>
                  <summary className="flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-track">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{sub.name}</span>
                      <span className="block text-sm text-ink-2">Próximo cobro: {short(nextDate)}</span>
                    </span>
                    <span className="text-right">
                      <span className="tabular block font-semibold">{formatMoney(amount)}</span>
                      <span className="tabular block text-xs text-ink-2">{formatMoney(amount * 12)} al año</span>
                    </span>
                  </summary>
                  <div className="space-y-3 bg-paper/60 px-4 py-4">
                    <form action={edit} className="grid grid-cols-2 gap-3">
                      <input type="hidden" name="id" value={sub.id} />
                      <label className="col-span-2 flex flex-col gap-1 text-sm">
                        <span className="text-ink-2">Nombre</span>
                        <input name="name" defaultValue={sub.name} className="field" required />
                      </label>
                      <label className="flex flex-col gap-1 text-sm">
                        <span className="text-ink-2">Monto al mes</span>
                        <input name="amount" type="number" inputMode="decimal" step="0.01" min="0.01" defaultValue={amount} className="field" required />
                      </label>
                      <label className="flex flex-col gap-1 text-sm">
                        <span className="text-ink-2">Día de cobro</span>
                        <input name="day" type="number" inputMode="numeric" min="1" max="31" defaultValue={sub.day} className="field" required />
                      </label>
                      <button className="btn col-span-2">Guardar cambios</button>
                    </form>
                    <form action={stop} className="flex justify-end">
                      <input type="hidden" name="id" value={sub.id} />
                      <button className="min-h-11 text-sm font-medium text-danger">Ya no la pago</button>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>

      {discarded.length > 0 && (
        <details className="panel">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">
            No son suscripciones ({discarded.length})
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {discarded.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-4 py-1">
                <span className="min-w-0 flex-1 truncate text-sm">{s.name}</span>
                <form action={forget}>
                  <input type="hidden" name="id" value={s.id} />
                  <button className="min-h-11 text-sm font-medium text-accent">Volver a sugerir</button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
