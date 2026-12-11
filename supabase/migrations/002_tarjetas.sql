-- Tarjetas (crédito y débito) con fechas de corte y de pago.
-- Ejecutar en Supabase: SQL Editor → pegar → Run.

create table if not exists cards (
  id bigint generated always as identity primary key,
  name text not null unique,              -- cómo la llamas: "Nu", "BBVA Azul"
  bank text,
  last4 text check (last4 ~ '^\d{4}$'),
  kind text not null default 'credito' check (kind in ('credito','debito')),
  cut_day smallint check (cut_day between 1 and 31),       -- día de corte
  payment_day smallint check (payment_day between 1 and 31), -- día límite de pago
  credit_limit numeric(12,2),
  color text not null default '#1F6F5C',
  created_at timestamptz not null default now()
);

alter table cards enable row level security;

alter table expenses add column if not exists card_id bigint references cards(id) on delete set null;
create index if not exists expenses_card_idx on expenses (card_id, spent_at);

-- Íconos de línea en lugar de emojis para las categorías.
alter table categories add column if not exists icon text not null default 'tag';
update categories set icon = v.icon from (values
  ('Comida', 'utensils'), ('Despensa', 'shopping-cart'), ('Transporte', 'car'),
  ('Hogar y servicios', 'home'), ('Salud', 'heart-pulse'), ('Entretenimiento', 'ticket'),
  ('Ropa', 'shirt'), ('Suscripciones', 'repeat'), ('Educación', 'book'), ('Otros', 'tag')
) as v(name, icon) where categories.name = v.name;
