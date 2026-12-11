import { describe, expect, it } from "vitest";
import { statementsDueBetween } from "./cards";
import { detectIncome, incomePeriod, leftToSpend, nextOccurrence, prevOccurrence } from "./income";
import type { Card, Expense, Income, Recurrence } from "./types";

let id = 1;
const inc = (received_on: string, amount: number, recurrence: Recurrence = "unica", name = "Ingreso"): Income => ({
  id: id++, amount, name, received_on, recurrence, raw_text: null, source: "web", created_at: "",
});

describe("fechas de ingresos recurrentes", () => {
  it("quincena: día 15 y último del mes", () => {
    expect(nextOccurrence("quincenal", "2026-11-30", "2026-12-11")).toBe("2026-12-15");
    expect(nextOccurrence("quincenal", "2026-11-30", "2026-12-15")).toBe("2026-12-31");
    expect(prevOccurrence("quincenal", "2026-11-30", "2026-12-11")).toBe("2026-11-30");
    expect(nextOccurrence("quincenal", "2027-01-31", "2027-02-15")).toBe("2027-02-28");
    expect(nextOccurrence("quincenal", "2026-12-15", "2026-12-31")).toBe("2027-01-15");
  });

  it("mensual: mismo día; si el mes es corto, el último", () => {
    expect(nextOccurrence("mensual", "2026-10-31", "2026-11-10")).toBe("2026-11-30");
    expect(nextOccurrence("mensual", "2026-10-31", "2026-11-30")).toBe("2026-12-31");
    expect(prevOccurrence("mensual", "2026-10-05", "2026-12-04")).toBe("2026-11-05");
  });

  it("semanal: cada 7 días desde el primer pago", () => {
    expect(nextOccurrence("semanal", "2026-12-04", "2026-12-10")).toBe("2026-12-11");
    expect(nextOccurrence("semanal", "2026-12-04", "2026-12-11")).toBe("2026-12-18");
    expect(prevOccurrence("semanal", "2026-12-04", "2026-12-11")).toBe("2026-12-11");
    expect(prevOccurrence("semanal", "2026-11-06", "2026-12-10")).toBe("2026-12-04");
  });
});

describe("periodo de 'cuánto me queda'", () => {
  const today = "2026-12-11";

  it("sin ingresos recurrentes: el mes", () => {
    expect(incomePeriod([], today)).toEqual({ start: "2026-12-01", next: "2027-01-01", nextName: null, basis: "mes" });
    expect(incomePeriod([inc("2026-12-03", 500), inc("2026-12-08", 700)], today).basis).toBe("mes");
  });

  it("con quincena: del último pago al siguiente", () => {
    expect(incomePeriod([inc("2026-11-30", 9500, "quincenal", "Quincena")], today)).toEqual({
      start: "2026-11-30", next: "2026-12-15", nextName: "Quincena", basis: "recurrente",
    });
  });

  it("con varios recurrentes: el próximo que llegue", () => {
    const p = incomePeriod([inc("2026-11-30", 9500, "quincenal", "Quincena"), inc("2026-12-04", 1500, "semanal", "Uber")], today);
    // Uber vuelve el 18; la quincena llega antes, el 15.
    expect(p).toMatchObject({ start: "2026-11-30", next: "2026-12-15", nextName: "Quincena" });
    const q = incomePeriod([inc("2026-11-30", 9500, "quincenal", "Quincena"), inc("2026-12-05", 1500, "semanal", "Uber")], today);
    expect(q).toMatchObject({ next: "2026-12-12", nextName: "Uber" });
  });
});

