import { PAYMENT_LABELS, PAYMENT_METHODS, type Card } from "@/lib/types";

/** <option>s para elegir forma de pago: tus tarjetas primero, luego los métodos. */
export function PaymentOptions({ cards }: { cards: Card[] }) {
  return (
    <>
      {cards.length > 0 && (
        <optgroup label="Tarjetas">
          {cards.map((c) => (
            <option key={c.id} value={`c:${c.id}`}>
              {c.name}
              {c.last4 ? ` ${c.last4}` : ""}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Otros">
        {PAYMENT_METHODS.map((m) => (
          <option key={m} value={`m:${m}`}>
            {PAYMENT_LABELS[m]}
          </option>
        ))}
      </optgroup>
    </>
  );
}
