import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  DollarSign,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Store as StoreIcon,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { DashboardSkeleton } from '@/components/Skeleton';
import { InventoryAdjustModal } from '@/components/InventoryAdjustModal';
import { ReceiptModal } from '@/components/ReceiptModal';
import { Product, Sale } from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  formatRateNumber,
  formatSecondaryCurrency,
  formatShortDate,
  formatStock,
  getLocalCurrencySymbol,
  isSameLocalDay,
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_SHORT,
  roundMoney,
} from '@/utils/format';

export function DashboardPage() {
  const { store, products, sales, customers, dataLoading, loadDemoCatalog } = useApp();
  const navigate = useNavigate();

  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [seeding, setSeeding] = useState(false);

  const currency = store?.currency_symbol || '$';

  // KPI calculations
  const metrics = useMemo(() => {
    const completedSales = sales.filter((s) => s.status === 'completed');
    const todaySales = completedSales.filter((s) => isSameLocalDay(s.created_at));

    const salesTodayTotal = roundMoney(todaySales.reduce((acc, s) => acc + s.total, 0));
    const hasFrozenLocalToday = todaySales.some((s) => s.local_total && s.local_total > 0);
    const salesTodayLocalTotal = hasFrozenLocalToday
      ? roundMoney(todaySales.reduce((acc, s) => acc + (s.local_total || 0), 0))
      : null;

    let profitToday = 0;
    for (const s of todaySales) {
      const itemsCost = (s.items || []).reduce((acc, it) => acc + it.unit_cost * it.quantity, 0);
      profitToday += s.total - itemsCost;
    }
    profitToday = roundMoney(profitToday);

    const activeProducts = products.filter((p) => p.is_active);
    const lowStockProducts = activeProducts
      .filter((p) => p.current_stock <= p.min_stock)
      .sort((a, b) => a.current_stock - b.current_stock);

    const inventoryCostValue = roundMoney(
      activeProducts.reduce((acc, p) => acc + p.cost_price * p.current_stock, 0)
    );

    const profitMarginPct = salesTodayTotal > 0 ? Math.round((profitToday / salesTodayTotal) * 100) : 0;

    return {
      salesTodayTotal,
      salesTodayLocalTotal,
      salesTodayCount: todaySales.length,
      profitToday,
      profitMarginPct,
      totalProducts: activeProducts.length,
      inventoryCostValue,
      lowStockProducts,
    };
  }, [sales, products]);

  // Last 7 days chart dataset
  const last7DaysData = useMemo(() => {
    const days: Array<{ key: string; label: string; ventas: number; ganancia: number }> = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const daySales = sales.filter(
        (s) => s.status === 'completed' && isSameLocalDay(s.created_at, d)
      );
      const totalVentas = roundMoney(daySales.reduce((acc, s) => acc + s.total, 0));
      let totalGanancia = 0;
      for (const s of daySales) {
        const cost = (s.items || []).reduce((acc, it) => acc + it.unit_cost * it.quantity, 0);
        totalGanancia += s.total - cost;
      }
      days.push({
        key: d.toISOString().slice(0, 10),
        label: i === 0 ? 'Hoy' : formatShortDate(d.toISOString()),
        ventas: totalVentas,
        ganancia: roundMoney(Math.max(0, totalGanancia)),
      });
    }
    return days;
  }, [sales]);

  const handleLoadDemo = async () => {
    setSeeding(true);
    try {
      await loadDemoCatalog();
      toast.success('¡Catálogo de ejemplo cargado exitosamente!');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar datos de ejemplo');
    } finally {
      setSeeding(false);
    }
  };

  if (dataLoading) {
    return <DashboardSkeleton />;
  }

  const secondarySalesToday =
    metrics.salesTodayLocalTotal !== null && metrics.salesTodayLocalTotal > 0
      ? formatCurrency(metrics.salesTodayLocalTotal, getLocalCurrencySymbol(store))
      : formatSecondaryCurrency(metrics.salesTodayTotal, store);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {store?.logo_url ? (
            <img
              src={store.logo_url}
              alt={store.name}
              className="h-11 w-11 rounded-xl object-cover border border-slate-200 bg-white shadow-xs shrink-0"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 border border-slate-200 text-slate-500">
              <StoreIcon className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Resumen Ejecutivo
            </h1>
            <p className="text-sm text-slate-500 truncate">
              Panorama diario de <span className="font-semibold text-slate-700">{store?.name}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/catalogo/productos/nuevo')}
            className="btn-secondary"
          >
            <Plus className="h-4 w-4" />
            Nuevo Producto
          </button>
          <button
            type="button"
            onClick={() => navigate('/pos')}
            className="btn-primary"
          >
            <ShoppingCart className="h-4 w-4" />
            Abrir Caja POS
          </button>
        </div>
      </div>

      {/* Empty Catalog Demo CTA */}
      {products.length === 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                ¿Quieres probar Kiosco VPOS con datos reales de inmediato?
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-xl">
                Carga un catálogo completo de Bodega / Licorería con 16 productos, precios al mayor, clientes con fiados y ventas de los últimos 7 días.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={handleLoadDemo}
            className="btn-emerald shrink-0"
          >
            <Sparkles className="h-4 w-4" />
            {seeding ? 'Cargando...' : 'Cargar catálogo de ejemplo para Bodega/Licorería'}
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Ventas del Día */}
        <div className="card p-5 transition hover:border-indigo-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Ventas del Día
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <DollarSign className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-slate-900">
              {formatCurrency(metrics.salesTodayTotal, currency)}
            </p>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span className="text-slate-500">
                {metrics.salesTodayCount}{' '}
                {metrics.salesTodayCount === 1 ? 'venta hoy' : 'ventas hoy'}
              </span>
              {secondarySalesToday && (
                <span className="font-semibold text-indigo-600">{secondarySalesToday}</span>
              )}
            </div>
          </div>
        </div>

        {/* KPI 2: Ganancia Neta Estimada */}
        <div className="card p-5 transition hover:border-emerald-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Ganancia Neta Estimada
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-emerald-600">
              {formatCurrency(metrics.profitToday, currency)}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                <ArrowUpRight className="h-3 w-3" />
                {metrics.profitMarginPct}% margen
              </span>
              <span className="text-slate-400">Venta − Costo</span>
            </div>
          </div>
        </div>

        {/* KPI 3: Total de Productos */}
        <div className="card p-5 transition hover:border-sky-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total de Productos
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Package className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-extrabold text-slate-900">{metrics.totalProducts}</p>
            <p className="mt-1 text-xs text-slate-500">
              Valor en costo:{' '}
              <span className="font-semibold text-slate-700">
                {formatCurrency(metrics.inventoryCostValue, currency)}
              </span>
            </p>
          </div>
        </div>

        {/* KPI 4: Alertas de Stock Bajo */}
        <button
          type="button"
          onClick={() => navigate('/catalogo?stock=low')}
          className="card p-5 text-left transition hover:border-amber-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Alertas de Stock Bajo
            </span>
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                metrics.lowStockProducts.length > 0
                  ? 'bg-amber-50 text-amber-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3">
            <p
              className={`text-2xl font-extrabold ${
                metrics.lowStockProducts.length > 0 ? 'text-amber-600' : 'text-emerald-600'
              }`}
            >
              {metrics.lowStockProducts.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.lowStockProducts.length > 0
                ? 'Requieren reposición inmediata'
                : 'Todo el inventario está saludable'}
            </p>
          </div>
        </button>
      </div>

      {/* Main Content Grid: Chart + Low Stock Quick Restock */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 7-Day Sales Chart */}
        <div className="card p-6 lg:col-span-2 flex flex-col">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-indigo-600" />
                Ventas y Ganancia — Últimos 7 días
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Comparativa diaria de ingresos brutos vs ganancia estimada
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  chartType === 'bar'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Barras
              </button>
              <button
                type="button"
                onClick={() => setChartType('area')}
                className={`rounded-md px-3 py-1.5 font-semibold transition ${
                  chartType === 'area'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Líneas
              </button>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <BarChart data={last7DaysData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${currency}${v}`}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      formatCurrency(value, currency),
                      name === 'ventas' ? 'Ventas' : 'Ganancia Neta',
                    ]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.1)',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="ventas" fill="#4F46E5" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="ganancia" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              ) : (
                <AreaChart data={last7DaysData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ventasGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4F46E5" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#4F46E5" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gananciaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 12, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${currency}${v}`}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      formatCurrency(value, currency),
                      name === 'ventas' ? 'Ventas' : 'Ganancia Neta',
                    ]}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.1)',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="ventas"
                    stroke="#4F46E5"
                    strokeWidth={2.5}
                    fill="url(#ventasGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="ganancia"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    fill="url(#gananciaGrad)"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="mt-3 flex items-center justify-center gap-6 text-xs text-slate-600">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
              Ventas Brutas
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Ganancia Neta Estimada
            </span>
          </div>
        </div>

        {/* Low Stock Quick Restock List */}
        <div className="card p-6 flex flex-col">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Productos por agotarse</h2>
              <p className="text-xs text-slate-500 mt-0.5">Stock igual o inferior al mínimo</p>
            </div>
            {metrics.lowStockProducts.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                {metrics.lowStockProducts.length}
              </span>
            )}
          </div>

          {metrics.lowStockProducts.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl bg-slate-50 p-6 text-center">
              <Package className="h-9 w-9 text-emerald-500 mb-2" />
              <p className="text-sm font-semibold text-slate-800">¡Inventario al día!</p>
              <p className="text-xs text-slate-500 mt-1">
                Ningún producto se encuentra por debajo del stock mínimo.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 overflow-y-auto max-h-[310px] pr-1">
              {metrics.lowStockProducts.slice(0, 8).map((prod) => {
                const isOut = prod.current_stock <= 0;
                return (
                  <div
                    key={prod.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:border-slate-200 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-800">{prod.name}</p>
                      <div className="mt-0.5 flex items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-bold ${
                            isOut
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isOut ? 'Agotado' : formatStock(prod.current_stock, prod.unit_type)}
                        </span>
                        <span className="text-slate-400">
                          Mín: {formatStock(prod.min_stock, prod.unit_type)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setRestockProduct(prod)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition shadow-xs"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Reponer
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Sales */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Últimas Ventas</h2>
            <p className="text-xs text-slate-500">Haz clic en cualquier ticket para reimprimir o enviar por WhatsApp</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/ventas')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Ver historial completo →
          </button>
        </div>

        {sales.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Aún no se han registrado ventas. Abre el Punto de Venta para realizar tu primera venta.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3">Ticket</th>
                  <th className="px-6 py-3">Fecha</th>
                  <th className="px-6 py-3">Cliente</th>
                  <th className="px-6 py-3">Método</th>
                  <th className="px-6 py-3 text-right">Total</th>
                  <th className="px-6 py-3 text-right">Comprobante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.slice(0, 6).map((sale) => {
                  const cust = customers.find((c) => c.id === sale.customer_id);
                  return (
                    <tr key={sale.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-6 py-3.5 font-mono text-xs font-bold text-slate-800">
                        {sale.sale_number}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-500">
                        {formatDateTime(sale.created_at)}
                      </td>
                      <td className="px-6 py-3.5 text-xs font-medium text-slate-700">
                        {cust ? cust.name : 'Cliente General'}
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            sale.payment_method === 'credit'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {PAYMENT_METHOD_LABELS[sale.payment_method]}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <p className="font-bold text-slate-900">
                          {formatCurrency(sale.total, currency)}
                        </p>
                        {sale.local_total && sale.local_total > 0 && (
                          <p className="text-[10px] font-semibold text-slate-500">
                            {formatCurrency(
                              sale.local_total,
                              sale.local_currency_symbol || getLocalCurrencySymbol(store)
                            )}
                            {sale.applied_rate_type && sale.applied_exchange_rate
                              ? ` · ${RATE_TYPE_SHORT[sale.applied_rate_type]} ${formatRateNumber(
                                  sale.applied_exchange_rate
                                )}`
                              : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSale(sale)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Receipt className="h-3.5 w-3.5 text-indigo-600" />
                          Ticket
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

      {/* Modals */}
      <InventoryAdjustModal
        product={restockProduct}
        defaultType="purchase"
        onClose={() => setRestockProduct(null)}
      />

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
