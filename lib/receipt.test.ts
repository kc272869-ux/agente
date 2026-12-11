import { describe, expect, it } from "vitest";
import { checkImage } from "./media";
import { captionHints, mergeReceipt, type ReceiptRead } from "./receipt";

const CATS = ["Comida", "Despensa", "Transporte", "Otros"];
const TODAY = "2026-12-11";
const cards = [
  { name: "Nu", bank: "Nu", last4: "4321", kind: "credito" as const },
  { name: "BBVA Azul", bank: "BBVA", last4: "1111", kind: "debito" as const },
];

const oxxo: ReceiptRead = {
  legible: true, total: 245.5, merchant: "Oxxo", date: "2026-12-10", category: "Despensa",
  description: "Despensa", payment_method: null, card_last4: null,
};
const none = captionHints(undefined, cards);

describe("ticket → un gasto", () => {
  it("usa el total, comercio, fecha y categoría del ticket", () => {
    expect(mergeReceipt(oxxo, none, CATS, cards, TODAY)).toEqual({
      amount: 245.5, category: "Despensa", payment_method: "efectivo", description: "Despensa",
      merchant: "Oxxo", date: "2026-12-10", card: null, msi_months: null,
    });
  });

  it("el texto de la foto decide la tarjeta y el MSI, pero el total sale del ticket", () => {
    const g = mergeReceipt(oxxo, captionHints("con la nu a 3 msi, fueron 300", cards), CATS, cards, TODAY)!;
    expect(g).toMatchObject({ amount: 245.5, card: "Nu", payment_method: "credito", msi_months: 3 });
  });

  it("reconoce la tarjeta por los últimos 4 dígitos impresos", () => {
    const g = mergeReceipt({ ...oxxo, payment_method: "credito", card_last4: "1111" }, none, CATS, cards, TODAY)!;
    expect(g).toMatchObject({ card: "BBVA Azul", payment_method: "debito" });
  });

  it("fecha futura, muy vieja o inválida → hoy", () => {
    for (const date of ["2026-12-25", "2025-01-01", "10/12/26", null]) {
      expect(mergeReceipt({ ...oxxo, date }, none, CATS, cards, TODAY)!.date).toBe(TODAY);
    }
  });

  it("ticket ilegible: usa el monto del texto si lo hay", () => {
    const ilegible = { ...oxxo, legible: false, total: null };
    expect(mergeReceipt(ilegible, captionHints("tacos 180", cards), CATS, cards, TODAY)).toMatchObject({ amount: 180, date: TODAY });
    expect(mergeReceipt(ilegible, none, CATS, cards, TODAY)).toBeNull();
  });

  it("Gemini falló: solo con monto en el texto", () => {
    expect(mergeReceipt(null, captionHints("súper 1,250 con bbva", cards), CATS, cards, TODAY)).toMatchObject({
      amount: 1250, card: "BBVA Azul", payment_method: "debito", category: "Otros",
    });
    expect(mergeReceipt(null, captionHints("con la nu", cards), CATS, cards, TODAY)).toBeNull();
  });

  it("totales absurdos no cuentan", () => {
    expect(mergeReceipt({ ...oxxo, total: 0 }, none, CATS, cards, TODAY)).toBeNull();
    expect(mergeReceipt({ ...oxxo, total: 5_000_000 }, none, CATS, cards, TODAY)).toBeNull();
  });

  it("categoría desconocida → Otros; redondea a centavos", () => {
    expect(mergeReceipt({ ...oxxo, category: "Mascotas", total: 99.999 }, none, CATS, cards, TODAY)).toMatchObject({
      category: "Otros", amount: 100,
    });
  });
});

describe("imágenes de Telegram", () => {
  it("de una foto toma el tamaño más grande", () => {
    const photo = [
      { file_id: "chica", width: 90, height: 160 },
      { file_id: "grande", width: 1280, height: 720, file_size: 200_000 },
    ];
    expect(checkImage(photo)).toEqual({ ok: true, fileId: "grande", mediaType: "image/jpeg" });
  });

  it("documentos: solo imágenes en formatos que lee Gemini", () => {
    expect(checkImage(undefined, { file_id: "a", mime_type: "image/png" })).toMatchObject({ ok: true, mediaType: "image/png" });
    expect(checkImage(undefined, { file_id: "b", mime_type: "image/heic" })).toMatchObject({ ok: true });
    expect(checkImage(undefined, { file_id: "c", mime_type: "image/gif" })).toEqual({ ok: false, reason: "formato" });
    expect(checkImage(undefined, { file_id: "d", mime_type: "application/pdf" })).toBeNull();
    expect(checkImage(undefined, { file_id: "e", mime_type: "image/jpeg", file_size: 30 * 1024 * 1024 })).toEqual({ ok: false, reason: "muy-pesada" });
  });
});
