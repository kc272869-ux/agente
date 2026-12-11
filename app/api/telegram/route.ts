import { handleUpdate } from "@/lib/bot";
import type { TgUpdate } from "@/lib/telegram";

export async function POST(req: Request) {
  // Telegram manda este header si configuraste secret_token en setWebhook.
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return new Response("unauthorized", { status: 401 });
  }

  const update = (await req.json()) as TgUpdate;
  await handleUpdate(update);
  // Siempre 200 para que Telegram no reintente el mismo mensaje.
  return Response.json({ ok: true });
}
