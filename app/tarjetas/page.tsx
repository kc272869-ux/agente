import { ChevronDown, Trash2 } from "lucide-react";
import { revalidatePath } from "next/cache";
import { MsiList } from "@/components/MsiList";
import { CardCycle } from "@/components/wallet/CardCycle";
import { CARD_COLORS, CardEditor } from "@/components/wallet/CardEditor";
import { CardFace, type CardTag } from "@/components/wallet/CardFace";
import { Wallet, type WalletItem } from "@/components/wallet/Wallet";
import { requireAuth } from "@/lib/auth";
import { ADJUST_SOURCE, balanceAdjustments, cardStatus, cardsLookbackStart, type CardStatus } from "@/lib/cards";
import {
  cardExpensesSince,
  cardPaymentsSince,
  deleteCard,
  deleteCardAdjustment,
  deleteCardPayment,
  getCards,
  insertCardAdjustments,
  insertCardPayment,
  upsertCard,
} from "@/lib/db";
import { formatMoney, todayISO } from "@/lib/dates";
import type { Card, CardPayment, Expense } from "@/lib/types";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const shortDate = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const wholeMoney = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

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
  const color = String(formData.get("color") ?? "");
  await upsertCard({
    id: Number(formData.get("id")) || undefined,
    name,
    bank: String(formData.get("bank") ?? "").trim() || null,
    last4: /^\d{4}$/.test(last4) ? last4 : null,
    kind,
    cut_day: kind === "credito" ? day(formData.get("cut_day")) : null,
    payment_day: kind === "credito" ? day(formData.get("payment_day")) : null,
    credit_limit: kind === "credito" && limit > 0 ? limit : null,
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : CARD_COLORS[0].value,
  });
  revalidatePath("/", "layout");
}

