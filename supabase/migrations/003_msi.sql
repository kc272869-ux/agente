-- Meses sin intereses (MSI).
-- Ejecutar en Supabase: SQL Editor → pegar → Run.
--
-- Una compra a MSI es un solo gasto por el total, con el número de meses.
-- Las mensualidades (total / meses) se calculan en la app a partir del día de corte de la tarjeta,
-- así que no hay que guardarlas ni mantenerlas sincronizadas.

alter table expenses add column if not exists msi_months smallint
  check (msi_months is null or msi_months between 2 and 48);

create index if not exists expenses_msi_idx on expenses (spent_at) where msi_months is not null;
