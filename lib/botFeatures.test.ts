import { describe, expect, it } from "vitest";
import { expenseAlerts } from "./alerts";
import { cleanAmount } from "./atajo";
import { cardOptions, monthlyPayment } from "./cardAdvice";
import { cardStatus } from "./cards";
import { detectLoan, loanBalances, personName, signedAmount } from "./loans";
import { looksLikeQuestion } from "./parser";
import { correctionPatch, correctionWithRules, EMPTY_FOR_TESTS, isCorrection, refFromReply } from "./parser/correction";
import { answerSpending, cleanRange, previousRange } from "./questions";
import type { Card, Category, Expense } from "./types";

const base = { bank: null, last4: null, color: "#000" };
const nu: Card = { ...base, id: 1, name: "Nu", kind: "credito", cut_day: 18, payment_day: 28, credit_limit: 10000 };
const bbva: Card = { ...base, id: 2, name: "BBVA azul", kind: "credito", cut_day: 21, payment_day: 10, credit_limit: 20000 };
const didi: Card = { ...base, id: 4, name: "DIDI CARD", kind: "credito", cut_day: 7, payment_day: 22, credit_limit: 3000 };
const deb: Card = { ...base, id: 3, name: "BBVA", kind: "debito", cut_day: null, payment_day: null, credit_limit: null };
const cards = [nu, bbva, didi, deb];
const cats: Category[] = [
  { id: 1, name: "Comida", emoji: "", icon: "", monthly_budget: null, is_default: true },
  { id: 2, name: "Transporte", emoji: "", icon: "", monthly_budget: null, is_default: true },
];
const today = "2026-12-11";

let nextId = 100;
function exp(p: Partial<Expense> & { amount: number }): Expense {
  return {
    id: nextId++,
    currency: "MXN",
    category_id: 1,
    card_id: null,
    payment_method: "efectivo",
    description: "Tacos",
    merchant: null,
    spent_at: today,
    raw_text: null,
    source: "telegram",
    created_at: `${today}T12:00:00Z`,
    msi_months: null,
    ...p,
  };
}

describe("¿con qué tarjeta pago hoy?", () => {
  // Deuda: Nu 1,860, BBVA 9,298, DIDI 2,880.
  const charges = [
    exp({ amount: 1860, card_id: 1, payment_method: "credito" }),
    exp({ amount: 9298, card_id: 2, payment_method: "credito" }),
    exp({ amount: 2880, card_id: 4, payment_method: "credito" }),
  ];
  const statuses = [nu, bbva, didi].map((c) => cardStatus(c, charges, today)!);

  it("sin monto, la que te da más días para pagar", () => {
    const [best] = cardOptions(statuses, null, today);
    // DIDI cortó el 7: lo de hoy cierra el 7 ene y se paga el 22 ene.
    expect(best.card.name).toBe("DIDI CARD");
    expect(best.due).toBe("2027-01-22");
    expect(best.daysToPay).toBe(42);
  });

  it("con monto, descarta la que no alcanza y la que queda casi llena", () => {
    const opts = cardOptions(statuses, 8000, today);
    expect(opts[0].card.name).toBe("BBVA azul");
    expect(Math.round(opts[0].utilAfter! * 100)).toBe(86);
    expect(opts.find((o) => o.card.name === "DIDI CARD")!.fits).toBe(false);
    expect(opts.find((o) => o.card.name === "Nu")!.fits).toBe(true);
  });

  it("mensualidad", () => {
    expect(monthlyPayment(8000, 12)).toBe(666.67);
  });
});

