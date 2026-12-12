import { cutClosing, daysBetween, paymentFor, type CardStatus } from "./cards";
import type { Card } from "./types";

/**
 * "¿Con qué tarjeta pago hoy?": la que te da más días para pagar, siempre que te alcance la línea
 * y no la deje casi llena. Lógica pura, sin IA.
 */

/** Arriba de esto la tarjeta queda "casi llena": daña tu historial y te deja sin margen. */
export const HIGH_UTILIZATION = 0.9;

export type CardOption = {
  card: Card;
  /** Fecha límite para pagar una compra hecha hoy. */
  due: string;
  daysToPay: number;
  /** Línea disponible antes de la compra; null si no registraste el límite. */
  available: number | null;
  /** Uso de la línea después de la compra; null si no hay límite o monto. */
  utilAfter: number | null;
  /** Te alcanza la línea (true si no hay límite o monto). */
  fits: boolean;
};

export function cardOptions(statuses: CardStatus[], amount: number | null, today: string): CardOption[] {
  return statuses
    .filter((s) => s.card.kind === "credito" && s.card.cut_day && s.card.payment_day)
    .map((s) => {
      const due = paymentFor(cutClosing(today, s.card.cut_day!), s.card.payment_day!);
      const limit = s.card.credit_limit ? Number(s.card.credit_limit) : null;
      const available = limit != null ? Math.max(0, Math.round((limit - s.debt) * 100) / 100) : null;
      const fits = available == null || amount == null || amount <= available;
      const utilAfter = limit && amount != null ? (s.debt + amount) / limit : null;
      return { card: s.card, due, daysToPay: daysBetween(today, due), available, utilAfter, fits };
    })
    .sort(
      (a, b) =>
        Number(b.fits) - Number(a.fits) ||
        Number((a.utilAfter ?? 0) >= HIGH_UTILIZATION) - Number((b.utilAfter ?? 0) >= HIGH_UTILIZATION) ||
        b.daysToPay - a.daysToPay,
    );
}

/** Mensualidad de una compra a meses (redondeada hacia arriba al centavo, como la muestra el banco). */
export function monthlyPayment(amount: number, months: number): number {
  return Math.ceil((amount / months) * 100) / 100;
}
