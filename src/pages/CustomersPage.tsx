import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  CheckCircle2,
  DollarSign,
  Edit3,
  History,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { TableSkeleton } from '@/components/Skeleton';
import { Customer, RateType } from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  formatLocalAmount,
  formatRateNumber,
  getLocalCurrencySymbol,
  getStoreRate,
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_SHORT,
  roundMoney,
} from '@/utils/format';

export function CustomersPage() {
  const {
    store,
    customers,
    sales,
    customerPayments,
    dataLoading,
    addCustomer,
    editCustomer,
    removeCustomer,
    recordCustomerPayment,
  } = useApp();

  const [search, setSearch] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'debt' | 'clear'>('all');

  // Create/Edit Customer Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cTaxId, setCTaxId] = useState('');
  const [cCreditLimit, setCCreditLimit] = useState('100');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // Payment / Abono Modal
  const [payingCustomer, setPayingCustomer] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'transfer' | 'card'>('cash');
  const [payRateType, setPayRateType] = useState<RateType>(store?.default_pos_rate_type || 'bcv');
  const [payNotes, setPayNotes] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // History Modal
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  const currency = store?.currency_symbol || '$';
  const localSymbol = getLocalCurrencySymbol(store);
  const bcvRate = getStoreRate(store, 'bcv');
  const usdtRate = getStoreRate(store, 'usdt');

  const summary = useMemo(() => {
    const debtors = customers.filter((c) => c.current_debt > 0);
    const totalReceivable = roundMoney(debtors.reduce((acc, c) => acc + c.current_debt, 0));
    return {
      totalCustomers: customers.length,
      debtorsCount: debtors.length,
      totalReceivable,
    };
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (debtFilter === 'debt' && c.current_debt <= 0) return false;
      if (debtFilter === 'clear' && c.current_debt > 0) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.tax_id || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [customers, search, debtFilter]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setCName('');
    setCPhone('');
    setCTaxId('');
    setCCreditLimit('100');
    setFormOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setCName(c.name);
    setCPhone(c.phone || '');
    setCTaxId(c.tax_id || '');
    setCCreditLimit(String(c.credit_limit));
    setFormOpen(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) {
      toast.error('El nombre del cliente es obligatorio.');
      return;
    }
    setSavingCustomer(true);
    try {
      const creditLimitNum = Math.max(0, parseFloat(cCreditLimit) || 0);
      if (editingCustomer) {
        await editCustomer(editingCustomer.id, {
          name: cName.trim(),
          phone: cPhone.trim(),
          tax_id: cTaxId.trim(),
          credit_limit: roundMoney(creditLimitNum),
        });
        toast.success('Datos del cliente actualizados.');
      } else {
        await addCustomer({
          name: cName.trim(),
          phone: cPhone.trim(),
          tax_id: cTaxId.trim(),
          credit_limit: roundMoney(creditLimitNum),
          current_debt: 0,
        });
        toast.success('Cliente registrado correctamente.');
      }
      setFormOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error guardando cliente');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (c: Customer) => {
    if (c.current_debt > 0) {
      toast.error('No puedes eliminar un cliente con deuda pendiente. Registra el pago primero.');
      return;
    }
    if (!window.confirm(`¿Eliminar al cliente "${c.name}"?`)) return;
    try {
      await removeCustomer(c.id);
      toast.success('Cliente eliminado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al eliminar cliente');
    }
  };

  const openPaymentModal = (c: Customer) => {
    setPayingCustomer(c);
    setPayAmount(c.current_debt.toFixed(2));
    setPayMethod('cash');
    setPayRateType(store?.default_pos_rate_type || 'bcv');
    setPayNotes('');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingCustomer) return;
    const amt = parseFloat(payAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      toast.error('Ingresa un monto de abono válido mayor a 0.');
      return;
    }
    if (amt > payingCustomer.current_debt + 0.001) {
      toast.error('El abono no puede superar la deuda actual del cliente.');
      return;
    }
    setSavingPayment(true);
    try {
      const selectedRate = payRateType === 'usdt' ? usdtRate : bcvRate;
      const rateNoteSuffix =
        selectedRate > 0
          ? `Tasa ${RATE_TYPE_SHORT[payRateType]}: ${localSymbol} ${formatRateNumber(selectedRate)} (${formatCurrency(
              roundMoney(amt * selectedRate),
              localSymbol
            )})`
          : '';
      const combinedNotes = [payNotes.trim(), rateNoteSuffix].filter(Boolean).join(' · ');

      await recordCustomerPayment(payingCustomer, amt, payMethod, combinedNotes);
      toast.success(`Abono de ${formatCurrency(amt, currency)} registrado.`);
      setPayingCustomer(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error registrando abono');
    } finally {
      setSavingPayment(false);
    }
  };

  // Chronological timeline for a specific customer
  const customerTimeline = useMemo(() => {
    if (!historyCustomer) return [];
    const creditSales = sales
      .filter((s) => s.customer_id === historyCustomer.id && s.payment_method === 'credit')
      .map((s) => ({
        id: `sale-${s.id}`,
        kind: 'charge' as const,
        date: s.created_at,
        amount: s.total,
        title: `Compra a Crédito (${s.sale_number})`,
        subtitle: `${(s.items || []).length} productos`,
      }));

    const payments = customerPayments
      .filter((p) => p.customer_id === historyCustomer.id)
      .map((p) => ({
        id: `pay-${p.id}`,
        kind: 'payment' as const,
        date: p.created_at,
        amount: p.amount,
        title: `Abono (${PAYMENT_METHOD_LABELS[p.payment_method]})`,
        subtitle: p.notes || `Saldo restante: ${formatCurrency(p.new_debt, currency)}`,
      }));

    return [...creditSales, ...payments].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [historyCustomer, sales, customerPayments, currency]);

  if (dataLoading) return <TableSkeleton rows={5} />;

  const totalReceivableBcv = formatLocalAmount(summary.totalReceivable, bcvRate, localSymbol);
  const totalReceivableUsdt = formatLocalAmount(summary.totalReceivable, usdtRate, localSymbol);
  const payAmountNum = parseFloat(payAmount) || 0;
  const activePayRate = payRateType === 'usdt' ? (usdtRate > 0 ? usdtRate : bcvRate) : (bcvRate > 0 ? bcvRate : usdtRate);
  const payLocalEquivalent = formatLocalAmount(payAmountNum, activePayRate, localSymbol);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Clientes y Control de Fiados
          </h1>
          <p className="text-sm text-slate-500">
            Administra límites de crédito, cuentas por cobrar y registra abonos en segundos.
          </p>
        </div>

        <button type="button" onClick={openCreateModal} className="btn-primary">
          <UserPlus className="h-4 w-4" />
          Nuevo Cliente
        </button>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Clientes
            </span>
            <Users className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{summary.totalCustomers}</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Clientes con Deuda
            </span>
            <AlertCircle className="h-5 w-5 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-amber-600">{summary.debtorsCount}</p>
        </div>

        <div className="card p-5 border-rose-100 bg-rose-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
              Total por Cobrar (Fiados)
            </span>
            <Wallet className="h-5 w-5 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-rose-600">
            {formatCurrency(summary.totalReceivable, currency)}
          </p>
          {(totalReceivableBcv || totalReceivableUsdt) && (
            <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] font-semibold">
              {totalReceivableBcv && (
                <span className="text-indigo-600">BCV: {totalReceivableBcv}</span>
              )}
              {totalReceivableUsdt && (
                <span className="text-emerald-700">USDT: {totalReceivableUsdt}</span>
              )}
            </div>
          )}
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
            placeholder="Buscar cliente por nombre, teléfono o documento..."
            className="input-field pl-10"
          />
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'debt', label: 'Con Deuda' },
            { id: 'clear', label: 'Al Día' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDebtFilter(opt.id as 'all' | 'debt' | 'clear')}
              className={`rounded-lg px-3 py-1.5 transition ${
                debtFilter === opt.id
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Customers List */}
      {filteredCustomers.length === 0 ? (
        <div className="card p-12 text-center flex flex-col items-center">
          <Users className="h-10 w-10 text-slate-300 mb-3" />
          <p className="text-sm font-semibold text-slate-700">No hay clientes para mostrar</p>
          <button type="button" onClick={openCreateModal} className="btn-primary mt-4">
            <Plus className="h-4 w-4" />
            Registrar Primer Cliente
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCustomers.map((c) => {
            const hasDebt = c.current_debt > 0;
            const limitPct =
              c.credit_limit > 0 ? Math.min(100, Math.round((c.current_debt / c.credit_limit) * 100)) : 0;
            const debtBcv = formatLocalAmount(c.current_debt, bcvRate, localSymbol);
            const debtUsdt = formatLocalAmount(c.current_debt, usdtRate, localSymbol);

            return (
              <div
                key={c.id}
                className={`card p-5 flex flex-col justify-between gap-4 transition ${
                  hasDebt ? 'border-rose-200/80' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-bold text-slate-900 truncate">{c.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {c.tax_id || 'Sin documento'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        hasDebt
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {hasDebt ? 'Con Saldo' : 'Al Día'}
                    </span>
                  </div>

                  {c.phone && (
                    <p className="flex items-center gap-1.5 text-xs text-slate-600">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      {c.phone}
                    </p>
                  )}

                  {/* Debt & Credit Limit Box */}
                  <div className="rounded-xl bg-slate-50 border border-slate-100 p-3.5 space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-medium text-slate-500">Saldo Deudor</span>
                      <div className="text-right">
                        <span
                          className={`text-lg font-extrabold ${
                            hasDebt ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {formatCurrency(c.current_debt, currency)}
                        </span>
                        {hasDebt && (debtBcv || debtUsdt) && (
                          <div className="mt-0.5 space-y-0.5 text-[10px] font-semibold">
                            {debtBcv && <p className="text-indigo-600">BCV: {debtBcv}</p>}
                            {debtUsdt && <p className="text-emerald-700">USDT: {debtUsdt}</p>}
                          </div>
                        )}
                      </div>
                    </div>

                    {c.credit_limit > 0 && (
                      <div>
                        <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                          <span>Uso de crédito ({limitPct}%)</span>
                          <span>Límite: {formatCurrency(c.credit_limit, currency)}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full transition-all ${
                              limitPct >= 90
                                ? 'bg-rose-500'
                                : limitPct >= 60
                                ? 'bg-amber-500'
                                : 'bg-indigo-500'
                            }`}
                            style={{ width: `${limitPct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={!hasDebt}
                    onClick={() => openPaymentModal(c)}
                    className="btn-emerald flex-1 py-2 text-xs"
                  >
                    <DollarSign className="h-3.5 w-3.5" />
                    Registrar Abono
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistoryCustomer(c)}
                    title="Ver Historial de Fiados y Abonos"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <History className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(c)}
                    title="Editar Cliente"
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomer(c)}
                    title="Eliminar Cliente"
                    className="rounded-lg border border-slate-200 p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT CUSTOMER MODAL */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {editingCustomer ? 'Editar Cliente' : 'Nuevo Cliente'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomer} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre completo / Razón social *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Ej. María Mendoza"
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    placeholder="+58 412 555 0000"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Documento (CI / RIF / NIT)
                  </label>
                  <input
                    type="text"
                    value={cTaxId}
                    onChange={(e) => setCTaxId(e.target.value)}
                    placeholder="V-18.432.109"
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Límite de Crédito ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cCreditLimit}
                  onChange={(e) => setCCreditLimit(e.target.value)}
                  className="input-field font-semibold"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Coloca 0 si no deseas restringir un tope de crédito.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="btn-secondary">
                  Cancelar
                </button>
                <button type="submit" disabled={savingCustomer} className="btn-primary">
                  {savingCustomer ? 'Guardando...' : 'Guardar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECORD PAYMENT / ABONO MODAL */}
      {payingCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Registrar Abono / Pago</h3>
                <p className="text-xs text-slate-500">{payingCustomer.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayingCustomer(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="p-5 space-y-4">
              <div className="rounded-xl bg-rose-50 border border-rose-100 p-3.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-700">Deuda Actual</span>
                <span className="text-lg font-extrabold text-rose-700">
                  {formatCurrency(payingCustomer.current_debt, currency)}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Monto a Abonar ({currency}) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayAmount(payingCustomer.current_debt.toFixed(2))}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-700"
                  >
                    Saldar todo
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payingCustomer.current_debt}
                  required
                  autoFocus
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="input-field text-lg font-extrabold text-emerald-700"
                />
                {(bcvRate > 0 || usdtRate > 0) && (
                  <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600">
                        Tasa de referencia para cobro:
                      </span>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                        <button
                          type="button"
                          disabled={bcvRate <= 0}
                          onClick={() => setPayRateType('bcv')}
                          className={`rounded-md px-2 py-0.5 disabled:opacity-40 ${
                            payRateType === 'bcv'
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-600'
                          }`}
                        >
                          BCV
                        </button>
                        <button
                          type="button"
                          disabled={usdtRate <= 0}
                          onClick={() => setPayRateType('usdt')}
                          className={`rounded-md px-2 py-0.5 disabled:opacity-40 ${
                            payRateType === 'usdt'
                              ? 'bg-emerald-600 text-white'
                              : 'text-slate-600'
                          }`}
                        >
                          USDT
                        </button>
                      </div>
                    </div>
                    {payLocalEquivalent && (
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          Equivalente ({RATE_TYPE_SHORT[payRateType]} {formatRateNumber(activePayRate)}):
                        </span>
                        <span className="font-extrabold text-indigo-700">
                          {payLocalEquivalent}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Método de Pago
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'cash' as const, label: 'Efectivo' },
                    { id: 'transfer' as const, label: 'Transf. / PM' },
                    { id: 'card' as const, label: 'Tarjeta' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPayMethod(m.id)}
                      className={`rounded-lg border py-2 text-xs font-bold transition ${
                        payMethod === m.id
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Referencia / Nota
                </label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Ej. Pago Móvil ref. 482910"
                  className="input-field"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayingCustomer(null)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={savingPayment} className="btn-emerald">
                  <CheckCircle2 className="h-4 w-4" />
                  {savingPayment ? 'Guardando...' : 'Confirmar Abono'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOMER TRANSACTION HISTORY MODAL */}
      {historyCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Historial de Cuenta — {historyCustomer.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Saldo actual:{' '}
                  <strong className="text-rose-600">
                    {formatCurrency(historyCustomer.current_debt, currency)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-5">
              {customerTimeline.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Este cliente aún no registra movimientos de crédito ni abonos.
                </p>
              ) : (
                <div className="space-y-3">
                  {customerTimeline.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                            entry.kind === 'payment'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          <ArrowDownLeft
                            className={`h-4 w-4 ${entry.kind === 'charge' ? 'rotate-180' : ''}`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate">{entry.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">{entry.subtitle}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {formatDateTime(entry.date)}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-sm font-extrabold ${
                          entry.kind === 'payment' ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {entry.kind === 'payment' ? '-' : '+'}
                        {formatCurrency(entry.amount, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="btn-secondary"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
