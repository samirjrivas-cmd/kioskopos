-- ============================================================================
-- KioskoPOS — Migración: Sistema de Tipo de Cambio Dual (BCV + USDT)
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase ANTES del deploy.
-- Es 100% idempotente (puedes ejecutarlo varias veces de forma segura).
-- ============================================================================

-- 1. Campos de tasas duales en public.stores
alter table public.stores
  add column if not exists bcv_rate numeric(14, 4) not null default 0,
  add column if not exists usdt_rate numeric(14, 4) not null default 0,
  add column if not exists rates_updated_at timestamptz,
  add column if not exists default_pos_rate_type text not null default 'bcv';

-- Restricción para default_pos_rate_type ('bcv' o 'usdt')
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_default_pos_rate_type_check'
      and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_default_pos_rate_type_check
      check (default_pos_rate_type in ('bcv', 'usdt'));
  end if;
end $$;

-- Migrar exchange_rate existente hacia bcv_rate si bcv_rate aún está en 0
update public.stores
set
  bcv_rate = coalesce(exchange_rate, 0),
  secondary_currency_symbol = coalesce(nullif(trim(secondary_currency_symbol), ''), 'Bs'),
  rates_updated_at = coalesce(rates_updated_at, now())
where bcv_rate = 0
  and exchange_rate is not null
  and exchange_rate > 0;

-- 2. Campos inmutables de tasa aplicada en public.sales (para cuadrar historial y reportes)
alter table public.sales
  add column if not exists applied_rate_type text,
  add column if not exists applied_exchange_rate numeric(14, 4),
  add column if not exists local_currency_symbol text,
  add column if not exists local_total numeric(14, 2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sales_applied_rate_type_check'
      and conrelid = 'public.sales'::regclass
  ) then
    alter table public.sales
      add constraint sales_applied_rate_type_check
      check (applied_rate_type is null or applied_rate_type in ('bcv', 'usdt'));
  end if;
end $$;

-- 3. Asegurar RLS multi-tenant en public.stores y public.sales
alter table public.stores enable row level security;
alter table public.sales enable row level security;

drop policy if exists "stores_select_own" on public.stores;
create policy "stores_select_own" on public.stores
  for select using (owner_id = auth.uid());

drop policy if exists "stores_insert_own" on public.stores;
create policy "stores_insert_own" on public.stores
  for insert with check (owner_id = auth.uid());

drop policy if exists "stores_update_own" on public.stores;
create policy "stores_update_own" on public.stores
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "stores_delete_own" on public.stores;
create policy "stores_delete_own" on public.stores
  for delete using (owner_id = auth.uid());

drop policy if exists "sales_tenant_isolation" on public.sales;
create policy "sales_tenant_isolation" on public.sales
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));
