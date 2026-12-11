import { Trash2 } from "lucide-react";
import { revalidatePath } from "next/cache";
import { CardVisual } from "@/components/CardVisual";
import { MsiList } from "@/components/MsiList";
import { requireAuth } from "@/lib/auth";
import { cardStatus, cardsLookbackStart, type CardStatus } from "@/lib/cards";
import {
  cardExpensesSince,
  cardPaymentsSince,
  deleteCard,
  deleteCardPayment,
  getCards,
  insertCardPayment,
  upsertCard,
} from "@/lib/db";
import { formatMoney, todayISO } from "@/lib/dates";
import type { Card, CardPayment } from "@/lib/types";

const COLORS = [
  { value: "#1F6F5C", label: "Verde" },
  { value: "#24408E", label: "Azul" },
  { value: "#6B2FA0", label: "Morado" },
  { value: "#A3262A", label: "Rojo" },
  { value: "#C46A12", label: "Naranja" },
  { value: "#2B2F36", label: "Grafito" },
];

function day(v: FormDataEntryValue | null): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

async function saveCard(formData: FormData) {
  "use server";
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const last4 = String(formData.get("last4") ?? "").trim();
  const limit = Number(formData.get("credit_limit"));
  const kind = formData.get("kind") === "debito" ? "debito" : "credito";
  await upsertCard({
    id: Number(formData.get("id")) || undefined,
    name,
    bank: String(formData.get("bank") ?? "").trim() || null,
    last4: /^\d{4}$/.test(last4) ? last4 : null,
    kind,
    cut_day: kind === "credito" ? day(formData.get("cut_day")) : null,
    payment_day: kind === "credito" ? day(formData.get("payment_day")) : null,
    credit_limit: kind === "credito" && limit > 0 ? limit : null,
    color: String(formData.get("color") ?? COLORS[0].value),
  });
  revalidatePath("/", "layout");
}

async function addPayment(formData: FormData) {
  "use server";
  await requireAuth();
  const cardId = Number(formData.get("card_id"));
  const amount = Math.round(Number(formData.get("amount")) * 100) / 100;
  const today = todayISO();
  const date = String(formData.get("paid_on") ?? "");
  const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? date : today;
  if (!cardId || !(amount > 0) || amount >= 10_000_000) return;
  await insertCardPayment({ card_id: cardId, amount, paid_on: paidOn, source: "web" });
  revalidatePath("/", "layout");
}

async function removePayment(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteCardPayment(id);
  revalidatePath("/", "layout");
}

