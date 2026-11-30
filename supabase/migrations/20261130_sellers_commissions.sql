-- ============================================================================
-- KioskoPOS — Migración: Vendedores, Códigos de Referido y Comisiones
-- Ejecuta este script en el SQL Editor de Supabase ANTES de hacer git push.
-- Es 100% idempotente (puede ejecutarse varias veces sin errores).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TABLA public.sellers
-- ----------------------------------------------------------------------------
create table if not exists public.sellers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  phone text not null,
  cedula_rif text not null,
  bank_code text not null default '0102',
  referral_code text not null unique,
  commission_rate numeric(5, 2) not null default 25.00 check (commission_rate >= 0 and commission_rate <= 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_sellers_user_id on public.sellers(user_id);
create unique index if not exists idx_sellers_referral_code_upper on public.sellers(upper(referral_code));

-- Normalizar referral_code en mayúsculas sin espacios y proteger campos admin
create or replace function public.sellers_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.referral_code := upper(regexp_replace(trim(coalesce(new.referral_code, '')), '\s+', '', 'g'));
  if length(new.referral_code) < 3 then
    raise exception 'El código de referido debe tener al menos 3 caracteres.';
  end if;

  if tg_op = 'INSERT' then
    if not public.is_super_admin() then
      new.commission_rate := 25.00;
      new.is_active := true;
    end if;
  elsif tg_op = 'UPDATE' then
    if auth.uid() is not null and not public.is_super_admin() then
      new.commission_rate := old.commission_rate;
      new.is_active := old.is_active;
      new.referral_code := old.referral_code;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sellers_before_write on public.sellers;
create trigger trg_sellers_before_write
  before insert or update on public.sellers
  for each row execute function public.sellers_before_write();

-- ----------------------------------------------------------------------------
-- 2. VINCULACIÓN EN public.stores
-- ----------------------------------------------------------------------------
alter table public.stores
  add column if not exists seller_id uuid references public.sellers(id) on delete set null,
  add column if not exists referral_code_used text;

create index if not exists idx_stores_seller_id on public.stores(seller_id);

-- ----------------------------------------------------------------------------
-- 3. TABLA public.seller_commissions
-- ----------------------------------------------------------------------------
create table if not exists public.seller_commissions (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.sellers(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  payment_id uuid not null unique references public.subscription_payments(id) on delete cascade,
  gross_amount_usd numeric(10, 2) not null check (gross_amount_usd >= 0),
  commission_rate numeric(5, 2) not null check (commission_rate >= 0 and commission_rate <= 100),
  commission_amount_usd numeric(10, 2) not null check (commission_amount_usd >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  payout_reference text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists idx_seller_commissions_seller_status
  on public.seller_commissions(seller_id, status, created_at desc);

create index if not exists idx_seller_commissions_store_id
  on public.seller_commissions(store_id);

-- ----------------------------------------------------------------------------
-- 4. POLÍTICAS RLS EN public.sellers Y public.seller_commissions
-- ----------------------------------------------------------------------------
alter table public.sellers enable row level security;
alter table public.seller_commissions enable row level security;

drop policy if exists "sellers_select_own" on public.sellers;
create policy "sellers_select_own" on public.sellers
  for select
  using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "sellers_insert_own" on public.sellers;
create policy "sellers_insert_own" on public.sellers
  for insert
  with check (user_id = auth.uid());

drop policy if exists "sellers_update_own" on public.sellers;
create policy "sellers_update_own" on public.sellers
  for update
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "seller_commissions_select_own" on public.seller_commissions;
create policy "seller_commissions_select_own" on public.seller_commissions
  for select
  using (
    exists (
      select 1 from public.sellers s
      where s.id = seller_commissions.seller_id
        and s.user_id = auth.uid()
    )
    or public.is_super_admin()
  );

drop policy if exists "seller_commissions_admin_all" on public.seller_commissions;
create policy "seller_commissions_admin_all" on public.seller_commissions
  for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 5. RPC: VALIDAR CÓDIGO DE REFERIDO (PARA REGISTRO / ONBOARDING)
-- ----------------------------------------------------------------------------
create or replace function public.validate_referral_code(code_input text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text;
  v_seller record;
begin
  v_clean := upper(regexp_replace(trim(coalesce(code_input, '')), '\s+', '', 'g'));

  if length(v_clean) < 3 then
    return jsonb_build_object(
      'valid', false,
      'seller_id', null,
      'seller_name', null,
      'referral_code', null
    );
  end if;

  select id, full_name, referral_code
  into v_seller
  from public.sellers
  where upper(referral_code) = v_clean
    and is_active = true
  limit 1;

  if not found then
    return jsonb_build_object(
      'valid', false,
      'seller_id', null,
      'seller_name', null,
      'referral_code', null
    );
  end if;

  return jsonb_build_object(
    'valid', true,
    'seller_id', v_seller.id,
    'seller_name', v_seller.full_name,
    'referral_code', v_seller.referral_code
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC: PANEL PRIVADO DEL VENDEDOR (SIN EXPONER VENTAS NI DATOS PRIVADOS)
-- ----------------------------------------------------------------------------
create or replace function public.get_my_seller_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller public.sellers%rowtype;
  v_referred_stores jsonb;
  v_commissions jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sesión no autenticada.';
  end if;

  select * into v_seller
  from public.sellers
  where user_id = auth.uid()
  limit 1;

  if not found then
    return jsonb_build_object(
      'seller', null,
      'referred_stores', '[]'::jsonb,
      'commissions', '[]'::jsonb
    );
  end if;

  -- Solo expone nombre, estado de suscripción, plan y vencimiento (nunca ventas ni datos privados)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', st.id,
        'name', st.name,
        'subscription_status', st.subscription_status,
        'subscription_plan', st.subscription_plan,
        'subscription_expires_at', st.subscription_expires_at,
        'created_at', st.created_at
      )
      order by st.created_at desc
    ),
    '[]'::jsonb
  )
  into v_referred_stores
  from public.stores st
  where st.seller_id = v_seller.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'seller_id', c.seller_id,
        'store_id', c.store_id,
        'store_name', coalesce(st.name, 'Comercio eliminado'),
        'payment_id', c.payment_id,
        'gross_amount_usd', c.gross_amount_usd,
        'commission_rate', c.commission_rate,
        'commission_amount_usd', c.commission_amount_usd,
        'status', c.status,
        'payout_reference', c.payout_reference,
        'created_at', c.created_at,
        'paid_at', c.paid_at
      )
      order by c.created_at desc
    ),
    '[]'::jsonb
  )
  into v_commissions
  from public.seller_commissions c
  left join public.stores st on st.id = c.store_id
  where c.seller_id = v_seller.id;

  return jsonb_build_object(
    'seller', to_jsonb(v_seller),
    'referred_stores', v_referred_stores,
    'commissions', v_commissions
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. ACTUALIZAR admin_review_payment PARA GENERAR COMISIÓN AUTOMÁTICA
-- ----------------------------------------------------------------------------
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
  v_seller public.sellers%rowtype;
  v_days int;
  v_base_date timestamptz;
  v_new_expires timestamptz;
  v_next_store_status text;
  v_next_plan text;
  v_gross_usd numeric(10, 2);
  v_commission_usd numeric(10, 2);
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
      case when v_payment.payment_type = 'trial_1bs' then 60 else 30 end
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

    -- Generar comisión automática si el comercio tiene vendedor y es pago mensual o amount_usd > 0
    if v_store.seller_id is not null
       and (v_payment.payment_type = 'monthly_renewal' or coalesce(v_payment.amount_usd, 0) > 0) then
      select * into v_seller
      from public.sellers
      where id = v_store.seller_id;

      if found then
        v_gross_usd := case
          when coalesce(v_payment.amount_usd, 0) > 0 then v_payment.amount_usd
          else coalesce(v_store.monthly_price_usd, 4.00)
        end;

        if v_gross_usd > 0 and v_seller.commission_rate > 0 then
          v_commission_usd := round((v_gross_usd * v_seller.commission_rate / 100.0), 2);

          insert into public.seller_commissions (
            seller_id,
            store_id,
            payment_id,
            gross_amount_usd,
            commission_rate,
            commission_amount_usd,
            status
          )
          values (
            v_seller.id,
            v_store.id,
            v_payment.id,
            v_gross_usd,
            v_seller.commission_rate,
            v_commission_usd,
            'pending'
          )
          on conflict (payment_id) do nothing;
        end if;
      end if;
    end if;
  else
    if suspend_store then
      update public.stores
      set subscription_status = 'suspended'
      where id = v_store.id;
    elsif v_payment.payment_type = 'trial_1bs' and v_store.subscription_status = 'trial_active' then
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

-- ----------------------------------------------------------------------------
-- 8. RPCs DE SUPER ADMINISTRADOR PARA VENDEDORES Y LIQUIDACIÓN DE COMISIONES
-- ----------------------------------------------------------------------------
create or replace function public.admin_get_sellers_report()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_sellers jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requieren permisos de Super Administrador.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'user_id', s.user_id,
        'email', coalesce(u.email, ''),
        'full_name', s.full_name,
        'phone', s.phone,
        'cedula_rif', s.cedula_rif,
        'bank_code', s.bank_code,
        'referral_code', s.referral_code,
        'commission_rate', s.commission_rate,
        'is_active', s.is_active,
        'created_at', s.created_at,
        'referred_stores_count', coalesce(st_stats.total_stores, 0),
        'active_stores_count', coalesce(st_stats.active_stores, 0),
        'total_gross_usd', coalesce(cm_stats.total_gross_usd, 0),
        'pending_commission_usd', coalesce(cm_stats.pending_commission_usd, 0),
        'paid_commission_usd', coalesce(cm_stats.paid_commission_usd, 0),
        'pending_commissions_count', coalesce(cm_stats.pending_count, 0)
      )
      order by coalesce(cm_stats.pending_commission_usd, 0) desc, s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_sellers
  from public.sellers s
  left join auth.users u on u.id = s.user_id
  left join (
    select
      seller_id,
      count(*) as total_stores,
      count(*) filter (
        where subscription_status = 'active'
          and (subscription_expires_at is null or subscription_expires_at >= now())
      ) as active_stores
    from public.stores
    where seller_id is not null
    group by seller_id
  ) st_stats on st_stats.seller_id = s.id
  left join (
    select
      seller_id,
      sum(gross_amount_usd) as total_gross_usd,
      sum(commission_amount_usd) filter (where status = 'pending') as pending_commission_usd,
      sum(commission_amount_usd) filter (where status = 'paid') as paid_commission_usd,
      count(*) filter (where status = 'pending') as pending_count
    from public.seller_commissions
    group by seller_id
  ) cm_stats on cm_stats.seller_id = s.id;

  return jsonb_build_object('sellers', v_sellers);
