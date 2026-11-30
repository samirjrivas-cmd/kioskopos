import { useMemo, useState } from 'react';
import {
  Calculator,
  Calendar,
  Fingerprint,
  Receipt,
  Search,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ReceiptModal } from '@/components/ReceiptModal';
import { TableSkeleton } from '@/components/Skeleton';
import { CanonicalPaymentMethod, PaymentMethod, RateType, Sale } from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  formatRateNumber,
  getLocalCurrencySymbol,
  getSalePaymentBreakdown,
  isSameLocalDay,
  normalizeCanonicalPaymentMethod,
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_SHORT,
  roundMoney,
  SINGLE_PAYMENT_METHOD_ORDER,
} from '@/utils/format';

export function SalesHistoryPage() {
  const { store, sales, customers, dataLoading } = useApp();
  const [search, setSearch] = useState('');
  const [dateScope, setDateScope] = useState<'today' | 'all'>('today');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [rateFilter, setRateFilter] = useState<'all' | RateType>('all');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const currency = store?.currency_symbol || '$';
  const defaultLocalSymbol = getLocalCurrencySymbol(store);

  const customerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customers) map.set(c.id, c.name);
    return map;
  }, [customers]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (dateScope === 'today' && !isSameLocalDay(s.created_at)) return false;
      if (methodFilter !== 'all') {
        const matchesDirect =
          methodFilter === 'mixed'
            ? s.payment_method === 'mixed'
            : s.payment_method !== 'mixed' &&
              normalizeCanonicalPaymentMethod(s.payment_method) ===
                normalizeCanonicalPaymentMethod(methodFilter);
        const matchesSplit =
          s.payment_method === 'mixed' &&
          Array.isArray(s.payment_details) &&
          s.payment_details.some(
            (leg) =>
              normalizeCanonicalPaymentMethod(leg.method) ===
              normalizeCanonicalPaymentMethod(methodFilter)
          );
        if (!matchesDirect && !matchesSplit) return false;
      }
      if (rateFilter !== 'all' && s.applied_rate_type !== rateFilter) return false;
      if (q) {
        const custName = (s.customer_id ? customerMap.get(s.customer_id) : 'cliente general') || '';
        return (
          s.sale_number.toLowerCase().includes(q) ||
          custName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sales, dateScope, search, methodFilter, rateFilter, customerMap]);

  const totals = useMemo(() => {
    const completed = filteredSales.filter((s) => s.status === 'completed');
    const revenue = roundMoney(completed.reduce((acc, s) => acc + s.total, 0));
    let profit = 0;
    let localRevenue = 0;
    let hasLocalRevenue = false;

    const methodBuckets = new Map<
      CanonicalPaymentMethod,
      { method: CanonicalPaymentMethod; count: number; totalUsd: number; totalVes: number }
    >();

    for (const method of SINGLE_PAYMENT_METHOD_ORDER) {
      methodBuckets.set(method, { method, count: 0, totalUsd: 0, totalVes: 0 });
    }

    for (const s of completed) {
      const cost = (s.items || []).reduce((acc, it) => acc + it.unit_cost * it.quantity, 0);
      profit += s.total - cost;
      if (s.local_total !== null && s.local_total !== undefined && s.local_total > 0) {
        localRevenue += s.local_total;
        hasLocalRevenue = true;
      } else if (s.applied_exchange_rate && s.applied_exchange_rate > 0) {
        localRevenue += roundMoney(s.total * s.applied_exchange_rate);
        hasLocalRevenue = true;
      }

      // Desglose exacto por método (normaliza legados y divide automáticamente pagos mixtos)
      const breakdown = getSalePaymentBreakdown(s);
      for (const leg of breakdown) {
        const canonical = normalizeCanonicalPaymentMethod(leg.method);
        const bucket = methodBuckets.get(canonical);
        if (bucket) {
          bucket.count += 1;
          bucket.totalUsd = roundMoney(bucket.totalUsd + (leg.amount_usd || 0));
          bucket.totalVes = roundMoney(bucket.totalVes + (leg.amount_ves || 0));
        }
      }
    }

    const closingBreakdown = SINGLE_PAYMENT_METHOD_ORDER.map((m) => methodBuckets.get(m)!);

    return {
      revenue,
      profit: roundMoney(profit),
      localRevenue: hasLocalRevenue ? roundMoney(localRevenue) : null,
      closingBreakdown,
    };
  }, [filteredSales]);

  if (dataLoading) return <TableSkeleton rows={6} />;

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Historial de Ventas y Cierre de Caja
          </h1>
          <p className="text-sm text-slate-500">
            Cuadra tu lote de BiopagoBDV, Punto de Venta, Pago Móvil y efectivo en segundos.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="card px-4 py-2.5 flex items-center gap-2.5">
            <ShoppingBag className="h-4 w-4 text-indigo-600" />
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-400">
                Facturado ({dateScope === 'today' ? 'Hoy' : 'Total'})
              </p>
              <p className="text-sm font-extrabold text-slate-900">
                {formatCurrency(totals.revenue, currency)}
              </p>
              {totals.localRevenue !== null && (
                <p className="text-[10px] font-bold text-indigo-600">
                  {formatCurrency(totals.localRevenue, defaultLocalSymbol)}
                </p>
              )}
            </div>
          </div>
          <div className="card px-4 py-2.5 flex items-center gap-2.5">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-400">Ganancia Est.</p>
              <p className="text-sm font-extrabold text-emerald-600">
                {formatCurrency(totals.profit, currency)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Cierre de Caja / Desglose por Método de Pago (incluye BiopagoBDV y partes de Pago Mixto) */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Cierre de Caja por Método de Pago
              </h2>
              <p className="text-[11px] text-slate-500">
                Incluye el desglose exacto de pagos mixtos para cuadrar BiopagoBDV, bancos y gaveta.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setDateScope('today')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                dateScope === 'today'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Cierre de Hoy
            </button>
            <button
              type="button"
              onClick={() => setDateScope('all')}
              className={`rounded-lg px-3 py-1.5 transition ${
                dateScope === 'all'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todo el Historial
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {totals.closingBreakdown.map((bucket) => {
            const isBiopago = bucket.method === 'biopago';
            const isCashea = bucket.method === 'cashea';
            const hasActivity = bucket.count > 0;
            return (
              <button
                key={bucket.method}
                type="button"
                onClick={() =>
                  setMethodFilter((prev) => (prev === bucket.method ? 'all' : bucket.method))
                }
                className={`rounded-xl border p-3 text-left transition ${
                  methodFilter === bucket.method
                    ? 'border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-500/20'
                    : isBiopago
                    ? hasActivity
                      ? 'border-teal-300 bg-teal-50/50 hover:border-teal-400'
                      : 'border-teal-200/70 bg-teal-50/20 hover:bg-teal-50/40'
                    : isCashea
                    ? hasActivity
                      ? 'border-amber-300 bg-amber-50/50 hover:border-amber-400'
                      : 'border-amber-200/70 bg-amber-50/20 hover:bg-amber-50/40'
                    : hasActivity
                    ? 'border-slate-200 bg-white hover:border-indigo-200'
                    : 'border-slate-100 bg-slate-50/60 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[11px] font-bold truncate ${
                      isBiopago
                        ? 'text-teal-800'
                        : isCashea
                        ? 'text-amber-800'
                        : 'text-slate-600'
                    }`}
                  >
                    {isBiopago && (
                      <Fingerprint className="inline h-3.5 w-3.5 mr-1 -mt-0.5 text-teal-600" />
                    )}
                    {PAYMENT_METHOD_LABELS[bucket.method]}
                  </span>
                  <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                    {bucket.count}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-extrabold text-slate-900">
                  {formatCurrency(bucket.totalUsd, currency)}
                </p>
                {bucket.totalVes > 0 ? (
                  <p
                    className={`mt-0.5 text-[11px] font-bold ${
                      isBiopago ? 'text-teal-700' : 'text-indigo-600'
                    }`}
                  >
                    {formatCurrency(bucket.totalVes, defaultLocalSymbol)}
                  </p>
                ) : (
                  <p className="mt-0.5 text-[10px] text-slate-400">Sin cobros</p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por número de ticket o cliente..."
            className="input-field pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={rateFilter}
            onChange={(e) => setRateFilter(e.target.value as 'all' | RateType)}
            className="input-field py-2 text-xs w-auto min-w-[140px]"
          >
            <option value="all">Todas las tasas</option>
            <option value="bcv">Tasa BCV</option>
            <option value="usdt">Tasa USDT</option>
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
            className="input-field py-2 text-xs w-auto min-w-[195px]"
          >
            <option value="all">Todos los métodos de pago</option>
            <option value="biopago">BiopagoBDV</option>
            <option value="cashea">Cashea</option>
            <option value="zelle">Zelle</option>
            <option value="pago_movil">Pago Móvil</option>
            <option value="punto_venta">Punto de Venta / Débito</option>
            <option value="efectivo_usd">Efectivo USD $</option>
            <option value="efectivo_bs">Efectivo Bs.</option>
            <option value="usdt">Binance / USDT</option>
            <option value="mixed">Pago Mixto</option>
            <option value="credit">Crédito / Fiado</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {filteredSales.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No se encontraron ventas registradas para los filtros seleccionados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3.5">Ticket</th>
                  <th className="px-4 py-3.5">Fecha y Hora</th>
                  <th className="px-4 py-3.5">Cliente</th>
                  <th className="px-4 py-3.5">Ítems</th>
                  <th className="px-4 py-3.5">Método de Pago</th>
                  <th className="px-4 py-3.5">Tasa Aplicada</th>
                  <th className="px-4 py-3.5 text-right">Ganancia</th>
                  <th className="px-4 py-3.5 text-right">Total</th>
                  <th className="px-5 py-3.5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((sale) => {
                  const custName = sale.customer_id
                    ? customerMap.get(sale.customer_id) || 'Cliente registrado'
                    : 'Cliente General';
                  const itemsCost = (sale.items || []).reduce(
                    (acc, it) => acc + it.unit_cost * it.quantity,
                    0
                  );
                  const saleProfit = roundMoney(sale.total - itemsCost);
                  const isMixed =
                    sale.payment_method === 'mixed' &&
                    Array.isArray(sale.payment_details) &&
                    sale.payment_details.length > 0;

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-800">
                        {sale.sale_number}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(sale.created_at)}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-700">{custName}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-500">
                        {(sale.items || []).length} prod.
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            sale.payment_method === 'biopago'
                              ? 'bg-teal-50 text-teal-800 border border-teal-200'
                              : sale.payment_method === 'mixed'
                              ? 'bg-purple-50 text-purple-800 border border-purple-200'
                              : sale.payment_method === 'credit'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {sale.payment_method === 'biopago' && (
                            <Fingerprint className="h-3 w-3 text-teal-600" />
                          )}
                          {PAYMENT_METHOD_LABELS[sale.payment_method]}
                        </span>
                        {isMixed && (
                          <div className="mt-1 space-y-0.5 text-[10px] text-slate-500">
                            {sale.payment_details!.map((leg, idx) => (
                              <p key={`${leg.method}-${idx}`} className="whitespace-nowrap">
                                • {PAYMENT_METHOD_LABELS[leg.method]}:{' '}
                                {leg.input_currency === 'local' && leg.amount_ves
                                  ? formatCurrency(
                                      leg.amount_ves,
                                      sale.local_currency_symbol || defaultLocalSymbol
                                    )
                                  : formatCurrency(leg.amount_usd, currency)}
                              </p>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {sale.applied_exchange_rate && sale.applied_exchange_rate > 0 ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                              sale.applied_rate_type === 'usdt'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            }`}
                          >
                            {sale.applied_rate_type
                              ? RATE_TYPE_SHORT[sale.applied_rate_type]
                              : 'Tasa'}
                            :{' '}
                            {sale.local_currency_symbol || defaultLocalSymbol}{' '}
                            {formatRateNumber(sale.applied_exchange_rate)}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right text-xs font-semibold text-emerald-600">
                        +{formatCurrency(saleProfit, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <p className="font-extrabold text-slate-900">
                          {formatCurrency(sale.total, currency)}
                        </p>
                        {sale.local_total && sale.local_total > 0 && (
                          <p className="text-[11px] font-semibold text-slate-500">
                            {formatCurrency(
                              sale.local_total,
                              sale.local_currency_symbol || defaultLocalSymbol
                            )}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(sale)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 hover:border-indigo-200"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Ver Ticket
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ReceiptModal
        sale={selectedSale}
        store={store}
        customer={customers.find((c) => c.id === selectedSale?.customer_id) || null}
        onClose={() => setSelectedSale(null)}
        actionLabel="Cerrar"
      />
    </div>
  );
}
