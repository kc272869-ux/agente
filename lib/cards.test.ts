import { describe, expect, it } from "vitest";
import {
  adjustmentAsCharge,
  balanceAdjustments,
  cardStatus,
  cutClosing,
  installmentAmounts,
  installmentDates,
  lastCut,
  msiPlan,
  paidToward,
  paymentFor,
  payState,
  statementsDueBetween,
} from "./cards";
import { spendingInRange } from "./spending";
import type { Card, Expense } from "./types";

const card: Card = {
  id: 1, name: "Nu", bank: "Nu", last4: "1234", kind: "credito",
  cut_day: 5, payment_day: 25, credit_limit: 10000, color: "#000",
};

let nextId = 1;
const exp = (spent_at: string, amount: number, msi_months: number | null = null, card_id: number | null = 1): Expense => ({
  id: nextId++, amount, currency: "MXN", category_id: null, card_id, payment_method: "credito",
  description: "", merchant: null, spent_at, raw_text: null, source: "telegram", created_at: "", msi_months,
});

describe("ciclos de tarjeta", () => {
  it("último corte en el mes actual o el anterior", () => {
    expect(lastCut("2026-12-10", 5)).toBe("2026-12-05");
    expect(lastCut("2026-12-03", 5)).toBe("2026-11-05");
    expect(lastCut("2026-12-05", 5)).toBe("2026-12-05");
  });

  it("día 31 en meses cortos usa el último día", () => {
    expect(lastCut("2027-02-28", 31)).toBe("2027-02-28");
    expect(lastCut("2027-02-27", 31)).toBe("2027-01-31");
  });

  it("pago en el mismo mes o el siguiente", () => {
    expect(paymentFor("2026-12-05", 25)).toBe("2026-12-25");
    expect(paymentFor("2026-12-20", 8)).toBe("2027-01-08");
  });

  it("estado de cuenta, ciclo actual y uso de línea", () => {
    const s = cardStatus(
      card,
      [exp("2026-11-20", 1000), exp("2026-12-05", 500), exp("2026-12-06", 300), exp("2026-11-01", 999)],
      "2026-12-10",
    )!;
    expect(s.statement).toEqual({
      amount: 1500, msi: 0, adjust: 0, cut: "2026-12-05", due: "2026-12-25", daysToDue: 15,
      paid: 0, remaining: 1500, state: "pendiente", overdue: false,
    });
    expect(s.cycleSpent).toBe(300);
    expect(s.nextCut).toBe("2027-01-05");
    expect(s.utilization).toBeCloseTo(0.18);
  });

  it("si ya pasó la fecha de pago, el siguiente pago es del ciclo actual", () => {
    const s = cardStatus(card, [], "2026-12-28")!;
    expect(s.statement).toBeNull();
    expect(s.nextDue).toBe("2027-01-25");
  });
});

