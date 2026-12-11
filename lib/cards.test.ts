import { describe, expect, it } from "vitest";
import { cardStatus, cutClosing, installmentAmounts, installmentDates, lastCut, msiPlan, paymentFor } from "./cards";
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
    expect(s.statement).toEqual({ amount: 1500, msi: 0, cut: "2026-12-05", due: "2026-12-25", daysToDue: 15 });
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
