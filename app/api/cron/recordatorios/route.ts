import { allowedChatIds, cardStatuses, shortDate } from "@/lib/bot";
import { formatMoney, todayISO } from "@/lib/dates";
import { escapeHtml, sendMessage } from "@/lib/telegram";

/**
 * Corre cada mañana (vercel.json). Avisa por Telegram de pagos próximos y cortes de hoy.
 * También mantiene activo el proyecto de Supabase free (consulta diaria).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("unauthorized", { status: 401 });
  }

  const today = todayISO();
  const statuses = await cardStatuses(today);
  const notes: string[] = [];

  for (const s of statuses) {
    const name = escapeHtml(s.card.name);
    if (s.statement && s.statement.amount > 0 && [3, 1, 0].includes(s.statement.daysToDue)) {
      const when = s.statement.daysToDue === 0 ? "hoy" : s.statement.daysToDue === 1 ? "mañana" : `el ${shortDate(s.statement.due)}`;
      notes.push(`<b>Pago de ${name}</b>: ${formatMoney(s.statement.amount)} vence ${when}.`);
    }
    if (s.statement && s.statement.cut === today) {
      notes.push(
        `<b>Hoy cortó ${name}</b>. Este periodo gastaste ${formatMoney(s.statement.amount)}; págalo antes del ${shortDate(s.statement.due)}.`,
      );
    }
  }

  if (notes.length) {
    for (const chatId of allowedChatIds()) await sendMessage(Number(chatId), notes.join("\n\n"));
  }
  return Response.json({ ok: true, cards: statuses.length, sent: notes.length });
}