describe("meses sin intereses", () => {
  it("el corte que cierra el ciclo de una compra", () => {
    expect(cutClosing("2026-12-10", 5)).toBe("2027-01-05");
    expect(cutClosing("2026-12-05", 5)).toBe("2026-12-05"); // comprar el día de corte entra en ese corte
    expect(cutClosing("2026-12-03", 5)).toBe("2026-12-05");
    expect(cutClosing("2027-02-10", 31)).toBe("2027-02-28");
  });

  it("mensualidades iguales; los centavos sobrantes van en la última", () => {
    expect(installmentAmounts(12000, 12)).toEqual(Array(12).fill(1000));
    expect(installmentAmounts(1000, 3)).toEqual([333.33, 333.33, 333.34]);
    expect(installmentAmounts(999.99, 6).reduce((a, b) => a + b, 0)).toBeCloseTo(999.99, 2);
  });

  it("las mensualidades empiezan en el corte siguiente a la compra", () => {
    const d = installmentDates("2026-12-10", 12, 5);
    expect(d).toHaveLength(12);
    expect(d[0]).toBe("2027-01-05");
    expect(d[11]).toBe("2027-12-05");
  });

  it("corte día 31 respeta meses cortos en todo el plan", () => {
    expect(installmentDates("2027-01-15", 3, 31)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("sin día de corte: mismo día cada mes desde la compra", () => {
    expect(installmentDates("2027-01-31", 3, null)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("el pago incluye la mensualidad y el uso de línea aparta lo que falta", () => {
    const big = { ...card, credit_limit: 20000 };
    const s = cardStatus(big, [exp("2026-12-10", 12000, 12), exp("2026-12-20", 400)], "2027-01-10")!;
    expect(s.statement).toMatchObject({ amount: 1400, msi: 1000, cut: "2027-01-05", due: "2027-01-25" });
    expect(s.msiNextCut).toBe(1000);
    expect(s.msiActive).toHaveLength(1);
    expect(s.msiActive[0]).toMatchObject({ monthly: 1000, remaining: 11, remainingAmount: 11000, endDate: "2027-12-05" });
    // 1,400 del estado + 11,000 por cargar
    expect(s.utilization).toBeCloseTo(12400 / 20000);
  });

  it("antes del primer corte la compra aún no se cobra pero ya aparta la línea", () => {
    const s = cardStatus(card, [exp("2026-12-10", 6000, 6)], "2026-12-12")!;
    expect(s.cycleSpent).toBe(0);
    expect(s.statement?.msi).toBe(0);
    expect(s.msiNextCut).toBe(1000);
    expect(s.utilization).toBeCloseTo(0.6);
  });

  it("un plan terminado ya no aparece como activo", () => {
    const p = msiPlan(exp("2026-01-10", 3000, 3), 5, "2026-12-10")!;
    expect(p.remaining).toBe(0);
    const s = cardStatus(card, [exp("2026-01-10", 3000, 3)], "2026-12-10")!;
    expect(s.msiActive).toEqual([]);
  });
});

describe("pagos a la tarjeta", () => {
  // Corte día 5, pago día 25. Estado del 5 dic: 1,000 + 500 = 1,500. Ciclo actual: 300.
  const gastos = () => [exp("2026-11-20", 1000), exp("2026-12-05", 500), exp("2026-12-06", 300)];
  const pay = (paid_on: string, amount: number, card_id = 1) => ({ card_id, amount, paid_on });

  it("pago completo: el estado queda pagado y la deuda baja", () => {
    const s = cardStatus(card, gastos(), "2026-12-10", [pay("2026-12-08", 1500)])!;
    expect(s.statement).toMatchObject({ state: "pagado", paid: 1500, remaining: 0, overdue: false });
    expect(s.debt).toBe(300);
    expect(s.utilization).toBeCloseTo(0.03);
  });

  it("pago parcial: dice cuánto falta", () => {
    const s = cardStatus(card, gastos(), "2026-12-10", [pay("2026-12-07", 1000)])!;
    expect(s.statement).toMatchObject({ state: "parcial", paid: 1000, remaining: 500 });
    expect(s.debt).toBe(800);
  });

  it("un peso de diferencia por redondeo cuenta como pagado", () => {
    const s = cardStatus(card, gastos(), "2026-12-10", [pay("2026-12-07", 1499.5)])!;
    expect(s.statement?.state).toBe("pagado");
  });

  it("solo cuentan los pagos después del corte, de esa tarjeta y hasta hoy", () => {
    const s = cardStatus(card, gastos(), "2026-12-10", [
      pay("2026-12-05", 1500), // el día del corte abona al estado anterior
      pay("2026-12-08", 700, 2), // otra tarjeta
      pay("2026-12-15", 1500), // futuro
    ])!;
    expect(s.statement).toMatchObject({ state: "pendiente", paid: 0 });
  });

  it("si pasa la fecha límite sin pago registrado, sigue visible como vencido", () => {
    const s = cardStatus(card, gastos(), "2026-12-28")!;
    expect(s.statement).toMatchObject({ overdue: true, remaining: 1500, daysToDue: -3, state: "pendiente" });
    expect(s.nextDue).toBe("2027-01-25");
    expect(s.debt).toBe(1800);
  });

  it("si pasa la fecha límite ya pagado, desaparece", () => {
    const s = cardStatus(card, gastos(), "2026-12-28", [pay("2026-12-20", 1500)])!;
    expect(s.statement).toBeNull();
    expect(s.debt).toBe(300);
  });

  it("lo pagado de más baja lo del ciclo actual, sin deuda negativa", () => {
    expect(cardStatus(card, gastos(), "2026-12-10", [pay("2026-12-08", 1700)])!.debt).toBe(100);
    expect(cardStatus(card, gastos(), "2026-12-10", [pay("2026-12-08", 5000)])!.debt).toBe(0);
  });

  it("la deuda incluye lo que falta por cargar de las compras a MSI", () => {
    const s = cardStatus(card, [exp("2026-11-10", 6000, 6)], "2026-12-10", [pay("2026-12-09", 1000)])!;
    // Estado del 5 dic: 1 mensualidad de 1,000 (pagada). Faltan 5 por cargar.
    expect(s.statement).toMatchObject({ amount: 1000, msi: 1000, state: "pagado" });
    expect(s.debt).toBe(5000);
  });

  it("estados que vencen en un rango, con lo pagado a cada uno", () => {
    const items = statementsDueBetween(card, gastos(), "2026-12-01", "2027-01-01", [pay("2026-12-07", 600)]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ due: "2026-12-25", amount: 1500, paid: 600, state: "parcial" });
  });

  it("paidToward toma del día después del corte al siguiente corte", () => {
    const ps = [pay("2026-12-05", 1), pay("2026-12-06", 10), pay("2027-01-05", 100), pay("2027-01-06", 1000)];
    expect(paidToward(card, ps, "2026-12-05")).toBe(110);
    expect(paidToward(card, ps, "2026-12-05", "2026-12-31")).toBe(10);
  });

  it("payState", () => {
    expect(payState(0, 0)).toBe("pagado");
    expect(payState(100, 0)).toBe("pendiente");
    expect(payState(100, 50)).toBe("parcial");
    expect(payState(100, 120)).toBe("pagado");
  });
});

describe("ajustar la deuda a lo que dice el banco", () => {
  const adj = (dated_on: string, amount: number, id = 1) =>
    adjustmentAsCharge({ id, card_id: 1, amount, dated_on, created_at: "" });
  const pay = (paid_on: string, amount: number) => ({ card_id: 1, amount, paid_on });
  const today = "2026-12-10"; // último corte 5 dic, vence 25 dic

  it("sin gastos registrados: reparte entre el estado de cuenta y el ciclo", () => {
    const s0 = cardStatus(card, [], today)!;
    const rows = balanceAdjustments(s0, today, 8000, 3000);
    expect(rows).toEqual([
      { dated_on: "2026-12-05", amount: 3000 },
      { dated_on: "2026-12-10", amount: 5000 },
    ]);
    const s1 = cardStatus(card, rows.map((r, i) => adj(r.dated_on, r.amount, i + 1)), today)!;
    expect(s1.debt).toBe(8000);
    expect(s1.statement).toMatchObject({ amount: 3000, remaining: 3000, adjust: 3000, state: "pendiente" });
    expect(s1.cycleAdjust).toBe(5000);
  });

  it("con gastos registrados solo agrega la diferencia, y puede restar", () => {
    const exps = [exp("2026-11-20", 1000), exp("2026-12-07", 300)];
    const s0 = cardStatus(card, exps, today)!; // estado 1,000; ciclo 300
    expect(balanceAdjustments(s0, today, 2000, 1200)).toEqual([
      { dated_on: "2026-12-05", amount: 200 },
      { dated_on: "2026-12-10", amount: 500 },
    ]);
    // Registraste de más: la app dice 1,300 y el banco 1,000, todo del estado.
    const rows = balanceAdjustments(s0, today, 1000, 1000);
    const s1 = cardStatus(card, [...exps, ...rows.map((r, i) => adj(r.dated_on, r.amount, i + 1))], today)!;
    expect(s1.debt).toBe(1000);
    expect(s1.statement?.remaining).toBe(1000);
  });

  it("sin decir el estado de cuenta, lo deja como está", () => {
    const s0 = cardStatus(card, [exp("2026-11-20", 1000)], today)!;
    expect(balanceAdjustments(s0, today, 4000, null)).toEqual([{ dated_on: "2026-12-10", amount: 3000 }]);
  });

  it("respeta los pagos ya registrados", () => {
    const exps = [exp("2026-11-20", 1000)];
    const payments = [pay("2026-12-08", 400)];
    const s0 = cardStatus(card, exps, today, payments)!; // faltan 600
    const rows = balanceAdjustments(s0, today, 900, 900);
    const s1 = cardStatus(card, [...exps, ...rows.map((r, i) => adj(r.dated_on, r.amount, i + 1))], today, payments)!;
    expect(s1.statement).toMatchObject({ remaining: 900, state: "parcial" });
    expect(s1.debt).toBe(900);
  });

  it("si ya venció y estaba pagado, todo va al ciclo actual", () => {
    const s0 = cardStatus(card, [exp("2026-11-20", 1000)], "2026-12-28", [pay("2026-12-20", 1000)])!;
    expect(s0.statement).toBeNull();
    expect(balanceAdjustments(s0, "2026-12-28", 2500, 2500)).toEqual([{ dated_on: "2026-12-28", amount: 2500 }]);
  });

  it("sin estado pendiente: separa lo que se paga este mes de lo que se paga después", () => {
    // 28 dic: el corte del 5 dic ya venció pagado; próximo corte 5 ene, se paga el 25 ene.
    const day = "2026-12-28";
    const s0 = cardStatus(card, [exp("2026-12-20", 500)], day)!;
    expect(s0.statement).toBeNull();
    const rows = balanceAdjustments(s0, day, 5000, null, 2000);
    expect(rows).toEqual([
      { dated_on: day, amount: 1500 },
      { dated_on: "2027-01-06", amount: 3000 },
    ]);
    const all = [exp("2026-12-20", 500), ...rows.map((r, i) => adj(r.dated_on, r.amount, i + 1))];
    const s1 = cardStatus(card, all, day)!;
    expect(s1.debt).toBe(5000);
    expect(s1.cycleOwed).toBe(2000);
    expect(s1.laterAdjust).toBe(3000);
    // Volver a guardar con lo mismo no cambia nada.
    expect(balanceAdjustments(s1, day, 5000, null, 2000)).toEqual([]);
    // Después del corte, lo de después entra al estado de cuenta siguiente.
    expect(cardStatus(card, all, "2027-01-10")!.cycleSpent).toBe(3000);
  });

  it("deuda en cero borra lo pendiente", () => {
    const exps = [exp("2026-11-20", 1000), exp("2026-12-07", 300)];
    const rows = balanceAdjustments(cardStatus(card, exps, today)!, today, 0, null);
    const s1 = cardStatus(card, [...exps, ...rows.map((r, i) => adj(r.dated_on, r.amount, i + 1))], today)!;
    expect(s1.debt).toBe(0);
    expect(s1.statement?.state).toBe("pagado");
  });
});

describe("resumen mensual con MSI", () => {
  const tv = exp("2026-12-10", 12000, 12);
  const tacos = exp("2026-12-11", 150, null, null);

  it("el mes de la compra no cuenta el total, solo gastos normales", () => {
    const dic = spendingInRange([tv, tacos], [card], "2026-12-01", "2027-01-01");
    expect(dic.map((e) => Number(e.amount))).toEqual([150]);
  });

  it("cada mes cuenta una mensualidad en la fecha del corte", () => {
    const ene = spendingInRange([tv, tacos], [card], "2027-01-01", "2027-02-01");
    expect(ene).toHaveLength(1);
    expect(ene[0]).toMatchObject({ amount: 1000, spent_at: "2027-01-05", installment: { n: 1, of: 12, total: 12000 } });
  });

  it("en todo el plazo suma exactamente el total, sin duplicar", () => {
    const all = spendingInRange([tv], [card], "2026-01-01", "2029-01-01");
    expect(all).toHaveLength(12);
    expect(all.reduce((s, e) => s + Number(e.amount), 0)).toBe(12000);
  });

  it("sin tarjeta con corte usa el día de la compra cada mes", () => {
    const sinTarjeta = exp("2026-12-10", 3000, 3, null);
    const dic = spendingInRange([sinTarjeta], [card], "2026-12-01", "2027-01-01");
    expect(dic).toHaveLength(1);
    expect(dic[0]).toMatchObject({ amount: 1000, spent_at: "2026-12-10" });
  });
});