describe("cuánto me queda", () => {
  const base = { payment_method: "efectivo", card_id: null as number | null };
  const nu: Card = { id: 1, name: "Nu", bank: null, last4: null, kind: "credito", cut_day: 5, payment_day: 25, credit_limit: null, color: "#000" };

  it("ingresos − gastos − pagos de tarjeta que vencen antes del próximo ingreso", () => {
    const r = leftToSpend({
      incomes: [inc("2026-11-30", 9500, "quincenal", "Quincena"), inc("2026-12-05", 500), inc("2026-11-14", 9500, "quincenal", "Quincena")],
      spending: [
        { ...base, amount: 1000, spent_at: "2026-12-02" },
        { ...base, amount: 2000, spent_at: "2026-12-03", payment_method: "credito", card_id: 1 }, // cuenta en su pago
        { ...base, amount: 777, spent_at: "2026-11-20" }, // antes del periodo
      ],
      creditCardIds: [1],
      statements: [
        // Ya pagado: igual se resta, porque ese dinero salió en este periodo.
        { card: nu, cut: "2026-11-20", due: "2026-12-12", amount: 3400, paid: 3400, state: "pagado" },
        { card: nu, cut: "2026-12-05", due: "2026-12-25", amount: 999, paid: 0, state: "pendiente" }, // vence después del próximo ingreso
      ],
      today: "2026-12-11",
    });
    expect(r).toMatchObject({ income: 10000, spent: 1000, cardPayments: 3400, left: 5600, days: 4, perDay: 1400, creditInPeriod: 2000 });
  });

  it("sin dinero suficiente: negativo y 0 al día", () => {
    const r = leftToSpend({
      incomes: [inc("2026-12-02", 1000)],
      spending: [{ ...base, amount: 1500, spent_at: "2026-12-05" }],
      creditCardIds: [],
      statements: [],
      today: "2026-12-11",
    });
    expect(r).toMatchObject({ left: -500, perDay: 0, days: 21 });
  });

  it("último día del periodo: al menos 1 día", () => {
    const r = leftToSpend({ incomes: [inc("2026-12-01", 3000)], spending: [], creditCardIds: [], statements: [], today: "2026-12-31" });
    expect(r).toMatchObject({ days: 1, perDay: 3000 });
  });
});

describe("estados de cuenta que vencen en un rango", () => {
  const nu: Card = { id: 1, name: "Nu", bank: null, last4: null, kind: "credito", cut_day: 5, payment_day: 25, credit_limit: null, color: "#000" };
  const e = (spent_at: string, amount: number, msi_months: number | null = null): Expense => ({
    id: id++, amount, currency: "MXN", category_id: null, card_id: 1, payment_method: "credito", description: "",
    merchant: null, spent_at, raw_text: null, source: "web", created_at: "", msi_months,
  });

  it("solo los que vencen dentro, con su monto y mensualidades MSI", () => {
    const exps = [e("2026-11-20", 1000), e("2026-10-20", 400), e("2026-11-10", 6000, 6)];
    expect(statementsDueBetween(nu, exps, "2026-12-01", "2026-12-16")).toEqual([]);
    const dic = statementsDueBetween(nu, exps, "2026-12-01", "2027-01-01");
    expect(dic).toHaveLength(1);
    expect(dic[0]).toMatchObject({ cut: "2026-12-05", due: "2026-12-25", amount: 2000 }); // 1000 + mensualidad 1000
    expect(statementsDueBetween(nu, exps, "2026-11-01", "2026-12-01")[0]).toMatchObject({ due: "2026-11-25", amount: 400 });
  });

  it("débito o sin fechas: nada", () => {
    expect(statementsDueBetween({ ...nu, kind: "debito" }, [e("2026-11-20", 1000)], "2026-12-01", "2027-01-01")).toEqual([]);
  });
});

describe("reconocer ingresos", () => {
  const today = "2026-12-11";

  it("frases comunes", () => {
    expect(detectIncome("me pagaron 9,500", today)).toEqual({ amount: 9500, name: "Ingreso", recurrence: "unica", date: today });
    expect(detectIncome("ingreso 9,500 quincena", today)).toMatchObject({ amount: 9500, name: "Quincena", recurrence: "quincenal" });
    expect(detectIncome("me depositaron 2,000 de la chamba", today)).toMatchObject({ amount: 2000, name: "Chamba" });
    expect(detectIncome("vendí unos tenis en 800", today)).toMatchObject({ amount: 800, name: "Venta" });
    expect(detectIncome("cobré 1.5k", today)).toMatchObject({ amount: 1500 });
  });

  it("'esta semana' no lo vuelve semanal; 'la semana' sí", () => {
    expect(detectIncome("me pagaron 500 esta semana", today)).toMatchObject({ recurrence: "unica" });
    expect(detectIncome("ayer me pagaron la semana 3,000", today)).toMatchObject({ recurrence: "semanal", date: "2026-12-10", amount: 3000 });
  });

  it("gastos que parecen ingresos no cuentan", () => {
    expect(detectIncome("pagué la quincena de la muchacha 1500", today)).toBeNull();
    expect(detectIncome("uber 89", today)).toBeNull();
    expect(detectIncome("me pagaron", today)).toBeNull(); // sin monto
  });
});