end;
$$;

create or replace function public.admin_mark_commissions_paid(
  seller_id uuid,
  payout_ref text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_ref text;
  v_count int;
  v_total numeric(10, 2);
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requieren permisos de Super Administrador.';
  end if;

  v_clean_ref := trim(coalesce(payout_ref, ''));
  if length(v_clean_ref) < 3 then
    raise exception 'Ingresa una referencia de pago válida (mínimo 3 caracteres).';
  end if;

  with updated as (
    update public.seller_commissions sc
    set
      status = 'paid',
      payout_reference = v_clean_ref,
      paid_at = now()
    where sc.seller_id = admin_mark_commissions_paid.seller_id
      and sc.status = 'pending'
    returning sc.commission_amount_usd
  )
  select count(*), coalesce(sum(commission_amount_usd), 0)
  into v_count, v_total
  from updated;

  return jsonb_build_object(
    'ok', true,
    'updated_count', v_count,
    'total_paid_usd', v_total
  );
end;
$$;

create or replace function public.admin_update_seller(
  seller_id uuid,
  new_rate numeric,
  active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Acceso denegado: se requieren permisos de Super Administrador.';
  end if;

  if new_rate is null or new_rate < 0 or new_rate > 100 then
    raise exception 'El porcentaje de comisión debe estar entre 0 y 100.';
  end if;

  update public.sellers s
  set
    commission_rate = round(new_rate, 2),
    is_active = coalesce(active, s.is_active)
  where s.id = admin_update_seller.seller_id;

  if not found then
    raise exception 'Vendedor no encontrado.';
  end if;

  return jsonb_build_object(
    'ok', true,
    'seller_id', seller_id,
    'commission_rate', round(new_rate, 2),
    'is_active', active
  );
end;
$$;

grant execute on function public.validate_referral_code(text) to authenticated, anon;
grant execute on function public.get_my_seller_dashboard() to authenticated;
grant execute on function public.admin_get_sellers_report() to authenticated;
grant execute on function public.admin_mark_commissions_paid(uuid, text) to authenticated;
grant execute on function public.admin_update_seller(uuid, numeric, boolean) to authenticated;
