import { useMemo, useState } from 'react';
import { Receipt, Search, ShoppingBag, TrendingUp } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ReceiptModal } from '@/components/ReceiptModal';
import { TableSkeleton } from '@/components/Skeleton';
import { PaymentMethod, Sale } from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  PAYMENT_METHOD_LABELS,
  roundMoney,
} from '@/utils/format';

export function SalesHistoryPage() {
  const { store, sales, customers, dataLoading } = useApp();
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const currency = store?.currency_symbol || '$';

  const customerMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of customers) map.set(c.id, c.name);
    return map;
  }, [customers]);

  const filteredSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      if (methodFilter !== 'all' && s.payment_method !== methodFilter) return false;
      if (q) {
        const custName = (s.customer_id ? customerMap.get(s.customer_id) : 'cliente general') || '';
        return (
          s.sale_number.toLowerCase().includes(q) ||
          custName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sales, search, methodFilter, customerMap]);

  const totals = useMemo(() => {
    const revenue = roundMoney(filteredSales.reduce((acc, s) => acc + s.total, 0));
    let profit = 0;
    for (const s of filteredSales) {
      const cost = (s.items || []).reduce((acc, it) => acc + it.unit_cost * it.quantity, 0);
      profit += s.total - cost;
    }
    return { revenue, profit: roundMoney(profit) };
  }, [filteredSales]);

  if (dataLoading) return <TableSkeleton rows={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Historial de Ventas
          </h1>
          <p className="text-sm text-slate-500">
            Consulta tickets emitidos, reimprime comprobantes o reenvía resúmenes por WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="card px-4 py-2.5 flex items-center gap-2.5">
            <ShoppingBag className="h-4 w-4 text-indigo-600" />
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-400">Facturado</p>
              <p className="text-sm font-extrabold text-slate-900">
                {formatCurrency(totals.revenue, currency)}
              </p>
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

        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
          className="input-field py-2 text-xs w-auto min-w-[190px]"
        >
          <option value="all">Todos los métodos de pago</option>
          <option value="cash">Efectivo</option>
          <option value="transfer">Transferencia / Pago Móvil</option>
          <option value="card">Punto de Venta / Tarjeta</option>
          <option value="credit">Crédito / Fiado</option>
        </select>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {filteredSales.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No se encontraron ventas registradas.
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
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            sale.payment_method === 'credit'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {PAYMENT_METHOD_LABELS[sale.payment_method]}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right text-xs font-semibold text-emerald-600">
                        +{formatCurrency(saleProfit, currency)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-extrabold text-slate-900">
                        {formatCurrency(sale.total, currency)}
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
