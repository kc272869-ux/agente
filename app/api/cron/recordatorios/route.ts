import { allowedChatIds, cardStatuses, PAY_HINT, shortDate, subscriptionReminders } from "@/lib/bot";
import { formatMoney, todayISO } from "@/lib/dates";
import { escapeHtml, sendMessage } from "@/lib/telegram";

/**
 * Corre cada mañana (vercel.json). Avisa por Telegram de pagos próximos y cortes de hoy.
 * Un estado de cuenta ya cubierto con pagos registrados no se recuerda.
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
  let paymentReminder = false;

  for (const s of statuses) {
    const name = escapeHtml(s.card.name);
    const st = s.statement;
    if (st && st.amount > 0 && st.state !== "pagado" && [3, 1, 0].includes(st.daysToDue)) {
      const when = st.daysToDue === 0 ? "hoy" : st.daysToDue === 1 ? "mañana" : `el ${shortDate(st.due)}`;
      const what =
        st.state === "parcial"
          ? `faltan ${formatMoney(st.remaining)} de ${formatMoney(st.amount)}`
          : `${formatMoney(st.amount)}`;
      notes.push(`<b>Pago de ${name}</b>: ${what}, vence ${when}.`);
      paymentReminder = true;
    }
    if (st && st.cut === today) {
      notes.push(
        `<b>Hoy cortó ${name}</b>. Tu estado de cuenta es de ${formatMoney(st.amount)}; págalo antes del ${shortDate(st.due)}.`,
      );
    }
  }
  if (paymentReminder) notes.push(PAY_HINT);

  // Suscripciones confirmadas que se cobran mañana. Si falla (p. ej. sin la tabla), no detiene los demás avisos.
  try {
    notes.push(...(await subscriptionReminders(today)));
  } catch (err) {
    console.error("No se pudieron revisar las suscripciones:", err);
  }

  if (notes.length) {
    for (const chatId of allowedChatIds()) await sendMessage(Number(chatId), notes.join("\n\n"));
  }
  return Response.json({ ok: true, cards: statuses.length, sent: notes.length });
}
