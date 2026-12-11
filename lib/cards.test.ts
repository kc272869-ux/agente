import { describe, expect, it } from "vitest";
import { cardStatus, lastCut, paymentFor } from "./cards";
import type { Card, Expense } from "./types";

const card: Card = {
  id: 1, name: "Nu", bank: "Nu", last4: "1234", kind: "credito",
  cut_day: 5, payment_day: 25, credit_limit: 10000, color: "#000",
};

const exp = (spent_at: string, amount: number): Expense => ({
  id: Math.random(), amount, currency: "MXN", category_id: null, card_id: 1, payment_method: "credito",
  description: "", merchant: null, spent_at, raw_text: null, source: "telegram", created_at: "",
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
    expect(s.statement).toEqual({ amount: 1500, cut: "2026-12-05", due: "2026-12-25", daysToDue: 15 });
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
