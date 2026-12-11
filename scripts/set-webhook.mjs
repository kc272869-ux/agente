// Uso: node --env-file=.env.local scripts/set-webhook.mjs https://tu-app.vercel.app
// Registra el webhook del bot en Telegram con el secreto y los comandos del menú.
const base = process.argv[2];
const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!base || !token || !secret) {
  console.error("Falta la URL, TELEGRAM_BOT_TOKEN o TELEGRAM_WEBHOOK_SECRET");
  process.exit(1);
}

async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  console.log(method, json.ok ? "✅" : "❌", json.description ?? "");
}

await tg("setWebhook", {
  url: `${base.replace(/\/$/, "")}/api/telegram`,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
  drop_pending_updates: true,
});
await tg("setMyCommands", {
  commands: [
    { command: "hoy", description: "Gastos de hoy" },
    { command: "semana", description: "Resumen de la semana" },
    { command: "mes", description: "Resumen del mes" },
    { command: "tarjetas", description: "Cortes y pagos de tarjetas" },
    { command: "queda", description: "Cuánto te queda hasta tu próximo ingreso" },
    { command: "suscripciones", description: "Lo que pagas cada mes" },
    { command: "presupuesto", description: "Cómo vas vs. presupuestos" },
    { command: "deshacer", description: "Borra el último gasto" },
    { command: "ayuda", description: "Cómo usar el bot" },
  ],
});