function PaymentsPanel({ status, payments, today }: { status: CardStatus; payments: CardPayment[]; today: string }) {
  const st = status.statement;
  const owes = st && st.amount > 0 && st.state !== "pagado" ? st : null;
  return (
    <div className="panel">
      <div className="space-y-3 p-4">
        <h3 className="text-sm font-semibold">Pagos a la tarjeta</h3>
        {owes && (
          <form action={addPayment}>
            <input type="hidden" name="card_id" value={status.card.id} />
            <input type="hidden" name="amount" value={owes.remaining} />
            <input type="hidden" name="paid_on" value={today} />
            <button className="btn w-full">
              Ya pagué {owes.state === "parcial" ? "lo que falta" : "el total"}: {formatMoney(owes.remaining)}
            </button>
          </form>
        )}
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">
            {owes ? "Pagué otro monto" : "Registrar un pago"}
          </summary>
          <form action={addPayment} className="mt-2 grid grid-cols-2 gap-3">
            <input type="hidden" name="card_id" value={status.card.id} />
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Monto</span>
              <input name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required className="field" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-ink-2">Fecha</span>
              <input name="paid_on" type="date" defaultValue={today} max={today} required className="field" />
            </label>
            <button className="btn col-span-2">Registrar pago</button>
          </form>
        </details>
        <p className="text-xs text-ink-2">Los pagos no cuentan como gasto: abonan a lo que ya gastaste con la tarjeta.</p>
      </div>
      {payments.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-1">
              <span className="flex-1 text-sm">
                <span className="tabular font-medium">{formatMoney(Number(p.amount))}</span>
                <span className="text-ink-2"> · {shortDate(p.paid_on)}</span>
              </span>
              <form action={removePayment}>
                <input type="hidden" name="id" value={p.id} />
                <button className="grid min-h-11 min-w-11 place-items-center text-ink-2" aria-label={`Borrar pago de ${formatMoney(Number(p.amount))}`}>
                  <Trash2 size={18} aria-hidden />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const shortDate = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

async function removeCard(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteCard(id); // sus gastos se conservan, sin tarjeta
  revalidatePath("/", "layout");
}

function CardForm({ card, submitLabel }: { card?: Card; submitLabel: string }) {
  return (
    <form action={saveCard} className="grid grid-cols-2 gap-3">
      {card && <input type="hidden" name="id" value={card.id} />}
      <label className="col-span-2 flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Cómo la llamas</span>
        <input name="name" defaultValue={card?.name} placeholder="Nu, BBVA Azul…" className="field" required />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Banco</span>
        <input name="bank" defaultValue={card?.bank ?? ""} className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Últimos 4 dígitos</span>
        <input name="last4" defaultValue={card?.last4 ?? ""} inputMode="numeric" pattern="\d{4}" maxLength={4} className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Tipo</span>
        <select name="kind" defaultValue={card?.kind ?? "credito"} className="field">
          <option value="credito">Crédito</option>
          <option value="debito">Débito</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Límite de crédito</span>
        <input name="credit_limit" type="number" inputMode="numeric" min="0" defaultValue={card?.credit_limit ?? ""} className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Día de corte</span>
        <input name="cut_day" type="number" inputMode="numeric" min="1" max="31" defaultValue={card?.cut_day ?? ""} className="field" />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-ink-2">Día límite de pago</span>
        <input name="payment_day" type="number" inputMode="numeric" min="1" max="31" defaultValue={card?.payment_day ?? ""} className="field" />
      </label>
      <fieldset className="col-span-2">
        <legend className="mb-1.5 text-sm text-ink-2">Color</legend>
        <div className="flex gap-2.5">
          {COLORS.map((c) => (
            <label key={c.value} className="relative">
              <input
                type="radio"
                name="color"
                value={c.value}
                defaultChecked={(card?.color ?? COLORS[0].value).toUpperCase() === c.value}
                className="peer sr-only"
              />
              <span
                className="block size-9 rounded-full ring-offset-2 ring-offset-surface peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-accent"
                style={{ background: c.value }}
              />
              <span className="sr-only">{c.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn col-span-2">{submitLabel}</button>
    </form>
  );
}

export default async function TarjetasPage() {
  await requireAuth();
  const today = todayISO();
  const lookback = cardsLookbackStart(today);
  const [cards, expenses, payments] = await Promise.all([
    getCards(),
    cardExpensesSince(lookback),
    cardPaymentsSince(lookback),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold">Tarjetas</h1>
        <p className="mt-1 text-sm text-ink-2">
          Con el día de corte y de pago te digo cuánto pagar y cuándo, y el bot te avisa 3 días antes. Cuando registras el pago, deja de avisarte.
        </p>
      </div>

      {cards.map((card) => {
        const status = cardStatus(card, expenses, today, payments);
        return (
        <section key={card.id} aria-label={card.name} className="flex flex-col gap-3">
          <CardVisual card={card} status={status} />
          {status && <MsiList status={status} />}
          {status && card.kind === "credito" && (
            <PaymentsPanel status={status} payments={payments.filter((p) => p.card_id === card.id)} today={today} />
          )}
          {card.kind === "credito" && (!card.cut_day || !card.payment_day) && (
            <p className="px-1 text-sm text-warn">Falta el día de corte o de pago para calcular tus pagos.</p>
          )}
          <details className="panel">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Editar tarjeta</summary>
            <div className="space-y-4 border-t border-line p-4">
              <CardForm card={card} submitLabel="Guardar cambios" />
              <form action={removeCard}>
                <input type="hidden" name="id" value={card.id} />
                <button className="text-sm font-medium text-danger">Eliminar tarjeta</button>
              </form>
            </div>
          </details>
        </section>
        );
      })}

      <section className="panel p-4" aria-labelledby="nueva">
        <h2 id="nueva" className="mb-3 text-base font-semibold">
          {cards.length ? "Agregar otra tarjeta" : "Agrega tu primera tarjeta"}
        </h2>
        <CardForm submitLabel="Agregar tarjeta" />
      </section>
    </div>
  );
}