describe("alertas al registrar", () => {
  it("gasto repetido el mismo día", () => {
    const a = exp({ amount: 89, merchant: "Uber", description: "Uber" });
    const b = exp({ amount: 89, merchant: "Uber", description: "Uber" });
    expect(expenseAlerts(b, [a, b], [])).toEqual([{ kind: "duplicado" }]);
  });

  it("mucho más de lo normal en la categoría", () => {
    const history = [120, 90, 150, 110, 130].map((amount, i) => exp({ amount, spent_at: `2026-11-0${i + 1}` }));
    const big = exp({ amount: 900, description: "Cena" });
    expect(expenseAlerts(big, [...history, big], [])).toEqual([{ kind: "inusual", typical: 120 }]);
    // Con poco historial no se sabe qué es normal.
    expect(expenseAlerts(big, history.slice(0, 3), [])).toEqual([]);
  });

  it("suscripción que cambió de precio", () => {
    const s = exp({ amount: 129, merchant: "Spotify", description: "Spotify" });
    const subs = [{ key: "spotify", name: "Spotify", amount: 115, status: "confirmada" as const }];
    expect(expenseAlerts(s, [s], subs)).toEqual([{ kind: "precio", name: "Spotify", before: 115, after: 129 }]);
    expect(expenseAlerts({ ...s, amount: 115 }, [s], subs)).toEqual([]);
  });
});

describe("préstamos", () => {
  it("saldo por persona", () => {
    const rows = [
      { person: "Ana", amount: signedAmount("le_preste", 500), dated_on: "2026-12-01" },
      { person: "ana", amount: signedAmount("me_pago", 200), dated_on: "2026-12-05" },
      { person: "Juan", amount: signedAmount("me_prestaron", 1000), dated_on: "2026-12-02" },
      { person: "Luis", amount: signedAmount("le_preste", 100), dated_on: "2026-12-02" },
      { person: "Luis", amount: signedAmount("me_pago", 100), dated_on: "2026-12-03" },
    ];
    expect(loanBalances(rows)).toEqual([
      { person: "ana", balance: 300, last: "2026-12-05" },
      { person: "Juan", balance: -1000, last: "2026-12-02" },
    ]);
  });

  it("frases claras sin IA", () => {
    expect(detectLoan("le presté 500 a Ana")).toEqual({ person: "Ana", amount: 500, direction: "le_preste" });
    expect(detectLoan("preste a mi hermano 1,200")).toEqual({ person: "Hermano", amount: 1200, direction: "le_preste" });
    expect(detectLoan("Ana me devolvió 200")).toEqual({ person: "Ana", amount: 200, direction: "me_pago" });
    expect(detectLoan("me prestó Juan 1000")).toEqual({ person: "Juan", amount: 1000, direction: "me_prestaron" });
    expect(detectLoan("le devolví 300 a Juan")).toEqual({ person: "Juan", amount: 300, direction: "le_pague" });
    // "me pagó" solo es préstamo si esa persona te debe; si no, puede ser un ingreso.
    expect(detectLoan("Ana me pagó 200")).toBeNull();
    expect(detectLoan("Ana me pagó 200", ["Ana"])).toEqual({ person: "Ana", amount: 200, direction: "me_pago" });
    expect(detectLoan("tacos 150")).toBeNull();
  });

  it("nombre", () => {
    expect(personName("  maría   josé ")).toBe("María José");
  });
});

