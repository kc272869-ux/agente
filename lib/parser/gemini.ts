import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { PAYMENT_METHODS, RECURRENCES, type ParsedExpense } from "../types";
import type { ParsedIncomeAI, ParsedPaymentAI } from "./index";
import type { CardHint } from "./rules";

export const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

export type GeminiParse = { expenses: ParsedExpense[]; incomes: ParsedIncomeAI[]; cardPayments: ParsedPaymentAI[] };

/** Entiende el mensaje completo: gastos, ingresos y pagos a tarjetas de crédito. */
export async function parseWithGemini(
  text: string,
  categoryNames: string[],
  today: string,
  cards: CardHint[] = [],
): Promise<GeminiParse> {
  const cardNames = cards.map((c) => c.name);
  const creditNames = cards.filter((c) => c.kind === "credito").map((c) => c.name);
  const date = z.string().describe("Fecha YYYY-MM-DD");
  const schema = z.object({
    expenses: z
      .array(
        z.object({
          amount: z.number().positive().describe("Monto en pesos, sin símbolo"),
          category: z.enum(categoryNames as [string, ...string[]]),
          payment_method: z.enum(PAYMENT_METHODS),
          description: z.string().describe("Descripción corta, 1-4 palabras, en español"),
          merchant: z.string().nullable().describe("Nombre del comercio si se menciona (Oxxo, Uber...), si no null"),
          date,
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
      .describe("Gastos: dinero que el usuario pagó por algo. Vacía si no hay."),
    incomes: z
      .array(
        z.object({
          amount: z.number().positive(),
          name: z.string().describe("De dónde vino, 1-3 palabras (Sueldo, Quincena, Venta, Freelance). 'Ingreso' si no se sabe"),
          recurrence: z.enum(RECURRENCES).describe("unica salvo que diga claramente que se repite (quincena, cada semana, sueldo mensual)"),
          date,
        }),
      )
      .describe("Ingresos: dinero que el usuario RECIBIÓ. Vacía si no hay."),
    card_payments: z
      .array(
        z.object({
          card: (creditNames.length ? z.enum(creditNames as [string, ...string[]]) : z.string())
            .nullable()
            .describe("Tarjeta de crédito a la que pagó; null si no dice cuál"),
          amount: z.number().positive().nullable().describe("Monto pagado; null si no lo dice"),
          date,
        }),
      )
      .describe("Pagos o abonos A una tarjeta de crédito. Vacía si no hay."),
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
      "Eres el asistente de finanzas personales de un usuario en México. Lee su mensaje informal (puede tener faltas de ortografía, sin acentos o venir de una nota de voz) y clasifica cada movimiento de dinero en gastos, ingresos o pagos a tarjeta.",
      `Hoy es ${today}. Convierte fechas relativas (ayer, antier, el lunes) a YYYY-MM-DD; si no se menciona, usa hoy. Nunca uses fechas futuras.`,
      "Moneda: pesos mexicanos. '2 mil' = 2000, '1.5k' = 1500, '3,400' = 3400.",
      "",
      "GASTOS: compró o pagó algo (comida, uber, renta, servicios). Método de pago: 'tarjeta' sin especificar = credito; si no se menciona = efectivo.",
      "Si un mensaje tiene varios gastos ('café 45 y pan 30'), devuelve uno por cada gasto.",
      `Categorías disponibles: ${categoryNames.join(", ")}. Si nada encaja usa "Otros".`,
      "Pistas: Oxxo/súper/Walmart → Despensa; restaurantes, café, antojos → Comida; Uber/Didi (viaje)/gasolina → Transporte; Netflix/Spotify → Suscripciones.",
      "Meses sin intereses: 'TV 12,000 a 12 MSI' es UN gasto con amount 12000 (el total, nunca la mensualidad) y msi_months 12. Las compras a meses son con credito. No pongas 'MSI' ni los meses en la descripción.",
      "",
      "INGRESOS: le pagaron, cobró, le depositaron, le transfirieron, vendió algo, le cayó la quincena. Nunca los pongas como gasto.",
      "",
      "PAGOS A TARJETA: el usuario le pagó o abonó a su tarjeta de crédito para bajar su deuda ('pagué la nu 3,400', 'pagué 850 a la de crédito de didi', 'abono a la bbva', 'liquidé la tarjeta'). Nunca los pongas como gasto.",
      "Ojo: pagar algo CON la tarjeta ('uber 90 con la nu', 'pagué la luz con la bbva') es un GASTO, no un pago a tarjeta.",
      "",
      `Tarjetas del usuario:\n${cardLines}`,
      "Reconoce la tarjeta por su nombre, banco, terminación o algo parecido ('la de didi', 'mi nu', 'la azul') y pon su nombre exacto. No incluyas la tarjeta en la descripción. En gastos, usa el tipo de la tarjeta como método de pago.",
      "",
      "Si el mensaje no tiene ningún movimiento de dinero (un saludo, una pregunta), devuelve las tres listas vacías.",
    ].join("\n"),
    prompt: text,
  });

  return {
    expenses: output.expenses.map((e) => ({ ...e, card: e.card && cardNames.includes(e.card) ? e.card : null })),
    incomes: output.incomes,
    cardPayments: output.card_payments.map((p) => ({ ...p, card: p.card && creditNames.includes(p.card) ? p.card : null })),
  };
}
