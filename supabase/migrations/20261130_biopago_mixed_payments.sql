-- ============================================================================
-- KioskoPOS — Migración: Métodos de Pago Venezuela (BiopagoBDV, Cashea, Zelle,
-- Pago Móvil, Punto de Venta, Efectivo USD/Bs, USDT) y Pago Mixto
-- Ejecuta este script en el SQL Editor de Supabase ANTES de hacer git push.
-- Es 100% idempotente (puede ejecutarse varias veces sin errores).
-- ============================================================================

-- 1. Columna JSONB payment_details en public.sales (desglose de Pago Mixto y Cashea)
alter table public.sales
  add column if not exists payment_details jsonb;

-- 2. Ampliar restricción CHECK de payment_method en public.sales manteniendo compatibilidad
do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.sales'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%payment_method%'
  loop
    execute format('alter table public.sales drop constraint if exists %I', v_conname);
  end loop;

  alter table public.sales
    add constraint sales_payment_method_check
    check (
      payment_method in (
        'efectivo_usd',
        'efectivo_bs',
        'pago_movil',
        'biopago',
        'punto_venta',
        'cashea',
        'zelle',
        'usdt',
        'credit',
        'mixed',
        -- Compatibilidad retroactiva con ventas anteriores
        'cash',
        'cash_ves',
        'transfer',
        'card',
        'zelle_usdt'
      )
    );
end $$;
