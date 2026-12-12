import { describe, expect, it } from "vitest";
import { detectCardPayment } from "./cardPayments";
import type { Card } from "./types";

const base = { cut_day: 5, payment_day: 25, credit_limit: null, color: "#000" };
const nu: Card = { ...base, id: 1, name: "Nu", bank: "Nu", last4: "1234", kind: "credito" };
const azul: Card = { ...base, id: 2, name: "BBVA Azul", bank: "BBVA", last4: null, kind: "credito" };
const debito: Card = { ...base, id: 3, name: "Banorte", bank: "Banorte", last4: null, kind: "debito" };
const today = "2026-12-11";

describe("pagos a tarjeta en mensajes", () => {
  it("pagué la nu 3,400", () => {
    expect(detectCardPayment("pagué la nu 3,400", [nu, azul], today)).toEqual({ cardId: 1, amount: 3400, date: today });
  });

  it("pague 850 a la de crédito de didi", () => {
    const didi: Card = { ...base, id: 4, name: "DIDI CARD", bank: "DIDII", last4: "4265", kind: "credito" };
    expect(detectCardPayment("pague 850 a la de crédito de didi", [nu, didi], today)).toEqual({ cardId: 4, amount: 850, date: today });
    expect(detectCardPayment("pagué la de crédito de didi 850", [nu, didi], today)).toEqual({ cardId: 4, amount: 850, date: today });
  });

  it("monto antes de la tarjeta y variantes", () => {
    expect(detectCardPayment("pagué 3,400 a la Nu", [nu, azul], today)?.amount).toBe(3400);
    expect(detectCardPayment("abono a bbva 2 mil", [nu, azul], today)).toMatchObject({ cardId: 2, amount: 2000 });
    expect(detectCardPayment("pagué el total de mi tarjeta azul 5000", [nu, azul], today)).toMatchObject({ cardId: 2, amount: 5000 });
    expect(detectCardPayment("ayer pagué la nu 1500", [nu], today)?.date).toBe("2026-12-10");
  });

  it("los últimos 4 dígitos no se leen como monto", () => {
    expect(detectCardPayment("pagué la 1234 900", [nu], today)).toMatchObject({ cardId: 1, amount: 900 });
  });

  it("sin monto: se usará lo que falta del estado", () => {
    expect(detectCardPayment("ya pagué la nu", [nu], today)).toMatchObject({ cardId: 1, amount: null });
  });

  it("'la tarjeta' con una sola de crédito es esa; con varias, pregunta", () => {
    expect(detectCardPayment("pagué la tarjeta 3000", [nu, debito], today)).toMatchObject({ cardId: 1 });
    expect(detectCardPayment("pagué la tarjeta 3000", [nu, azul], today)).toMatchObject({ cardId: null, amount: 3000 });
    expect(detectCardPayment("pagué la tarjeta 3000 de la nu", [nu, azul], today)).toMatchObject({ cardId: 1 });
  });

  it("comprar CON la tarjeta es un gasto, no un pago", () => {
    expect(detectCardPayment("pagué 300 de uber con la nu", [nu, azul], today)).toBeNull();
    expect(detectCardPayment("pagué la luz 500 con la nu", [nu, azul], today)).toBeNull();
    expect(detectCardPayment("gasté 150 en tacos con la nu", [nu], today)).toBeNull();
    expect(detectCardPayment("pago de la renta 5000", [nu], today)).toBeNull();
  });

  it("a una tarjeta de débito no se le paga", () => {
    expect(detectCardPayment("pagué la banorte 500", [debito], today)).toBeNull();
  });
});
