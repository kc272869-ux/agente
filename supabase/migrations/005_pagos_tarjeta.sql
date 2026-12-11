-- Pagos a tarjetas de crédito: no son gastos, son dinero que abonas a lo que ya gastaste.
-- Ejecutar en Supabase: SQL Editor → pegar → Run.
--
-- Un pago hecho después de un corte cuenta para el estado de cuenta de ese corte.
-- Sirven para saber si un estado está pagado completo, con pago parcial o pendiente,
-- para callar los recordatorios ya pagados y para calcular la deuda real de la tarjeta.

create table if not exists card_payments (
  id bigint generated always as identity primary key,
  card_id bigint not null references cards(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null default (now() at time zone 'America/Mexico_City')::date,
  raw_text text,
  source text not null default 'telegram',
  created_at timestamptz not null default now()
);
create index if not exists card_payments_card_idx on card_payments (card_id, paid_on desc);

alter table card_payments enable row level security;
