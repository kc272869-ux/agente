import { describe, expect, it } from "vitest";
import { parseWithRules } from "./rules";

const CATS = [
  "Comida", "Despensa", "Transporte", "Hogar y servicios", "Salud",
  "Entretenimiento", "Ropa", "Suscripciones", "Educación", "Otros",
];
const TODAY = "2026-12-10"; // jueves

const one = (text: string) => {
  const r = parseWithRules(text, CATS, TODAY);
  expect(r).toHaveLength(1);
  return r[0];
};

describe("parseWithRules", () => {
  it("caso básico con efectivo", () => {
    const e = one("gasté 150 pesos en efectivo en tacos");
    expect(e).toMatchObject({ amount: 150, category: "Comida", payment_method: "efectivo", date: TODAY });
    expect(e.description).toBe("tacos");
  });

  it("uber con tarjeta", () => {
    expect(one("uber 89 con tarjeta")).toMatchObject({ amount: 89, category: "Transporte", payment_method: "credito" });
  });

  it("ayer, miles con coma, débito", () => {
    expect(one("ayer 1,200 en el súper con débito")).toMatchObject({
      amount: 1200, category: "Despensa", payment_method: "debito", date: "2026-12-09",
    });
  });

  it("varios gastos en un mensaje", () => {
    const r = parseWithRules("café 45 y pan 30", CATS, TODAY);
    expect(r.map((e) => e.amount)).toEqual([45, 30]);
    expect(r.every((e) => e.category === "Comida")).toBe(true);
  });

  it("'2 mil' y transferencia", () => {
    expect(one("renta 2 mil por transferencia")).toMatchObject({
      amount: 2000, category: "Hogar y servicios", payment_method: "transferencia",
    });
  });

  it("decimales y signo de pesos", () => {
    expect(one("netflix $219.00")).toMatchObject({ amount: 219, category: "Suscripciones" });
  });

  it("día de la semana", () => {
    expect(one("el lunes gasolina 600")).toMatchObject({ date: "2026-12-07", category: "Transporte" });
  });

  it("antier", () => {
    expect(one("antier farmacia 230")).toMatchObject({ date: "2026-12-08", category: "Salud" });
  });

  it("sin categoría conocida → Otros", () => {
    expect(one("regalo para mamá 500")).toMatchObject({ category: "Otros", amount: 500 });
  });

  it("sin monto → nada", () => {
    expect(parseWithRules("hola qué tal", CATS, TODAY)).toEqual([]);
  });

  it("detecta la tarjeta por nombre o terminación", () => {
    const cards = [
      { name: "Nu", bank: "Nu", last4: "4321", kind: "credito" as const },
      { name: "BBVA Azul", bank: "BBVA", last4: "1111", kind: "debito" as const },
    ];
    expect(parseWithRules("uber 89 con la nu", CATS, TODAY, cards)[0]).toMatchObject({ card: "Nu", payment_method: "credito" });
    expect(parseWithRules("super 500 con bbva", CATS, TODAY, cards)[0]).toMatchObject({ card: "BBVA Azul", payment_method: "debito" });
    expect(parseWithRules("gasolina 700 tarjeta 4321", CATS, TODAY, cards)[0]).toMatchObject({ card: "Nu" });
    expect(parseWithRules("tacos 80", CATS, TODAY, cards)[0]).toMatchObject({ card: null, payment_method: "efectivo" });
  });
});

describe("meses sin intereses", () => {
  const cards = [{ name: "Nu", bank: "Nu", last4: "4321", kind: "credito" as const }];

  it("'12 MSI': el total es el monto, no los meses", () => {
    const e = parseWithRules("TV 12,000 a 12 MSI con la nu", CATS, TODAY, cards);
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ amount: 12000, msi_months: 12, card: "Nu", payment_method: "credito", description: "TV" });
  });

  it("'a 12 meses' aunque vaya antes del monto", () => {
    expect(one("a 12 meses refri 9,000")).toMatchObject({ amount: 9000, msi_months: 12, payment_method: "credito" });
  });

  it("'a 6 meses sin intereses'", () => {
    expect(one("laptop 15000 a 6 meses sin intereses")).toMatchObject({ amount: 15000, msi_months: 6, description: "laptop" });
  });

  it("'a meses sin intereses' sin número: 0 para preguntar", () => {
    expect(one("celular 8 mil a meses sin intereses")).toMatchObject({ amount: 8000, msi_months: 0 });
  });

  it("'3 meses' sin 'a' no es MSI", () => {
    expect(one("renta de 3 meses 9000")).toMatchObject({ msi_months: null });
  });

  it("gasto normal no tiene meses", () => {
    expect(one("tacos 80")).toMatchObject({ msi_months: null });
  });

  it("varios gastos: los meses van a la compra más grande", () => {
    const r = parseWithRules("tv 12000 a 12 msi y cable 200", CATS, TODAY);
    expect(r.map((e) => e.msi_months)).toEqual([12, null]);
  });
});
