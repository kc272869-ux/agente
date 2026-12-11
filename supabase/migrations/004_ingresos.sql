-- Ingresos: para calcular cuánto te queda hasta el próximo ingreso.
-- Ejecutar en Supabase: SQL Editor → pegar → Run.
--
-- Cada fila es un ingreso que recibiste (puedes registrar varios por semana).
-- recurrence dice si esperas que se repita, para predecir el próximo:
--   unica     → ingreso suelto (el periodo se calcula hasta fin de mes)
--   semanal   → cada 7 días desde esta fecha
--   quincenal → días 15 y último de cada mes
--   mensual   → el mismo día cada mes

create table if not exists incomes (
  id bigint generated always as identity primary key,
  amount numeric(12,2) not null check (amount > 0),
  name text not null default 'Ingreso',
  received_on date not null default (now() at time zone 'America/Mexico_City')::date,
  recurrence text not null default 'unica'
    check (recurrence in ('unica','semanal','quincenal','mensual')),
  raw_text text,
  source text not null default 'telegram',
  created_at timestamptz not null default now()
);
create index if not exists incomes_received_idx on incomes (received_on desc);

alter table incomes enable row level security;
