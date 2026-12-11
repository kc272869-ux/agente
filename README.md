# 💸 Agente de gastos

Registra gastos por Telegram ("gasté 150 en efectivo en tacos") y míralos en una web app.
Todo corre en planes gratuitos: Telegram, Vercel Hobby, Supabase Free y Gemini (free tier).

## Cómo funciona

```
Telegram ──webhook──► /api/telegram (Next.js en Vercel)
                         ├─ Gemini 3.5 Flash Lite → monto, categoría, método, fecha
                         └─ si falla: parser por reglas (lib/parser/rules.ts)
                         ▼
                    Supabase Postgres ◄── Web app (/, /gastos, /categorias)
```

- **Bot**: `/hoy`, `/semana`, `/mes`, `/presupuesto`, `/deshacer`. Cada gasto trae botones
  para cambiar categoría o método, o para borrarlo. Si corriges la categoría, el bot recuerda ese comercio.
  También acepta notas de voz (hasta 2 minutos): Gemini las transcribe, el bot responde "Escuché: ..." y
  el texto sigue el mismo camino que un mensaje escrito. Sin Gemini o sin cuota, pide que lo escribas.
  Con la foto de un ticket registra **un** gasto por el total (comercio, fecha y categoría salen del ticket);
  el texto de la foto ("con la nu", "a 3 msi") decide tarjeta y meses. Si no se lee, pide el monto por texto.
- **Web**: resumen mensual (total, comparación con el mes anterior, gasto por día, categorías con presupuesto),
  tabla editable con filtros, exportación a CSV, captura rápida y presupuestos por categoría.

### Ingresos y "cuánto me queda"
"me pagaron 9,500" o "ingreso 9,500 quincena" se guardan en `incomes` (migración 004), uno por ingreso.
Cada ingreso puede ser único, semanal, quincenal (15 y último) o mensual. El periodo va del último pago
recurrente al siguiente; si solo hay ingresos sueltos, es el mes. Queda = ingresos del periodo − gastos sin
crédito del periodo − pagos de tarjeta que vencen antes del próximo ingreso (las compras con crédito cuentan
cuando vence su pago, para no restarlas dos veces). En Resumen y con `/queda`.

### Pagos de tarjeta
"pagué la nu 3,400" (o "Ya pagué" en Tarjetas) guarda un pago en `card_payments` (migración 005); no es un gasto.
Un pago hecho después de un corte abona al estado de cuenta de ese corte, así que cada estado queda pagado,
parcial (con lo que falta) o pendiente; si vence sin cubrirse, sigue visible como vencido. Los recordatorios
diarios callan los estados ya pagados. Deuda aprox. = estado del último corte + gastos desde el corte − pagos
desde el corte + lo que falta por cargar de MSI; con ella se calcula el uso de línea. "pagué 300 de uber con
la nu" sigue siendo un gasto: pagar CON la tarjeta no es pagarle A la tarjeta (`lib/cardPayments.ts`).

En cada tarjeta de crédito, "Ajustar a lo que dice mi banco" guarda en `card_adjustments` (migración 007) la
diferencia entre la deuda de la app y la del banco: una parte en el día del último corte (lo que falta del
estado de cuenta) y otra hoy (ciclo actual). Los ajustes entran solo a los cálculos de tarjeta
(`cardExpensesSince` + `balanceAdjustments`), nunca a los resúmenes de gasto.

### Suscripciones
`lib/subscriptions.ts` las detecta sin IA en los últimos ~200 días de gastos (sin MSI): mismo comercio o
descripción, monto parecido (±10%), día parecido (±5) en 2 o más meses seguidos, y una sola vez por mes
(así Uber u Oxxo no cuentan). En Categorías → Suscripciones confirmas o descartas cada una; la decisión se
guarda en `subscriptions` (migración 006). Las confirmadas suman el costo mensual y anual, el bot avisa un día
antes del cobro y `/suscripciones` las lista.

### Meses sin intereses
"TV 12,000 a 12 MSI con la nu" guarda **un** gasto por $12,000 con `msi_months = 12`. En resúmenes, categorías,
presupuestos y CSV no cuenta el total el día de la compra: cuenta $1,000 en cada corte de la tarjeta, empezando
por el corte que cierra el ciclo de la compra (sin día de corte: el mismo día de cada mes). Todo pasa por
`lib/spending.ts` y `installmentDates` en `lib/cards.ts`, así que las tarjetas y los resúmenes siempre coinciden.

## Configuración (unos 20 minutos, una sola vez)

### 1. Supabase (base de datos)
1. Crea un proyecto en [supabase.com](https://supabase.com) (plan Free).
2. Abre **SQL Editor**, pega el contenido de `supabase/migrations/001_init.sql` y dale **Run**.
3. En **Project Settings → API**, copia la **URL** y la **service_role key**.

### 2. Bot de Telegram
1. En Telegram, abre **@BotFather**, manda `/newbot` y sigue los pasos.
2. Copia el **token**.

### 3. Gemini (IA gratis)
1. En [aistudio.google.com](https://aistudio.google.com), entra a **Get API key** y crea una.

### 4. Variables locales
```bash
cp .env.example .env.local   # y llena los valores
```
Para generar secretos aleatorios: `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`.
Usa uno distinto para `TELEGRAM_WEBHOOK_SECRET`, `AUTH_SECRET` y `CRON_SECRET`.

### 5. Deploy en Vercel (gratis)
1. Sube esta carpeta a un repositorio de GitHub (privado).
2. En [vercel.com](https://vercel.com), importa el repo (plan Hobby).
3. En **Settings → Environment Variables**, pega las mismas variables de `.env.local`.
4. Haz el deploy y copia la URL (por ejemplo `https://mis-gastos.vercel.app`).

### 6. Conectar el bot
```bash
node --env-file=.env.local scripts/set-webhook.mjs https://mis-gastos.vercel.app
```
1. Escríbele cualquier cosa a tu bot. Te responderá con tu **chat_id**.
2. Ponlo en `TELEGRAM_ALLOWED_CHAT_ID` en Vercel y vuelve a hacer el deploy.
3. Listo. Prueba con: `gasté 150 en efectivo en tacos`.

## Desarrollo local

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # tests del parser por reglas
```
Para probar el bot en local, expón el puerto con un túnel gratis (`npx cloudflared tunnel --url http://localhost:3000`)
y corre `set-webhook.mjs` con esa URL. Al terminar, vuelve a apuntarlo a la URL de Vercel.

## Notas
- **Privacidad**: el bot ignora a cualquiera que no esté en `TELEGRAM_ALLOWED_CHAT_ID`. La base de datos tiene
  RLS activado sin políticas, así que solo el servidor (con service role) puede leerla o escribirla.
- **Supabase Free** pausa proyectos después de 7 días sin actividad. Para evitarlo, `vercel.json` programa un ping
  cada lunes a `/api/cron/keepalive` (necesita `CRON_SECRET`).
- **Gemini free tier** tiene límites por minuto y por día, de sobra para uso personal. Si se agotan,
  el bot usa el parser por reglas automáticamente.

## Ideas siguientes
- Notas de voz y fotos de tickets (Gemini acepta audio e imágenes en el tier gratis).
- Resumen automático cada domingo por Telegram.
- Ingresos y balance; WhatsApp con el mismo parser.
