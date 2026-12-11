import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { ReceiptRead } from "../receipt";
import { PAYMENT_METHODS } from "../types";
import { MODEL } from "./gemini";

export type ReceiptResult = { ok: true; read: ReceiptRead } | { ok: false; reason: "sin-ia" | "fallo" };

/** Foto de un ticket → total, comercio, fecha y categoría, con Gemini (acepta imágenes en el tier gratis). */
export async function readReceipt(
  data: Uint8Array,
  mediaType: string,
  categoryNames: string[],
  today: string,
  caption?: string,
): Promise<ReceiptResult> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return { ok: false, reason: "sin-ia" };
  try {
    const { output } = await generateText({
      model: google(MODEL),
      output: Output.object({
        schema: z.object({
          legible: z.boolean().describe("false si no es un ticket o no se alcanza a leer el total"),
          total: z.number().nullable().describe("TOTAL pagado en pesos. No el subtotal, ni el IVA, ni el efectivo recibido, ni el cambio"),
          merchant: z.string().nullable().describe("Nombre comercial de la tienda o restaurante (Oxxo, Walmart), no la razón social"),
          date: z.string().nullable().describe("Fecha de compra YYYY-MM-DD; null si no aparece"),
          category: z.enum(categoryNames as [string, ...string[]]),
          description: z.string().describe("Qué se compró en 1 a 4 palabras, en español (Despensa, Comida, Gasolina)"),
          payment_method: z.enum(PAYMENT_METHODS).nullable().describe("Cómo se pagó si el ticket lo dice; si no, null"),
          card_last4: z.string().nullable().describe("Últimos 4 dígitos de la tarjeta si aparecen; si no, null"),
        }),
      }),
      instructions: [
        "Lees fotos de tickets de compra de México. Un ticket es UN solo gasto por el total; no separes los productos.",
        `Hoy es ${today}. Las fechas en tickets mexicanos van día/mes/año (10/12/26 = 2026-12-10).`,
        "Montos con coma de miles: 1,234.50 = 1234.5.",
        `Categorías disponibles: ${categoryNames.join(", ")}. Si nada encaja usa "Otros".`,
        "Pistas: Oxxo, súper, Walmart, Soriana → Despensa; restaurantes, cafeterías → Comida; gasolineras → Transporte; farmacias → Salud.",
        "'Tarjeta' sin decir débito = credito. Si el ticket no dice cómo se pagó, payment_method null.",
        ...(caption ? [`El usuario escribió con la foto: "${caption}". Úsalo como pista, pero el total sale del ticket.`] : []),
      ].join("\n"),
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Lee este ticket." },
            { type: "file", mediaType, data },
          ],
        },
      ],
    });
    return { ok: true, read: output };
  } catch (err) {
    console.error("Lectura de ticket con Gemini falló:", err);
    return { ok: false, reason: "fallo" };
  }
}