async function removeCard(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteCard(id); // sus gastos se conservan, sin tarjeta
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

/** Lo que dice la etiqueta de arriba a la derecha: lo primero que ves con las tarjetas apiladas. */
function tagFor(card: Card, status: CardStatus | null): CardTag | null {
  if (card.kind === "debito") return null;
  if (!status) return { text: "Falta día de corte", tone: "alert" };
  const st = status.statement;
  if (st && st.amount > 0) {
    if (st.state === "pagado") return { text: "Pagada", tone: "ok" };
    if (st.overdue) return { text: `Venció · ${wholeMoney(st.remaining)}`, tone: "alert" };
    return { text: `Paga ${wholeMoney(st.remaining)} · ${shortDate(st.due)}`, tone: st.daysToDue <= 3 ? "alert" : "plain" };
  }
  return null;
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

async function adjustBalance(formData: FormData) {
  "use server";
  await requireAuth();
  const cardId = Number(formData.get("card_id"));
  const total = Number(formData.get("total"));
  const rawStatement = String(formData.get("statement") ?? "").trim();
  const statement = rawStatement === "" ? null : Number(rawStatement);
  const rawNext = String(formData.get("next") ?? "").trim();
  const next = rawNext === "" ? null : Number(rawNext);
  if (!cardId || !Number.isFinite(total) || total < 0 || total >= 10_000_000) return;
  if (statement != null && (!Number.isFinite(statement) || statement < 0)) return;
  if (next != null && (!Number.isFinite(next) || next < 0)) return;

  const today = todayISO();
  const lookback = cardsLookbackStart(today);
  const [cards, expenses, payments] = await Promise.all([getCards(), cardExpensesSince(lookback), cardPaymentsSince(lookback)]);
  const card = cards.find((c) => c.id === cardId);
  const status = card && card.kind === "credito" ? cardStatus(card, expenses, today, payments) : null;
  if (!status) return;
  const cents = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
  const rows = balanceAdjustments(status, today, cents(total)!, cents(statement), cents(next));
  await insertCardAdjustments(rows.map((r) => ({ ...r, card_id: cardId })));
  revalidatePath("/", "layout");
}

async function removeAdjustment(formData: FormData) {
  "use server";
  await requireAuth();
  const id = Number(formData.get("id"));
  if (id) await deleteCardAdjustment(id);
  revalidatePath("/", "layout");
}

/** Para que la deuda coincida con la del banco: lo que ya debías antes de usar la app, o una corrección. */
function BalancePanel({ status, adjustments }: { status: CardStatus; adjustments: Expense[] }) {
  const msiPending = status.msiActive.reduce((s, p) => s + p.remainingAmount, 0);
  const current = Math.round((status.debt - msiPending) * 100) / 100;
  const st = status.statement;
  const fresh = status.debt === 0 && adjustments.length === 0;
  return (
    <details className="panel" open={fresh}>
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2">
        <span>
          <span className="block text-sm font-semibold">{fresh ? "¿Ya debes algo en esta tarjeta?" : "Ajustar a lo que dice mi banco"}</span>
          <span className="block text-xs text-ink-2">
            {fresh ? "Pon lo que debes hoy y empiezo a contar desde ahí." : "Si tu deuda aquí no coincide con la de tu app del banco."}
          </span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-ink-2" aria-hidden />
      </summary>
      <form action={adjustBalance} className="grid gap-3 border-t border-line p-4">
        <input type="hidden" name="card_id" value={status.card.id} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-ink-2">Deuda total hoy</span>
          <input name="total" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={current || ""} placeholder="0.00" required className="field" />
          <span className="text-xs text-ink-2">Sin contar lo que falta de compras a meses sin intereses que registraste aquí.</span>
        </label>
        {st ? (
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">
              De eso, lo que falta pagar del corte del {shortDate(st.cut)} {st.overdue ? "(ya venció)" : `(vence el ${shortDate(st.due)})`}
            </span>
            <input name="statement" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={st.remaining || ""} placeholder="0.00" className="field" />
            <span className="text-xs text-ink-2">Es el pago para no generar intereses. Lo demás se paga en el siguiente corte.</span>
          </label>
        ) : (
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-ink-2">
              De eso, lo que vas a pagar el {shortDate(status.cycleDue)} (corte del {shortDate(status.nextCut)})
            </span>
            <input name="next" type="number" inputMode="decimal" min="0" step="0.01" defaultValue={status.laterAdjust > 0 ? status.cycleOwed : ""} placeholder="Todo" className="field" />
            <span className="text-xs text-ink-2">
              Lo que te dice tu banco que pagues este mes. Lo demás lo cuento para el pago siguiente. Déjalo vacío si es todo.
            </span>
          </label>
        )}
        <button className="btn">Guardar deuda</button>
        <p className="text-xs text-ink-2">No cuenta como gasto: solo corrige lo que debes en la tarjeta.</p>
      </form>
      {adjustments.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {adjustments.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-1">
              <span className="flex-1 text-sm">
                <span className="text-ink-2">Ajuste del {shortDate(a.spent_at)}: </span>
                <span className="tabular font-medium">
                  {Number(a.amount) > 0 ? "+" : "−"}
                  {formatMoney(Math.abs(Number(a.amount)))}
                </span>
              </span>
              <form action={removeAdjustment}>
                <input type="hidden" name="id" value={-a.id} />
                <button className="grid min-h-11 min-w-11 place-items-center text-ink-2" aria-label={`Borrar ajuste del ${shortDate(a.spent_at)}`}>
                  <Trash2 size={18} aria-hidden />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function CardDetail({
  card,
  status,
  payments,
  adjustments,
  today,
}: {
  card: Card;
  status: CardStatus | null;
  payments: CardPayment[];
  adjustments: Expense[];
  today: string;
}) {
  if (card.kind === "debito") {
    return (
      <p className="panel p-4 text-sm text-ink-2">
        Es de débito: lo que pagas con ella sale directo de tu cuenta y cuenta como gasto el mismo día.
      </p>
    );
  }
  if (!status) {
    return (
      <p className="panel p-4 text-sm text-warn">
        Falta el día de corte o de pago. Agrégalos en Editar tarjeta y te digo cuánto pagar y cuándo.
      </p>
    );
  }
  return (
    <>
      {/* Tarjeta recién agregada: lo primero es decir cuánto debes ya. */}
      {status.debt === 0 && adjustments.length === 0 && <BalancePanel status={status} adjustments={adjustments} />}
      <CardCycle status={status} />
      <PaymentsPanel status={status} payments={payments} today={today} />
      <MsiList status={status} />
      {!(status.debt === 0 && adjustments.length === 0) && <BalancePanel status={status} adjustments={adjustments} />}
    </>
  );
}

/** Vista con todas las tarjetas: deuda total y lo próximo por pagar. */
function Overview({ statuses }: { statuses: CardStatus[] }) {
  const credit = statuses.filter((s) => s.card.kind === "credito");
  if (credit.length === 0) {
    return <p className="px-1 text-center text-sm text-ink-2">Toca una tarjeta para ver su detalle o editarla.</p>;
  }
  const debt = credit.reduce((s, c) => s + c.debt, 0);
  const upcoming = credit
    .filter((s) => s.statement && s.statement.amount > 0 && s.statement.state !== "pagado")
    .sort((a, b) => a.statement!.daysToDue - b.statement!.daysToDue);
  return (
    <section className="panel p-4" aria-labelledby="deuda">
      <h2 id="deuda" className="text-sm text-ink-2">Deuda en tus tarjetas de crédito</h2>
      <p className="tabular text-3xl font-semibold tracking-tight">{formatMoney(debt)}</p>
      {upcoming.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {upcoming.map((s) => (
            <li key={s.card.id} className="flex justify-between gap-3">
              <span className={s.statement!.overdue || s.statement!.daysToDue <= 3 ? "font-medium text-danger" : "text-ink-2"}>
                {s.card.name}, {s.statement!.overdue ? "venció el" : "antes del"} {shortDate(s.statement!.due)}
              </span>
              <span className="tabular">{formatMoney(s.statement!.remaining)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-sm text-ink-2">No tienes pagos pendientes de tus cortes.</p>
      )}
      <p className="mt-3 text-xs text-ink-2">Toca una tarjeta para ver su detalle, registrar pagos o editarla.</p>
    </section>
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

  const statuses: CardStatus[] = [];
  const items: WalletItem[] = cards.map((card) => {
    const status = cardStatus(card, expenses, today, payments);
    if (status) statuses.push(status);
    return {
      id: card.id,
      name: card.name,
      face: (
        <CardFace
          name={card.name}
          bank={card.bank}
          last4={card.last4}
          kind={card.kind}
          color={card.color}
          tag={tagFor(card, status)}
          debt={card.kind === "credito" ? (status?.debt ?? null) : null}
          utilization={status?.utilization ?? null}
        />
      ),
      detail: (
        <CardDetail
          card={card}
          status={status}
          payments={payments.filter((p) => p.card_id === card.id)}
          adjustments={expenses.filter((e) => e.card_id === card.id && e.source === ADJUST_SOURCE)}
          today={today}
        />
      ),
      editor: <CardEditor card={card} save={saveCard} remove={removeCard} />,
    };
  });

  return <Wallet items={items} adder={<CardEditor save={saveCard} />} overview={<Overview statuses={statuses} />} />;
}
