import "server-only";

type InlineButton = { text: string; callback_data: string };
export type InlineKeyboard = InlineButton[][];

async function call(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Falta TELEGRAM_BOT_TOKEN");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) console.error(`Telegram ${method} falló:`, json);
  return json;
}

export function sendMessage(chatId: number, text: string, keyboard?: InlineKeyboard) {
  return call("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

export function editMessage(chatId: number, messageId: number, text: string, keyboard?: InlineKeyboard) {
  return call("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: keyboard ?? [] },
  });
}

export function answerCallback(callbackQueryId: string, text?: string) {
  return call("answerCallbackQuery", { callback_query_id: callbackQueryId, ...(text ? { text } : {}) });
}

export function sendTyping(chatId: number) {
  return call("sendChatAction", { chat_id: chatId, action: "typing" });
}

/** Telegram solo deja descargar a los bots archivos de hasta 20 MB. */
export const TG_MAX_DOWNLOAD = 20 * 1024 * 1024;

/** Descarga un archivo que mandaron al bot (nota de voz, audio, foto). */
export async function downloadFile(fileId: string): Promise<{ data: Uint8Array; path: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Falta TELEGRAM_BOT_TOKEN");
  const info = await call("getFile", { file_id: fileId });
  const path: string | undefined = info?.result?.file_path;
  if (!info.ok || !path) throw new Error("Telegram no regresó file_path");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${path}`);
  if (!res.ok) throw new Error(`Descarga de Telegram falló: ${res.status}`);
  return { data: new Uint8Array(await res.arrayBuffer()), path };
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export type TgAudio = { file_id: string; duration: number; mime_type?: string; file_size?: number };
export type TgPhotoSize = { file_id: string; width: number; height: number; file_size?: number };
export type TgDocument = { file_id: string; file_name?: string; mime_type?: string; file_size?: number };

export type TgReplied = {
  message_id: number;
  text?: string;
  reply_markup?: { inline_keyboard?: { text: string; callback_data?: string }[][] };
};

// Tipos mínimos de los updates que usamos.
export type TgUpdate = {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    text?: string;
    caption?: string;
    voice?: TgAudio;
    audio?: TgAudio & { title?: string };
    /** Mismas fotos en varios tamaños, de menor a mayor. */
    photo?: TgPhotoSize[];
    document?: TgDocument;
    /** El mensaje al que respondes; trae sus botones, que dicen qué gasto es. */
    reply_to_message?: TgReplied;
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: { message_id: number; chat: { id: number } };
  };
};
