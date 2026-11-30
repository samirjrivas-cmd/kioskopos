-- ============================================================================
-- KioskoPOS — Esquema Multi-Tenant PostgreSQL para Supabase con RLS Estricto
-- Ejecuta este script completo en el SQL Editor de tu proyecto Supabase.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. TABLAS PRINCIPALES
-- ----------------------------------------------------------------------------

-- Comercios (Tenants)
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  logo_url text,
  tax_id text default '',
  phone text default '',
  address text default '',
  currency_symbol text not null default '$',
  secondary_currency_symbol text default 'Bs',
  exchange_rate numeric(14, 4),
  bcv_rate numeric(14, 4) not null default 0,
  usdt_rate numeric(14, 4) not null default 0,
  rates_updated_at timestamptz,
  default_pos_rate_type text not null default 'bcv' check (default_pos_rate_type in ('bcv', 'usdt')),
  subscription_status text not null default 'trial_pending' check (subscription_status in ('trial_pending', 'trial_active', 'active', 'expired', 'suspended')),
  subscription_plan text not null default 'trial' check (subscription_plan in ('trial', 'mensual')),
  trial_starts_at timestamptz,
  subscription_expires_at timestamptz,
  monthly_price_usd numeric(10, 2) not null default 4.00 check (monthly_price_usd >= 0),
  seller_id uuid,
  referral_code_used text,
  receipt_footer text not null default '¡Gracias por su compra! Vuelva pronto.',
  created_at timestamptz not null default now()
);

create index if not exists idx_stores_owner_id on public.stores(owner_id);

-- Categorías de productos por comercio
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  color text not null default '#4F46E5',
  created_at timestamptz not null default now(),
  unique (store_id, name)
);

create index if not exists idx_categories_store_id on public.categories(store_id);

-- Catálogo de Productos
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  barcode text default '',
  unit_type text not null default 'unit' check (unit_type in ('unit', 'box', 'kg', 'liter')),
  image_url text,
  cost_price numeric(12, 2) not null default 0 check (cost_price >= 0),
  profit_margin numeric(8, 2) not null default 30,
  sale_price numeric(12, 2) not null default 0 check (sale_price >= 0),
  wholesale_price numeric(12, 2) check (wholesale_price is null or wholesale_price >= 0),
  wholesale_min_qty numeric(10, 3) check (wholesale_min_qty is null or wholesale_min_qty > 0),
  current_stock numeric(12, 3) not null default 0,
  min_stock numeric(12, 3) not null default 5 check (min_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_products_store_id on public.products(store_id);
create index if not exists idx_products_category_id on public.products(category_id);
create index if not exists idx_products_barcode on public.products(store_id, barcode);

-- Movimientos de Inventario (Kardex)
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  type text not null check (type in ('purchase', 'sale', 'loss', 'adjustment')),
  quantity numeric(12, 3) not null,
  previous_stock numeric(12, 3) not null,
  new_stock numeric(12, 3) not null,
  reason text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_store_id on public.inventory_movements(store_id, created_at desc);
create index if not exists idx_inventory_movements_product_id on public.inventory_movements(product_id);

-- Clientes y Control de Fiados
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  phone text default '',
  tax_id text default '',
  credit_limit numeric(12, 2) not null default 0 check (credit_limit >= 0),
  current_debt numeric(12, 2) not null default 0 check (current_debt >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_customers_store_id on public.customers(store_id);

-- Abonos / Pagos de Clientes (Historial de Cuentas por Cobrar)
create table if not exists public.customer_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  payment_method text not null default 'cash' check (payment_method in ('cash', 'transfer', 'card')),
  notes text default '',
  previous_debt numeric(12, 2) not null,
  new_debt numeric(12, 2) not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_payments_store_id on public.customer_payments(store_id, created_at desc);
create index if not exists idx_customer_payments_customer_id on public.customer_payments(customer_id);

-- Ventas
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  sale_number text not null,
  subtotal numeric(12, 2) not null default 0,
  discount numeric(12, 2) not null default 0,
  total numeric(12, 2) not null default 0,
  payment_method text not null check (payment_method in ('efectivo_usd', 'efectivo_bs', 'pago_movil', 'biopago', 'punto_venta', 'cashea', 'zelle', 'usdt', 'credit', 'mixed', 'cash', 'cash_ves', 'transfer', 'card', 'zelle_usdt')),
  payment_details jsonb,
  amount_received numeric(12, 2),
  change_amount numeric(12, 2),
  applied_rate_type text check (applied_rate_type is null or applied_rate_type in ('bcv', 'usdt')),
  applied_exchange_rate numeric(14, 4),
  local_currency_symbol text,
  local_total numeric(14, 2),
  status text not null default 'completed' check (status in ('completed', 'voided')),
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_store_id on public.sales(store_id, created_at desc);
create index if not exists idx_sales_customer_id on public.sales(customer_id);

-- Detalle de Ventas
create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_price numeric(12, 2) not null,
  unit_cost numeric(12, 2) not null default 0,
  subtotal numeric(12, 2) not null
);

create index if not exists idx_sale_items_sale_id on public.sale_items(sale_id);

-- ----------------------------------------------------------------------------
-- 2. FUNCIÓN AUXILIAR MULTI-TENANT PARA RLS
-- ----------------------------------------------------------------------------

create or replace function public.user_owns_store(target_store_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1
    from public.stores
    where id = target_store_id
      and owner_id = auth.uid()
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. POLÍTICAS ROW LEVEL SECURITY (RLS) ESTRICTAS POR COMERCIO
-- ----------------------------------------------------------------------------

alter table public.stores enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.customers enable row level security;
alter table public.customer_payments enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;

-- STORES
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

-- CATEGORIES
drop policy if exists "categories_tenant_isolation" on public.categories;
create policy "categories_tenant_isolation" on public.categories
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));

