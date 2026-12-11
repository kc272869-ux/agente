-- Ajustes de saldo de tarjetas: para que la deuda de la app coincida con la del banco
-- (por ejemplo, lo que ya debías antes de usar la app). No son gastos.
-- Ejecutar en Supabase: SQL Editor → pegar → Run.
--
-- Cada ajuste es un cargo (o abono, si es negativo) en una fecha:
--   en el día del último corte → forma parte del estado de cuenta por pagar
--   hoy                         → forma parte del ciclo actual (se paga en el siguiente corte)

create table if not exists card_adjustments (
  id bigint generated always as identity primary key,
  card_id bigint not null references cards(id) on delete cascade,
  amount numeric(12,2) not null check (amount <> 0),
  dated_on date not null,
  created_at timestamptz not null default now()
);
create index if not exists card_adjustments_card_idx on card_adjustments (card_id, dated_on desc);

alter table card_adjustments enable row level security;
