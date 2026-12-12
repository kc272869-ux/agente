import { timingSafeEqual } from "node:crypto";
import { cleanAmount } from "@/lib/atajo";
import { allowedChatIds, handleText, shortcutToken } from "@/lib/bot";
import { sendMessage } from "@/lib/telegram";

/**
 * Atajo de iPhone: la automatización "Transacción" de Atajos manda cada pago con Apple Pay.
 * Cuerpo JSON: { token, monto, comercio, tarjeta }. El gasto se registra como si lo escribieras al bot
 * y la confirmación llega a Telegram, con sus botones para corregir.
 */

function sameToken(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const text = (v: unknown, max = 60) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Manda el cuerpo como JSON" }, { status: 400 });
  }

  const expected = shortcutToken();
  if (!expected || typeof body.token !== "string" || !sameToken(body.token, expected)) {
    return Response.json({ ok: false, error: "token inválido" }, { status: 401 });
  }
  const chatId = Number(allowedChatIds()[0]);
  if (!chatId) return Response.json({ ok: false, error: "Falta TELEGRAM_ALLOWED_CHAT_ID" }, { status: 500 });

  const amount = cleanAmount(body.monto);
  const merchant = text(body.comercio) || "Compra";
  const card = text(body.tarjeta, 40);
  if (!amount) {
    await sendMessage(chatId, `Me llegó un pago con Apple Pay en ${merchant} pero sin monto. Escríbemelo, por ejemplo: <i>${merchant} 245</i>`);
    return Response.json({ ok: false, error: "sin monto" }, { status: 400 });
  }

  // Se arma como lo escribirías tú, para que pase por el mismo intérprete (categoría, tarjeta, lo aprendido).
  const message = `${merchant} ${amount}${card ? ` con ${card}` : ""}`;
  try {
    await handleText(chatId, message, "atajo");
  } catch (err) {
    console.error("Atajo falló:", err);
    await sendMessage(chatId, `No pude registrar tu pago con Apple Pay: ${merchant} ${amount}. Escríbemelo y lo guardo.`);
    return Response.json({ ok: false, error: "no se pudo guardar" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
