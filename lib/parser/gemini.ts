import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { PAYMENT_METHODS, type ParsedExpense } from "../types";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

export async function parseWithGemini(
  text: string,
  categoryNames: string[],
  today: string,
): Promise<ParsedExpense[]> {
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
        }),
      )
      .describe("Lista vacía si el mensaje no describe ningún gasto"),
  });

  const { output } = await generateText({
    model: google(MODEL),
    output: Output.object({ schema }),
    instructions: [
      "Eres un asistente que extrae gastos personales de mensajes informales en español de México.",
      `Hoy es ${today}. Convierte fechas relativas (ayer, antier, el lunes) a YYYY-MM-DD; si no se menciona, usa hoy.`,
      "Moneda: pesos mexicanos. '2 mil' = 2000, '1.5k' = 1500.",
      "Método de pago: 'tarjeta' sin especificar = credito; si no se menciona = efectivo.",
      "Si un mensaje tiene varios gastos ('café 45 y pan 30'), devuelve uno por cada gasto.",
      `Categorías disponibles: ${categoryNames.join(", ")}. Si nada encaja usa "Otros".`,
      "Pistas: Oxxo/súper/Walmart → Despensa; restaurantes, café, antojos → Comida; Uber/Didi/gasolina → Transporte; Netflix/Spotify → Suscripciones.",
    ].join("\n"),
    prompt: text,
  });

  return output.expenses;
}
