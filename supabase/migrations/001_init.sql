-- Esquema inicial del agente de gastos.
-- Ejecutar en Supabase: SQL Editor → pegar → Run.

create table if not exists categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  emoji text not null default '🏷️',
  monthly_budget numeric(12,2),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists expenses (
  id bigint generated always as identity primary key,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'MXN',
  category_id bigint references categories(id) on delete set null,
  payment_method text not null default 'efectivo'
    check (payment_method in ('efectivo','debito','credito','transferencia','otro')),
  description text not null default '',
  merchant text,
  spent_at date not null default (now() at time zone 'America/Mexico_City')::date,
  raw_text text,
  source text not null default 'telegram',
  created_at timestamptz not null default now()
);
create index if not exists expenses_spent_at_idx on expenses (spent_at desc);
create index if not exists expenses_category_idx on expenses (category_id);

-- Aprendizaje: cuando corriges la categoría de un comercio, se recuerda.
create table if not exists merchant_rules (
  merchant text primary key,           -- en minúsculas
  category_id bigint not null references categories(id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- RLS activado sin políticas: solo el service role (servidor) puede leer/escribir.
alter table categories enable row level security;
alter table expenses enable row level security;
alter table merchant_rules enable row level security;

insert into categories (name, emoji, is_default) values
  ('Comida', '🍔', true),
  ('Despensa', '🛒', true),
  ('Transporte', '🚗', true),
  ('Hogar y servicios', '🏠', true),
  ('Salud', '💊', true),
  ('Entretenimiento', '🎉', true),
  ('Ropa', '👕', true),
  ('Suscripciones', '📱', true),
  ('Educación', '📚', true),
  ('Otros', '🎁', true)
on conflict (name) do nothing;
