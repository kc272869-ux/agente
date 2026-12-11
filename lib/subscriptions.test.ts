import { describe, expect, it } from "vitest";
import {
  dayDistance,
  detectSubscriptions,
  nextChargeOn,
  similarAmount,
  subscriptionKey,
  subscriptionOverview,
  upcomingCharge,
} from "./subscriptions";
import type { Subscription } from "./types";

const e = (spent_at: string, amount: number, merchant: string | null, description = merchant ?? "", msi_months: number | null = null) => ({
  spent_at, amount, merchant, description, category_id: 8, card_id: 1, msi_months,
});
const today = "2026-12-11";

describe("clave de la suscripción", () => {
  it("agrupa sin acentos, números ni relleno", () => {
    expect(subscriptionKey({ merchant: "Netflix", description: "" })).toBe("netflix");
    expect(subscriptionKey({ merchant: null, description: "Pago de Spotify" })).toBe("spotify");
    expect(subscriptionKey({ merchant: null, description: "Suscripción gym 24/7" })).toBe("gym");
    expect(subscriptionKey({ merchant: null, description: "Gasto" })).toBeNull();
  });
});

describe("montos y días parecidos", () => {
  it("±10% del mayor", () => {
    expect(similarAmount(299, 329)).toBe(true);
    expect(similarAmount(100, 111.2)).toBe(false);
  });
  it("los días dan la vuelta al mes", () => {
    expect(dayDistance(30, 1)).toBe(2);
    expect(dayDistance(10, 16)).toBe(6);
  });
});

describe("próximo cobro", () => {
  it("mismo día del mes; en meses cortos, el último día", () => {
    expect(nextChargeOn(15, "2026-12-11")).toBe("2026-12-15");
    expect(nextChargeOn(10, "2026-12-11")).toBe("2027-01-10");
    expect(nextChargeOn(31, "2027-02-01")).toBe("2027-02-28");
    expect(nextChargeOn(31, "2026-12-31")).toBe("2026-12-31");
  });
  it("si ya se cobró este mes, el próximo es el siguiente", () => {
    expect(upcomingCharge(15, "2026-12-11", "2026-11-15")).toBe("2026-12-15");
    expect(upcomingCharge(15, "2026-12-13", "2026-12-12")).toBe("2027-01-15"); // cobró 3 días antes
  });
});

describe("detección", () => {
  it("mismo cargo 2 meses seguidos con día y monto parecidos", () => {
    const [s, ...rest] = detectSubscriptions([e("2026-11-05", 299, "Netflix"), e("2026-12-05", 299, "Netflix")], today);
    expect(rest).toEqual([]);
    expect(s).toMatchObject({ key: "netflix", name: "Netflix", amount: 299, day: 5, months: 2, nextDate: "2027-01-05" });
  });

  it("cuenta la racha y acepta un aumento menor a 10%", () => {
    const [s] = detectSubscriptions(
      [e("2026-09-14", 115, "Spotify"), e("2026-10-15", 115, "Spotify"), e("2026-11-14", 115, "Spotify"), e("2026-12-10", 125, "Spotify")],
      today,
    );
    expect(s).toMatchObject({ months: 4, amount: 125, day: 10 });
    expect(s.charges.map((c) => c.date)).toEqual(["2026-12-10", "2026-11-14", "2026-10-15", "2026-09-14"]);
  });

  it("del 30 de un mes al 1 del siguiente sigue siendo mensual", () => {
    expect(detectSubscriptions([e("2026-10-31", 500, "Gym"), e("2026-12-01", 500, "Gym")], today)).toEqual([]); // se saltó noviembre
    expect(detectSubscriptions([e("2026-10-30", 500, "Gym"), e("2026-11-30", 500, "Gym")], today)).toHaveLength(1);
  });

  it("no: un solo mes, meses no seguidos, montos o días distintos", () => {
    expect(detectSubscriptions([e("2026-12-05", 299, "Netflix")], today)).toEqual([]);
    expect(detectSubscriptions([e("2026-10-05", 299, "Netflix"), e("2026-12-05", 299, "Netflix")], today)).toEqual([]);
    expect(detectSubscriptions([e("2026-11-05", 299, "Netflix"), e("2026-12-05", 399, "Netflix")], today)).toEqual([]);
    expect(detectSubscriptions([e("2026-11-05", 299, "Netflix"), e("2026-12-20", 299, "Netflix")], today)).toEqual([]);
  });

  it("no: algo que compras varias veces al mes", () => {
    const uber = [e("2026-11-03", 89, "Uber"), e("2026-11-20", 95, "Uber"), e("2026-12-03", 90, "Uber")];
    expect(detectSubscriptions(uber, today)).toEqual([]);
  });

  it("no: ya no se cobra (último cargo hace más de 45 días)", () => {
    expect(detectSubscriptions([e("2026-08-05", 299, "Netflix"), e("2026-09-05", 299, "Netflix")], today)).toEqual([]);
  });

  it("no: mensualidades de MSI", () => {
    expect(detectSubscriptions([e("2026-11-05", 1000, "Liverpool", "", 12), e("2026-12-05", 1000, "Liverpool", "", 12)], today)).toEqual([]);
  });
});

describe("confirmadas, descartadas y costo", () => {
  const sub = (id: number, key: string, status: Subscription["status"], amount: number, day: number): Subscription => ({
    id, key, name: key, amount, day, status, category_id: null, card_id: null, created_at: "", updated_at: "",
  });
  const detected = detectSubscriptions(
    [
      e("2026-11-05", 299, "Netflix"), e("2026-12-05", 329, "Netflix"),
      e("2026-11-08", 115, "Spotify"), e("2026-12-08", 115, "Spotify"),
      e("2026-11-01", 50, "Agua"), e("2026-12-01", 50, "Agua"),
    ],
    today,
  );

  it("suma al mes y al año solo las confirmadas, con el monto del último cargo", () => {
    const o = subscriptionOverview(
      [sub(1, "netflix", "confirmada", 299, 5), sub(2, "agua", "descartada", 50, 1), sub(3, "icloud", "confirmada", 49, 20)],
      detected,
      today,
    );
    expect(o.confirmed.map((c) => [c.sub.key, c.amount, c.nextDate])).toEqual([
      ["icloud", 49, "2026-12-20"], // ya no se detecta: usa lo guardado
      ["netflix", 329, "2027-01-05"],
    ]);
    expect(o.monthly).toBe(378);
    expect(o.annual).toBe(4536);
    expect(o.candidates.map((c) => c.key)).toEqual(["spotify"]);
    expect(o.discarded.map((s) => s.key)).toEqual(["agua"]);
  });
});
