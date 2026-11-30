import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store as StoreIcon,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import {
  fetchAdminSubscriptionsData,
  reviewSubscriptionPaymentAdmin,
} from '@/lib/dataService';
import { TableSkeleton } from '@/components/Skeleton';
import { AdminPaymentRecord, AdminStoreSummary } from '@/types/database';
import { formatCurrency, formatDateTime } from '@/utils/format';
import {
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_STATUS_LABELS,
  SUBSCRIPTION_PAYMENT_TYPE_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
} from '@/utils/subscription';

export function AdminSubscriptionsPage() {
  const { isSuperAdmin, isDemoMode, refreshData } = useApp();

  const [stores, setStores] = useState<AdminStoreSummary[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [paymentTab, setPaymentTab] = useState<'pending' | 'all'>('pending');
  const [storeSearch, setStoreSearch] = useState('');

  // Receipt Preview Lightbox
  const [previewReceipt, setPreviewReceipt] = useState<AdminPaymentRecord | null>(null);

  // Reject Modal state
  const [rejectTarget, setRejectTarget] = useState<AdminPaymentRecord | null>(null);
  const [rejectNotes, setRejectNotes] = useState('');
  const [suspendOnReject, setSuspendOnReject] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const loadAdminData = useCallback(
    async (silent = false) => {
      if (!isSuperAdmin) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetchAdminSubscriptionsData(isDemoMode);
        setStores(res.stores);
        setPayments(res.payments);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el panel de administración SaaS.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isSuperAdmin, isDemoMode]
  );

  useEffect(() => {
    void loadAdminData(false);
  }, [loadAdminData]);

  const kpis = useMemo(() => {
    const nowMs = Date.now();
    const totalStores = stores.length;
    const trialStores = stores.filter(
      (s) => s.subscription_status === 'trial_pending' || s.subscription_status === 'trial_active'
    ).length;
    const activeStores = stores.filter((s) => {
      if (s.subscription_status !== 'active') return false;
      if (!s.subscription_expires_at) return true;
      return new Date(s.subscription_expires_at).getTime() >= nowMs;
    }).length;
    const pendingPayments = payments.filter((p) => p.status === 'pending').length;
    return { totalStores, trialStores, activeStores, pendingPayments };
  }, [stores, payments]);

  const visiblePayments = useMemo(() => {
    if (paymentTab === 'pending') {
      return payments.filter((p) => p.status === 'pending');
    }
    return payments;
  }, [payments, paymentTab]);

  const filteredStores = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.owner_email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
    );
  }, [stores, storeSearch]);

  if (!isSuperAdmin) {
    return <Navigate to="/" replace />;
  }

  const handleApprove = async (payment: AdminPaymentRecord) => {
    const daysToAdd = payment.payment_type === 'trial_1bs' ? 60 : 30;
    const label =
      payment.payment_type === 'trial_1bs'
        ? `¿Aprobar pago de prueba (+60 días / 2 meses) para "${payment.store_name}"?`
        : `¿Aprobar mensualidad (+30 días y estado Plan Activo) para "${payment.store_name}"?`;

    if (!window.confirm(label)) return;

    setActionLoadingId(payment.id);
    try {
      await reviewSubscriptionPaymentAdmin(
        {
          paymentId: payment.id,
          newStatus: 'approved',
          daysToAdd,
        },
        isDemoMode
      );
      toast.success(
        `Pago aprobado para ${payment.store_name} (+${daysToAdd} días aplicados).`
      );
      await Promise.all([loadAdminData(true), refreshData()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error aprobando pago');
    } finally {
      setActionLoadingId(null);
    }
  };

  const openRejectModal = (payment: AdminPaymentRecord) => {
    setRejectTarget(payment);
    setRejectNotes('');
    setSuspendOnReject(false);
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    if (!rejectNotes.trim()) {
      toast.error('Escribe un motivo breve para el rechazo.');
      return;
    }

    setActionLoadingId(rejectTarget.id);
    try {
      await reviewSubscriptionPaymentAdmin(
        {
          paymentId: rejectTarget.id,
          newStatus: 'rejected',
          daysToAdd: 0,
          notes: rejectNotes.trim(),
          suspendStore: suspendOnReject,
        },
        isDemoMode
      );
      toast.success(
        suspendOnReject
          ? `Pago rechazado y comercio "${rejectTarget.store_name}" suspendido.`
          : `Pago rechazado para "${rejectTarget.store_name}".`
      );
      setRejectTarget(null);
      await Promise.all([loadAdminData(true), refreshData()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error rechazando pago');
    } finally {
      setActionLoadingId(null);
    }
  };

  const renderStoreStatusBadge = (s: AdminStoreSummary) => {
    const isExpired =
      s.subscription_expires_at &&
      new Date(s.subscription_expires_at).getTime() < Date.now() &&
      s.subscription_status !== 'suspended' &&
      s.subscription_status !== 'trial_pending';

    const status = isExpired ? 'expired' : s.subscription_status;
    const styleMap = {
      trial_pending: 'bg-amber-50 text-amber-800 border-amber-200',
      trial_active: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      expired: 'bg-rose-50 text-rose-700 border-rose-200',
      suspended: 'bg-rose-100 text-rose-800 border-rose-300',
    };

    return (
      <span
        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styleMap[status]}`}
      >
        {SUBSCRIPTION_STATUS_LABELS[status]}
      </span>
    );
  };

  if (loading) {
    return <TableSkeleton rows={6} />;
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 mb-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Panel Privado Super Administrador
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Admin SaaS — Suscripciones y Comprobantes
          </h1>
          <p className="text-sm text-slate-500">
            Revisa captures de Pago Móvil / Transferencias, aprueba vigencias y controla el directorio de comercios.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadAdminData(true)}
          className="btn-secondary self-start"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Actualizando...' : 'Refrescar'}
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Comercios Registrados
            </span>
            <StoreIcon className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{kpis.totalStores}</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              En Prueba
            </span>
            <Clock className="h-5 w-5 text-sky-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-sky-700">{kpis.trialStores}</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Plan Activo
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-600">{kpis.activeStores}</p>
        </div>

        <div
          className={`card p-5 ${
            kpis.pendingPayments > 0 ? 'border-amber-300 bg-amber-50/40' : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
              Pagos Pendientes
            </span>
            <ShieldAlert className="h-5 w-5 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">{kpis.pendingPayments}</p>
        </div>
      </div>

      {/* Pending Receipts Inbox */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Bandeja de Comprobantes de Pago
            </h2>
            <p className="text-xs text-slate-500">
              Verifica la referencia y el capture antes de aprobar o rechazar.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPaymentTab('pending')}
              className={`rounded-lg px-3 py-1.5 transition ${
                paymentTab === 'pending'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pendientes ({kpis.pendingPayments})
            </button>
            <button
              type="button"
              onClick={() => setPaymentTab('all')}
              className={`rounded-lg px-3 py-1.5 transition ${
                paymentTab === 'all'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos ({payments.length})
            </button>
          </div>
        </div>

        {visiblePayments.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            {paymentTab === 'pending'
              ? '¡Excelente! No hay comprobantes pendientes por verificar.'
              : 'Aún no hay reportes de pago registrados en la plataforma.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visiblePayments.map((pay) => {
              const busy = actionLoadingId === pay.id;
              return (
                <div
                  key={pay.id}
                  className="p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between hover:bg-slate-50/60 transition"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    {/* Expandable Receipt Thumbnail */}
                    <button
                      type="button"
                      onClick={() => setPreviewReceipt(pay)}
                      className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                      title="Ampliar comprobante"
                    >
                      <img
                        src={pay.receipt_url}
                        alt={`Ref ${pay.reference_number}`}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-slate-900/40 opacity-0 group-hover:opacity-100 transition text-white">
                        <Eye className="h-5 w-5" />
                      </span>
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold text-slate-900">{pay.store_name}</p>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                            pay.payment_type === 'trial_1bs'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {SUBSCRIPTION_PAYMENT_TYPE_LABELS[pay.payment_type]}
                        </span>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                            pay.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : pay.status === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {SUBSCRIPTION_PAYMENT_STATUS_LABELS[pay.status]}
                        </span>
                      </div>

                      <p className="text-xs text-slate-500">{pay.owner_email}</p>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs pt-0.5">
                        <span>
                          <span className="text-slate-400">Ref:</span>{' '}
                          <strong className="font-mono text-slate-900">
                            {pay.reference_number}
                          </strong>
                        </span>
                        <span>
                          <span className="text-slate-400">Método:</span>{' '}
                          <strong className="text-slate-700">
                            {SUBSCRIPTION_PAYMENT_METHOD_LABELS[pay.payment_method]}
                          </strong>
                        </span>
                        {pay.amount_ves > 0 && (
                          <span className="font-extrabold text-indigo-700">
                            {formatCurrency(pay.amount_ves, 'Bs.')}
                          </span>
                        )}
                        {pay.amount_usd > 0 && (
                          <span className="font-extrabold text-emerald-700">
                            {formatCurrency(pay.amount_usd, '$')}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {formatDateTime(pay.created_at)}
                        </span>
                      </div>

                      {pay.admin_notes && (
                        <p className="text-[11px] text-rose-600 font-medium">
                          Nota admin: {pay.admin_notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewReceipt(pay)}
                      className="btn-secondary py-2 px-3 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Ver Capture
                    </button>

                    {pay.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprove(pay)}
                          className="btn-emerald py-2 px-3.5 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {busy
                            ? 'Procesando...'
                            : pay.payment_type === 'trial_1bs'
                            ? 'Aprobar (+60d)'
                            : 'Aprobar (+30d)'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => openRejectModal(pay)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Rechazar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Directory of All Registered Stores */}
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Directorio de Comercios</h2>
            <p className="text-xs text-slate-500">
              Todos los negocios registrados, su estado actual y fecha de vencimiento.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={storeSearch}
              onChange={(e) => setStoreSearch(e.target.value)}
              placeholder="Buscar comercio o correo..."
              className="input-field py-2 pl-9 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Comercio</th>
                <th className="px-4 py-3">Dueño</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Vencimiento</th>
                <th className="px-5 py-3 text-right">Registro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStores.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <p className="font-bold text-slate-900 text-xs">{st.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {st.phone || st.tax_id || 'Sin contacto'}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600">{st.owner_email}</td>
                  <td className="px-4 py-3.5 text-xs font-semibold text-slate-700 capitalize">
                    {st.subscription_plan}
                  </td>
                  <td className="px-4 py-3.5">{renderStoreStatusBadge(st)}</td>
                  <td className="px-4 py-3.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {st.subscription_expires_at ? formatDateTime(st.subscription_expires_at) : '—'}
                  </td>
                  <td className="px-5 py-3.5 text-right text-xs text-slate-400 whitespace-nowrap">
                    {formatDateTime(st.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Receipt Lightbox Modal */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-xs"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-2xl bg-white p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {previewReceipt.store_name} — Ref. {previewReceipt.reference_number}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewReceipt.owner_email} ·{' '}
                  {previewReceipt.amount_ves > 0
                    ? formatCurrency(previewReceipt.amount_ves, 'Bs.')
                    : formatCurrency(previewReceipt.amount_usd, '$')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={previewReceipt.receipt_url}
              alt="Comprobante de pago"
              className="max-h-[70vh] w-full rounded-xl object-contain bg-slate-100"
            />
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Rechazar Comprobante</h3>
                <p className="text-xs text-slate-500">
                  {rejectTarget.store_name} · Ref. {rejectTarget.reference_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Motivo del rechazo (visible para el comercio) *
                </label>
                <textarea
                  rows={3}
                  autoFocus
                  value={rejectNotes}
                  onChange={(e) => setRejectNotes(e.target.value)}
                  placeholder="Ej. Referencia no encontrada en el banco / Monto incompleto / Capture ilegible..."
                  className="input-field resize-none"
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={suspendOnReject}
                  onChange={(e) => setSuspendOnReject(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                />
                <div className="text-xs">
                  <p className="font-bold text-rose-800">Suspender este comercio</p>
                  <p className="text-[11px] text-rose-700/80">
                    Marca esta opción si el comprobante es fraudulento para bloquear la Caja POS de inmediato.
                  </p>
                </div>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={actionLoadingId === rejectTarget.id}
                  onClick={handleConfirmReject}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 transition"
                >
                  <XCircle className="h-4 w-4" />
                  Confirmar Rechazo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
