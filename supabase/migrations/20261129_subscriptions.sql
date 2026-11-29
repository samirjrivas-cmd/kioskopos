-- ============================================================================
-- KioskoPOS — Migración: Sistema de Suscripciones SaaS y Control de Pagos
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase ANTES del deploy.
-- Es 100% idempotente (puede ejecutarse varias veces sin errores).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CAMPOS DE SUSCRIPCIÓN EN public.stores
-- ----------------------------------------------------------------------------
alter table public.stores
  add column if not exists subscription_status text not null default 'trial_pending',
  add column if not exists subscription_plan text not null default 'trial',
  add column if not exists trial_starts_at timestamptz,
  add column if not exists subscription_expires_at timestamptz,
  add column if not exists monthly_price_usd numeric(10, 2) not null default 15.00;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_subscription_status_check'
      and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_subscription_status_check
      check (subscription_status in ('trial_pending', 'trial_active', 'active', 'expired', 'suspended'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_subscription_plan_check'
      and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_subscription_plan_check
      check (subscription_plan in ('trial', 'mensual'));
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. TABLA public.subscription_payments
-- ----------------------------------------------------------------------------
create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  payment_type text not null check (payment_type in ('trial_1bs', 'monthly_renewal')),
  payment_method text not null default 'pago_movil' check (payment_method in ('pago_movil', 'transferencia', 'usdt')),
  amount_ves numeric(14, 2) not null check (amount_ves >= 0),
  amount_usd numeric(14, 2) not null default 0 check (amount_usd >= 0),
  reference_number text not null,
  receipt_url text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_notes text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_subscription_payments_store_id
  on public.subscription_payments(store_id, created_at desc);

create index if not exists idx_subscription_payments_status
  on public.subscription_payments(status, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. FUNCIÓN AUXILIAR DE SUPER ADMINISTRADOR
-- ----------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'samirjrivas@gmail.com';
$$;

-- ----------------------------------------------------------------------------
-- 4. POLÍTICAS RLS EN public.subscription_payments
-- ----------------------------------------------------------------------------
alter table public.subscription_payments enable row level security;

drop policy if exists "subscription_payments_select_own" on public.subscription_payments;
create policy "subscription_payments_select_own" on public.subscription_payments
  for select
  using (public.user_owns_store(store_id) or public.is_super_admin());

drop policy if exists "subscription_payments_insert_own" on public.subscription_payments;
create policy "subscription_payments_insert_own" on public.subscription_payments
  for insert
  with check (
    public.user_owns_store(store_id)
    and user_id = auth.uid()
    and status = 'pending'
  );

drop policy if exists "subscription_payments_update_admin" on public.subscription_payments;
create policy "subscription_payments_update_admin" on public.subscription_payments
  for update
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "subscription_payments_delete_admin" on public.subscription_payments;
create policy "subscription_payments_delete_admin" on public.subscription_payments
  for delete
  using (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 5. BUCKET DE STORAGE: payment-receipts
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('payment-receipts', 'payment-receipts', true)
on conflict (id) do nothing;

drop policy if exists "payment_receipts_public_read" on storage.objects;
create policy "payment_receipts_public_read" on storage.objects
  for select
  using (bucket_id = 'payment-receipts');

drop policy if exists "payment_receipts_user_insert" on storage.objects;
create policy "payment_receipts_user_insert" on storage.objects
  for insert
  with check (
    bucket_id = 'payment-receipts'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "payment_receipts_user_update" on storage.objects;
create policy "payment_receipts_user_update" on storage.objects
  for update
  using (
    bucket_id = 'payment-receipts'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "payment_receipts_user_delete" on storage.objects;
create policy "payment_receipts_user_delete" on storage.objects
  for delete
  using (
    bucket_id = 'payment-receipts'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 6. FUNCIONES RPC SEGURAS (SECURITY DEFINER) PARA SUPER ADMINISTRADOR
-- ----------------------------------------------------------------------------

-- Lista todos los comercios y todos los reportes de pago con correo del dueño
create or replace function public.admin_get_all_subscriptions()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_stores jsonb;
  v_payments jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requieren permisos de Super Administrador.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'owner_id', s.owner_id,
        'owner_email', coalesce(u.email, ''),
        'name', s.name,
        'phone', coalesce(s.phone, ''),
        'tax_id', coalesce(s.tax_id, ''),
        'subscription_status', s.subscription_status,
        'subscription_plan', s.subscription_plan,
        'trial_starts_at', s.trial_starts_at,
        'subscription_expires_at', s.subscription_expires_at,
        'monthly_price_usd', s.monthly_price_usd,
        'created_at', s.created_at
      )
      order by s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_stores
  from public.stores s
  left join auth.users u on u.id = s.owner_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'store_id', p.store_id,
        'store_name', coalesce(s.name, 'Comercio eliminado'),
        'user_id', p.user_id,
        'owner_email', coalesce(u.email, ''),
        'payment_type', p.payment_type,
        'payment_method', p.payment_method,
        'amount_ves', p.amount_ves,
        'amount_usd', p.amount_usd,
        'reference_number', p.reference_number,
        'receipt_url', p.receipt_url,
        'status', p.status,
        'admin_notes', p.admin_notes,
        'created_at', p.created_at,
        'reviewed_at', p.reviewed_at,
        'store_subscription_status', s.subscription_status,
        'store_subscription_expires_at', s.subscription_expires_at
      )
      order by
        case when p.status = 'pending' then 0 else 1 end,
        p.created_at desc
    ),
    '[]'::jsonb
  )
  into v_payments
  from public.subscription_payments p
  left join public.stores s on s.id = p.store_id
  left join auth.users u on u.id = p.user_id;

  return jsonb_build_object(
    'stores', v_stores,
    'payments', v_payments
  );
end;
$$;

-- Aprueba o rechaza un pago y actualiza el estado / vencimiento del comercio
create or replace function public.admin_review_payment(
  payment_id uuid,
  new_status text,
  days_to_add int default 30,
  notes text default null,
  suspend_store boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.subscription_payments%rowtype;
  v_store public.stores%rowtype;
  v_days int;
  v_base_date timestamptz;
  v_new_expires timestamptz;
  v_next_store_status text;
  v_next_plan text;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requieren permisos de Super Administrador.';
  end if;

  if new_status not in ('approved', 'rejected') then
    raise exception 'Estado inválido: debe ser approved o rejected.';
  end if;

  select * into v_payment
  from public.subscription_payments
  where id = payment_id;

  if not found then
    raise exception 'Pago no encontrado.';
  end if;

  select * into v_store
  from public.stores
  where id = v_payment.store_id;

  if not found then
    raise exception 'Comercio asociado no encontrado.';
  end if;

  update public.subscription_payments
  set
    status = new_status,
    admin_notes = nullif(trim(coalesce(notes, '')), ''),
    reviewed_at = now()
  where id = payment_id;

  if new_status = 'approved' then
    v_days := coalesce(
      nullif(days_to_add, 0),
      case when v_payment.payment_type = 'trial_1bs' then 15 else 30 end
    );

    if v_payment.payment_type = 'trial_1bs' then
      v_base_date := greatest(coalesce(v_store.trial_starts_at, now()), now());
      v_new_expires := greatest(
        coalesce(v_store.subscription_expires_at, now()),
        v_base_date + make_interval(days => v_days)
      );
      v_next_store_status := 'trial_active';
      v_next_plan := 'trial';
    else
      v_base_date := greatest(coalesce(v_store.subscription_expires_at, now()), now());
      v_new_expires := v_base_date + make_interval(days => v_days);
      v_next_store_status := 'active';
      v_next_plan := 'mensual';
    end if;

    update public.stores
    set
      subscription_status = v_next_store_status,
      subscription_plan = v_next_plan,
      trial_starts_at = case
        when v_payment.payment_type = 'trial_1bs' then coalesce(trial_starts_at, now())
        else trial_starts_at
      end,
      subscription_expires_at = v_new_expires
    where id = v_store.id;
  else
    -- Pago rechazado
    if suspend_store then
      update public.stores
      set subscription_status = 'suspended'
      where id = v_store.id;
    elsif v_payment.payment_type = 'trial_1bs' and v_store.subscription_status = 'trial_active' then
      -- Si rechazamos la prueba de 1 Bs, revertir la activación preventiva
      update public.stores
      set
        subscription_status = 'trial_pending',
        subscription_expires_at = null
      where id = v_store.id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'payment_id', payment_id,
    'status', new_status
  );
end;
$$;

grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.admin_get_all_subscriptions() to authenticated;
grant execute on function public.admin_review_payment(uuid, text, int, text, boolean) to authenticated;
