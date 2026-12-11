import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { cleanTranscript } from "../media";
import { MODEL } from "./gemini";

export type TranscribeResult =
  | { ok: true; text: string }
  | { ok: false; reason: "sin-ia" | "no-se-entiende" | "fallo" };

/**
 * Nota de voz → texto, con Gemini (acepta audio en el tier gratis).
 * No interpreta el gasto: solo transcribe. El texto pasa después por el mismo ingestText que lo escrito.
 */
export async function transcribeAudio(data: Uint8Array, mediaType: string, hints: string[] = []): Promise<TranscribeResult> {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return { ok: false, reason: "sin-ia" };
  try {
    const { output } = await generateText({
      model: google(MODEL),
      output: Output.object({
        schema: z.object({
          audible: z.boolean().describe("false si no hay voz clara: silencio, ruido o música"),
          transcript: z.string().describe("Lo que dijo, palabra por palabra"),
        }),
      }),
      instructions: [
        "Transcribe notas de voz en español de México sobre gastos personales.",
        "Escribe exactamente lo que dice, sin resumir ni agregar nada. Los montos van con números: 'ciento cincuenta' → 150, 'dos mil' → 2000.",
        "Respeta nombres de comercios y tarjetas (Oxxo, Nu, BBVA). 'Meses sin intereses' se escribe tal cual o como MSI.",
        ...(hints.length
          ? [`Tarjetas del usuario, escríbelas exactamente así si las menciona: ${hints.map((h) => `"${h}"`).join(", ")}.`]
          : []),
        "Si no se entiende lo que dice, pon audible en false y transcript vacío.",
      ].join("\n"),
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Transcribe esta nota de voz." },
            { type: "file", mediaType, data },
          ],
        },
      ],
    });
    const text = output.audible ? cleanTranscript(output.transcript) : "";
    return text ? { ok: true, text } : { ok: false, reason: "no-se-entiende" };
  } catch (err) {
    console.error("Transcripción con Gemini falló:", err);
    return { ok: false, reason: "fallo" };
  }
}
