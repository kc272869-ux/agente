import type { TgAudio } from "./telegram";

/** Lógica pura para notas de voz y audios de Telegram (sin red, se puede probar). */

/** Una nota de gasto dura segundos; más de 2 minutos casi seguro no es un gasto y gasta cuota. */
export const MAX_AUDIO_SECONDS = 120;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // límite de descarga de Telegram para bots

// Formatos de audio que acepta Gemini.
const GEMINI_AUDIO = ["audio/ogg", "audio/mpeg", "audio/mp3", "audio/wav", "audio/aac", "audio/flac", "audio/aiff", "audio/webm", "audio/mp4"];

const BY_EXTENSION: Record<string, string> = {
  oga: "audio/ogg", ogg: "audio/ogg", opus: "audio/ogg", mp3: "audio/mpeg", wav: "audio/wav",
  m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac", flac: "audio/flac", webm: "audio/webm",
};

export type AudioCheck =
  | { ok: true; fileId: string; mediaType: string; fromFile: boolean }
  | { ok: false; reason: "muy-largo" | "muy-pesado" | "formato" };

/**
 * Elige el audio del mensaje y su tipo. Las notas de voz de Telegram son siempre OGG/Opus.
 * `fromFile` indica que el tipo hay que confirmarlo con la extensión al descargar.
 */
export function checkAudio(voice?: TgAudio, audio?: TgAudio): AudioCheck | null {
  const a = voice ?? audio;
  if (!a) return null;
  if (a.duration > MAX_AUDIO_SECONDS) return { ok: false, reason: "muy-largo" };
  if ((a.file_size ?? 0) > MAX_AUDIO_BYTES) return { ok: false, reason: "muy-pesado" };
  const mime = (a.mime_type ?? (voice ? "audio/ogg" : "")).toLowerCase().split(";")[0];
  if (mime && !GEMINI_AUDIO.includes(mime)) {
    // m4a de iPhone llega como audio/x-m4a; lo tratamos como mp4.
    if (mime === "audio/x-m4a" || mime === "audio/m4a") return { ok: true, fileId: a.file_id, mediaType: "audio/mp4", fromFile: false };
    return { ok: false, reason: "formato" };
  }
  return { ok: true, fileId: a.file_id, mediaType: mime || "audio/mpeg", fromFile: !mime };
}

/** Tipo de audio por la extensión del archivo descargado, si se puede. */
export function audioTypeFromPath(path: string, fallback: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return BY_EXTENSION[ext] ?? fallback;
}

/** Limpia lo que regresa la transcripción: espacios, comillas envolventes y textos vacíos. */
export function cleanTranscript(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim().replace(/^["“«]+|["”»]+$/g, "").trim();
  return t.length >= 2 ? t : "";
}