-- PRODUCTS
drop policy if exists "products_tenant_isolation" on public.products;
create policy "products_tenant_isolation" on public.products
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));

-- INVENTORY MOVEMENTS (KARDEX)
drop policy if exists "inventory_movements_tenant_isolation" on public.inventory_movements;
create policy "inventory_movements_tenant_isolation" on public.inventory_movements
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));

-- CUSTOMERS
drop policy if exists "customers_tenant_isolation" on public.customers;
create policy "customers_tenant_isolation" on public.customers
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));

-- CUSTOMER PAYMENTS
drop policy if exists "customer_payments_tenant_isolation" on public.customer_payments;
create policy "customer_payments_tenant_isolation" on public.customer_payments
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));

-- SALES
drop policy if exists "sales_tenant_isolation" on public.sales;
create policy "sales_tenant_isolation" on public.sales
  for all
  using (public.user_owns_store(store_id))
  with check (public.user_owns_store(store_id));

-- SALE ITEMS (aislamiento verificado mediante la venta padre)
drop policy if exists "sale_items_tenant_isolation" on public.sale_items;
create policy "sale_items_tenant_isolation" on public.sale_items
  for all
  using (
    exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and public.user_owns_store(s.store_id)
    )
  )
  with check (
    exists (
      select 1 from public.sales s
      where s.id = sale_items.sale_id
        and public.user_owns_store(s.store_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 4. SUPABASE STORAGE (LOGOS Y FOTOS DE PRODUCTOS)
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('kioskopos-assets', 'kioskopos-assets', true)
on conflict (id) do nothing;

drop policy if exists "kioskopos_assets_public_read" on storage.objects;
create policy "kioskopos_assets_public_read" on storage.objects
  for select
  using (bucket_id = 'kioskopos-assets');

drop policy if exists "kioskopos_assets_user_insert" on storage.objects;
create policy "kioskopos_assets_user_insert" on storage.objects
  for insert
  with check (
    bucket_id = 'kioskopos-assets'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "kioskopos_assets_user_update" on storage.objects;
create policy "kioskopos_assets_user_update" on storage.objects
  for update
  using (
    bucket_id = 'kioskopos-assets'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "kioskopos_assets_user_delete" on storage.objects;
create policy "kioskopos_assets_user_delete" on storage.objects
  for delete
  using (
    bucket_id = 'kioskopos-assets'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
