import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { PAYMENT_METHODS, type ParsedExpense } from "../types";
import type { CardHint } from "./rules";

export const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

export async function parseWithGemini(
  text: string,
  categoryNames: string[],
  today: string,
  cards: CardHint[] = [],
): Promise<ParsedExpense[]> {
  const cardNames = cards.map((c) => c.name);
  const schema = z.object({
    expenses: z
      .array(
        z.object({
          amount: z.number().positive().describe("Monto en pesos, sin símbolo"),
          category: z.enum(categoryNames as [string, ...string[]]),
          payment_method: z.enum(PAYMENT_METHODS),
          description: z.string().describe("Descripción corta, 1-4 palabras, en español"),
          merchant: z.string().nullable().describe("Nombre del comercio si se menciona (Oxxo, Uber...), si no null"),
          date: z.string().describe("Fecha del gasto YYYY-MM-DD"),
          card: (cardNames.length ? z.enum(cardNames as [string, ...string[]]) : z.string())
            .nullable()
            .describe("Tarjeta usada, solo si se menciona; si no, null"),
          msi_months: z
            .number()
            .int()
            .nullable()
            .describe("Meses sin intereses si es compra a meses ('12 MSI', 'a 12 meses'); 0 si dice 'a meses' sin número; null si no es a meses"),
        }),
      )
      .describe("Lista vacía si el mensaje no describe ningún gasto"),
  });

  const cardLines = cards.length
    ? cards
        .map((c) => `- "${c.name}" (${c.kind}${c.bank ? `, banco ${c.bank}` : ""}${c.last4 ? `, termina en ${c.last4}` : ""})`)
        .join("\n")
    : "(ninguna registrada)";

  const { output } = await generateText({
    model: google(MODEL),
    output: Output.object({ schema }),
    instructions: [
      "Eres un asistente que extrae gastos personales de mensajes informales en español de México.",
      `Hoy es ${today}. Convierte fechas relativas (ayer, antier, el lunes) a YYYY-MM-DD; si no se menciona, usa hoy.`,
      "Moneda: pesos mexicanos. '2 mil' = 2000, '1.5k' = 1500.",
      "Método de pago: 'tarjeta' sin especificar = credito; si no se menciona = efectivo.",
      "Si un mensaje tiene varios gastos ('café 45 y pan 30'), devuelve uno por cada gasto.",
      "Si el mensaje habla de dinero que el usuario RECIBIÓ (le pagaron, cobró, le depositaron, vendió algo), no es un gasto: devuelve la lista vacía.",
      "Si el mensaje es un pago A una tarjeta de crédito (pagué la tarjeta, pagué el saldo o el mínimo de la Nu), no es un gasto: devuelve la lista vacía. Pagar algo CON la tarjeta sí es un gasto.",
      `Categorías disponibles: ${categoryNames.join(", ")}. Si nada encaja usa "Otros".`,
      "Pistas: Oxxo/súper/Walmart → Despensa; restaurantes, café, antojos → Comida; Uber/Didi/gasolina → Transporte; Netflix/Spotify → Suscripciones.",
      `Tarjetas del usuario:\n${cardLines}`,
      "Si menciona una tarjeta por nombre, banco o terminación, pon su nombre exacto en 'card' y usa su tipo como método de pago. No incluyas la tarjeta en la descripción.",
      "Meses sin intereses: 'TV 12,000 a 12 MSI' es UN gasto con amount 12000 (el total, nunca la mensualidad) y msi_months 12. Las compras a meses son con credito. No pongas 'MSI' ni los meses en la descripción.",
    ].join("\n"),
    prompt: text,
  });

  return output.expenses.map((e) => ({ ...e, card: e.card && cardNames.includes(e.card) ? e.card : null }));
}
