-- Suscripciones: cargos que se repiten cada mes (Netflix, Spotify, el gym...).
-- Ejecutar en Supabase: SQL Editor → pegar → Run.
--
-- La app las detecta sola en tus gastos: mismo comercio o descripción, monto parecido (±10%)
-- y días parecidos en 2 o más meses seguidos. Aquí solo se guarda lo que decides:
--   confirmada → cuenta en el costo mensual y anual, y el bot avisa un día antes del cobro
--   descartada → no es suscripción; no se vuelve a sugerir
-- key es el comercio o la descripción normalizada (sin acentos, minúsculas).

create table if not exists subscriptions (
  id bigint generated always as identity primary key,
  key text not null unique,
  name text not null,
  amount numeric(12,2) not null check (amount > 0),
  day smallint not null check (day between 1 and 31),   -- día del mes en que se cobra
  status text not null check (status in ('confirmada','descartada')),
  category_id bigint references categories(id) on delete set null,
  card_id bigint references cards(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table subscriptions enable row level security;