describe("preguntas", () => {
  const items = [
    exp({ amount: 89, merchant: "Uber", description: "Uber", category_id: 2, spent_at: "2026-12-03" }),
    exp({ amount: 120, merchant: "Uber", description: "Uber al centro", category_id: 2, spent_at: "2026-12-09", card_id: 1 }),
    exp({ amount: 150, description: "Tacos", spent_at: "2026-12-10" }),
    exp({ amount: 100, merchant: "Uber", description: "Uber", category_id: 2, spent_at: "2026-11-05" }),
  ];
  const q = { from: "2026-12-01", to: today, category: null, merchant: null, card: null, groupBy: "nada" as const, comparePrevious: false };

  it("por comercio, sin importar mayúsculas", () => {
    expect(answerSpending(items, { ...q, merchant: "uber" }, cats, cards)).toMatchObject({ total: 209, count: 2 });
  });

  it("por categoría y tarjeta", () => {
    expect(answerSpending(items, { ...q, category: "Transporte" }, cats, cards).total).toBe(209);
    expect(answerSpending(items, { ...q, card: "Nu" }, cats, cards).total).toBe(120);
  });

  it("agrupa y compara con el periodo anterior", () => {
    const a = answerSpending(items, { ...q, groupBy: "categoria", comparePrevious: true }, cats, cards);
    expect(a.groups.map((g) => [g.label, g.total])).toEqual([
      ["Transporte", 209],
      ["Comida", 150],
    ]);
    // 1-11 dic se compara con 20-30 nov.
    expect(previousRange("2026-12-01", today)).toEqual(["2026-11-20", "2026-11-30"]);
    expect(a.previous).toBe(0);
  });

  it("fechas: sin fechas es este mes, nunca en el futuro", () => {
    expect(cleanRange(null, null, today)).toEqual({ from: "2026-12-01", to: today });
    expect(cleanRange("2026-11-01", "2027-02-01", today)).toEqual({ from: "2026-11-01", to: today });
  });

  it("sin IA, una pregunta no se registra como gasto", () => {
    expect(looksLikeQuestion("¿cuánto llevo en uber?")).toBe(true);
    expect(looksLikeQuestion("cuanto gaste en tacos")).toBe(true);
    expect(looksLikeQuestion("tacos 150")).toBe(false);
  });
});

describe("correcciones", () => {
  it("reconoce a qué respondes por sus botones", () => {
    const kb = (data: string) => ({ reply_markup: { inline_keyboard: [[{ callback_data: data }]] } });
    expect(refFromReply(kb("cat:42"))).toEqual({ kind: "gasto", id: 42 });
    expect(refFromReply(kb("incdel:7"))).toEqual({ kind: "ingreso", id: 7 });
    expect(refFromReply(kb("cpdel:3"))).toEqual({ kind: "pago", id: 3 });
    expect(refFromReply({})).toBeNull();
  });

  it("sin responder, solo frases claras de corrección", () => {
    expect(isCorrection("no, era 150")).toBe(true);
    expect(isCorrection("era 150")).toBe(true);
    expect(isCorrection("fueron 200 de uber")).toBe(false);
  });

  it("sin IA entiende monto, tarjeta y borrar", () => {
    const names = cats.map((c) => c.name);
    expect(correctionWithRules("era 150 no 180", names, cards, today).amount).toBe(150);
    expect(correctionWithRules("con la nu", names, cards, today)).toMatchObject({ card: "Nu", payment_method: "credito", amount: null });
    expect(correctionWithRules("bórralo", names, cards, today).delete).toBe(true);
    expect(correctionWithRules("es transporte", names, cards, today).category).toBe("Transporte");
  });

  it("al pasar a efectivo se quitan tarjeta y meses", () => {
    const e = exp({ amount: 1200, card_id: 1, payment_method: "credito", msi_months: 6 });
    expect(correctionPatch({ ...EMPTY_FOR_TESTS, payment_method: "efectivo" }, e, cats, cards)).toEqual({
      payment_method: "efectivo",
      card_id: null,
      msi_months: null,
    });
  });

  it("a meses lo pasa a crédito", () => {
    const e = exp({ amount: 1200 });
    expect(correctionPatch({ ...EMPTY_FOR_TESTS, msi_months: 6, card: "Nu" }, e, cats, cards)).toEqual({
      card_id: 1,
      payment_method: "credito",
      msi_months: 6,
    });
  });
});

describe("atajo de iPhone", () => {
  it("lee el monto como lo manda Apple", () => {
    expect(cleanAmount("$1,245.50")).toBe(1245.5);
    expect(cleanAmount("MX$245.00")).toBe(245);
    expect(cleanAmount("245,50")).toBe(245.5);
    expect(cleanAmount(89)).toBe(89);
    expect(cleanAmount("")).toBeNull();
  });
});
