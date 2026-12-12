-- Préstamos entre personas: "le presté 500 a Ana", "Ana me devolvió 200". No son gastos ni ingresos.
-- Ejecutar en Supabase: SQL Editor → pegar → Run.
--
-- amount con signo: positivo = esa persona te debe más; negativo = te debe menos (o tú le debes).

create table if not exists loans (
  id bigint generated always as identity primary key,
  person text not null,
  amount numeric(12,2) not null check (amount <> 0),
  dated_on date not null default (now() at time zone 'America/Mexico_City')::date,
  raw_text text,
  source text not null default 'telegram',
  created_at timestamptz not null default now()
);
create index if not exists loans_dated_idx on loans (dated_on desc);

alter table loans enable row level security;
