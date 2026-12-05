import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  Edit3,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Store as StoreIcon,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import {
  fetchAdminSellersReport,
  fetchAdminSubscriptionsData,
  markSellerCommissionsPaidAdmin,
  reviewSubscriptionPaymentAdmin,
  updateSellerAdmin,
} from '@/lib/dataService';
import { TableSkeleton } from '@/components/Skeleton';
import {
  AdminPaymentRecord,
  AdminSellerReportItem,
  AdminStoreSummary,
} from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  formatRateNumber,
  getStoreRate,
  roundMoney,
} from '@/utils/format';
import {
  getBankLabel,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_STATUS_LABELS,
  SUBSCRIPTION_PAYMENT_TYPE_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
} from '@/utils/subscription';

export function AdminSubscriptionsPage() {
  const { store, isSuperAdmin, isDemoMode, refreshData } = useApp();

  const [mainTab, setMainTab] = useState<'subscriptions' | 'sellers'>('subscriptions');
  const [stores, setStores] = useState<AdminStoreSummary[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRecord[]>([]);
  const [sellersReport, setSellersReport] = useState<AdminSellerReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Subscriptions tab filters
  const [paymentTab, setPaymentTab] = useState<'pending' | 'all'>('pending');
  const [storeSearch, setStoreSearch] = useState('');

  // Sellers tab filters & modals
  const [sellerSearch, setSellerSearch] = useState('');
  const [copiedSellerId, setCopiedSellerId] = useState<string | null>(null);
  const [editSellerTarget, setEditSellerTarget] = useState<AdminSellerReportItem | null>(null);
  const [editSellerRate, setEditSellerRate] = useState('25');
  const [editSellerActive, setEditSellerActive] = useState(true);
  const [payoutTarget, setPayoutTarget] = useState<AdminSellerReportItem | null>(null);
  const [payoutRef, setPayoutRef] = useState('');
  const [sellerActionBusy, setSellerActionBusy] = useState(false);

  // Receipt Preview Lightbox
  const [previewReceipt, setPreviewReceipt] = useState<AdminPaymentRecord | null>(null);

  // Reject Modal state
  const [rejectTarget, setRejectTarget] = useState<AdminPaymentRecord | null>(null);
  const [rejectNotes, setRejectNotes] = useState('');
  const [suspendOnReject, setSuspendOnReject] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const bcvRate = getStoreRate(store, 'bcv');

  const loadAdminData = useCallback(
    async (silent = false) => {
      if (!isSuperAdmin) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const [subsRes, sellersRes] = await Promise.all([
          fetchAdminSubscriptionsData(isDemoMode),
          fetchAdminSellersReport(isDemoMode).catch(() => [] as AdminSellerReportItem[]),
        ]);
        setStores(subsRes.stores);
        setPayments(subsRes.payments);
        setSellersReport(sellersRes);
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

  const sellerKpis = useMemo(() => {
    const totalSellers = sellersReport.length;
    const totalReferred = sellersReport.reduce((acc, s) => acc + s.referred_stores_count, 0);
    const totalPendingUsd = roundMoney(
      sellersReport.reduce((acc, s) => acc + s.pending_commission_usd, 0)
    );
    const totalPaidUsd = roundMoney(
      sellersReport.reduce((acc, s) => acc + s.paid_commission_usd, 0)
    );
    return { totalSellers, totalReferred, totalPendingUsd, totalPaidUsd };
  }, [sellersReport]);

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

  const filteredSellers = useMemo(() => {
    const q = sellerSearch.trim().toLowerCase();
    if (!q) return sellersReport;
    return sellersReport.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.referral_code.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
    );
  }, [sellersReport, sellerSearch]);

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

  const handleCopySellerPagoMovil = async (seller: AdminSellerReportItem) => {
    const cleanCedula = seller.cedula_rif.replace(/[^\d]/g, '') || seller.cedula_rif;
    const cleanPhone = seller.phone.replace(/[^\d]/g, '') || seller.phone;
    const text = `${seller.bank_code} ${cleanCedula} ${cleanPhone}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSellerId(seller.id);
      toast.success(`Pago Móvil de ${seller.full_name} copiado: ${text}`);
      window.setTimeout(() => setCopiedSellerId(null), 2500);
    } catch {
      toast.info(text);
    }
  };

  const openEditSellerModal = (seller: AdminSellerReportItem) => {
    setEditSellerTarget(seller);
    setEditSellerRate(String(seller.commission_rate));
    setEditSellerActive(seller.is_active);
  };

  const handleConfirmEditSeller = async () => {
    if (!editSellerTarget) return;
    const parsedRate = parseFloat(editSellerRate.replace(',', '.'));
    if (Number.isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100) {
      toast.error('Ingresa un porcentaje de comisión válido entre 0 y 100.');
      return;
    }

    setSellerActionBusy(true);
    try {
      await updateSellerAdmin(editSellerTarget.id, parsedRate, editSellerActive, isDemoMode);
      toast.success(`Vendedor ${editSellerTarget.full_name} actualizado.`);
      setEditSellerTarget(null);
      await loadAdminData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error actualizando vendedor');
    } finally {
      setSellerActionBusy(false);
    }
  };

  const openPayoutModal = (seller: AdminSellerReportItem) => {
    setPayoutTarget(seller);
    setPayoutRef('');
  };

  const handleConfirmPayout = async () => {
    if (!payoutTarget) return;
    if (payoutRef.trim().length < 3) {
      toast.error('Ingresa el número de referencia del Pago Móvil enviado.');
      return;
    }

    setSellerActionBusy(true);
    try {
      const res = await markSellerCommissionsPaidAdmin(
        payoutTarget.id,
        payoutRef.trim(),
        isDemoMode
      );
      toast.success(
        `Liquidación completada para ${payoutTarget.full_name}: ${formatCurrency(
          res.totalPaidUsd,
          '$'
        )} (${res.updatedCount} comisiones marcadas como pagadas).`
      );
      setPayoutTarget(null);
      await loadAdminData(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error liquidando comisiones');
    } finally {
      setSellerActionBusy(false);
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
        <div className="flex items-start gap-3">
          <img
            src="/brand/logo.png"
            alt="Kiosco VPOS"
            className="h-11 w-11 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-xs shrink-0 mt-0.5"
          />
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-[11px] font-bold text-teal-700 mb-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              Panel Privado Super Administrador · Kiosco VPOS
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Admin SaaS Kiosco VPOS — Suscripciones y Vendedores
            </h1>
            <p className="text-sm text-slate-500">
              Aprueba suscripciones, gestiona comercios registrados y liquida comisiones a tu red de vendedores.
            </p>
          </div>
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

      {/* Main Section Switcher Tabs */}
      <div className="inline-flex flex-wrap rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs gap-1">
        <button
          type="button"
          onClick={() => setMainTab('subscriptions')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            mainTab === 'subscriptions'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <CreditCard className="h-4 w-4" />
          Suscripciones y Comprobantes
          {kpis.pendingPayments > 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                mainTab === 'subscriptions'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {kpis.pendingPayments}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMainTab('sellers')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
            mainTab === 'sellers'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Award className="h-4 w-4" />
          Vendedores y Comisiones
          {sellerKpis.totalPendingUsd > 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                mainTab === 'sellers'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {formatCurrency(sellerKpis.totalPendingUsd, '$')}
            </span>
          )}
        </button>
      </div>

      {mainTab === 'subscriptions' ? (
        <>
          {/* Subscriptions KPI Summary Cards */}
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
                  Verifica la referencia y el capture antes de aprobar o rechazar. Al aprobar mensualidades con vendedor asignado se genera la comisión automáticamente.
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
                            <p className="text-sm font-extrabold text-slate-900">
                              {pay.store_name}
                            </p>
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
                        {st.subscription_expires_at
                          ? formatDateTime(st.subscription_expires_at)
                          : '—'}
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
        </>
      ) : (
        /* ================================================================
           TAB 2: VENDEDORES Y COMISIONES
           ================================================================ */
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Vendedores Registrados
                </span>
                <Award className="h-5 w-5 text-indigo-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900">
                {sellerKpis.totalSellers}
              </p>
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Clientes Referidos
                </span>
                <Users className="h-5 w-5 text-sky-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-sky-700">
                {sellerKpis.totalReferred}
              </p>
            </div>

            <div
              className={`card p-5 ${
                sellerKpis.totalPendingUsd > 0 ? 'border-amber-300 bg-amber-50/40' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                  Por Liquidar (Pendiente)
                </span>
                <Clock className="h-5 w-5 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-amber-700">
                {formatCurrency(sellerKpis.totalPendingUsd, '$')}
              </p>
              {bcvRate > 0 && sellerKpis.totalPendingUsd > 0 && (
                <p className="mt-0.5 text-[11px] font-semibold text-amber-700/80">
                  ≈ {formatCurrency(roundMoney(sellerKpis.totalPendingUsd * bcvRate), 'Bs.')} (BCV)
                </p>
              )}
            </div>

            <div className="card p-5 border-emerald-200 bg-emerald-50/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                  Comisiones Pagadas
                </span>
                <DollarSign className="h-5 w-5 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                {formatCurrency(sellerKpis.totalPaidUsd, '$')}
              </p>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Red de Vendedores y Liquidación de Comisiones
                </h2>
                <p className="text-xs text-slate-500">
                  Controla el porcentaje de comisión de cada asesor y liquida sus saldos pendientes con referencia Pago Móvil.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={sellerSearch}
                  onChange={(e) => setSellerSearch(e.target.value)}
                  placeholder="Buscar vendedor o código..."
                  className="input-field py-2 pl-9 text-xs"
                />
              </div>
            </div>

            {filteredSellers.length === 0 ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Aún no hay vendedores registrados en la plataforma.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Vendedor / Código</th>
                      <th className="px-4 py-3">Datos Pago Móvil</th>
                      <th className="px-4 py-3 text-center">Clientes</th>
                      <th className="px-4 py-3 text-right">Generado / %</th>
                      <th className="px-4 py-3 text-right">Pendiente por Pagar</th>
                      <th className="px-5 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSellers.map((seller) => (
                      <tr key={seller.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-xs">
                              {seller.full_name}
                            </span>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                                seller.is_active
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                              }`}
                            >
                              {seller.is_active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[11px]">
                            <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 font-mono font-extrabold text-indigo-700">
                              {seller.referral_code}
                            </span>
                            <span className="text-slate-400 truncate max-w-[180px]">
                              {seller.email}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-xs">
                          <p className="font-semibold text-slate-800">
                            {getBankLabel(seller.bank_code)}
                          </p>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] font-mono text-slate-500">
                            <span>{seller.cedula_rif}</span>
                            <span>·</span>
                            <span>{seller.phone}</span>
                            <button
                              type="button"
                              onClick={() => handleCopySellerPagoMovil(seller)}
                              title="Copiar datos Pago Móvil"
                              className="rounded p-0.5 text-indigo-600 hover:bg-indigo-50"
                            >
                              {copiedSellerId === seller.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-center">
                          <p className="text-xs font-extrabold text-slate-900">
                            {seller.referred_stores_count}
                          </p>
                          <p className="text-[10px] font-semibold text-emerald-700">
                            {seller.active_stores_count} activos
                          </p>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <p className="text-xs font-bold text-slate-800">
                            {formatCurrency(seller.total_gross_usd, '$')}
                          </p>
                          <span className="inline-flex rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                            {seller.commission_rate.toFixed(0)}% comisión
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <p
                            className={`text-sm font-extrabold ${
                              seller.pending_commission_usd > 0
                                ? 'text-amber-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatCurrency(seller.pending_commission_usd, '$')}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Pagado: {formatCurrency(seller.paid_commission_usd, '$')}
                          </p>
                        </td>

                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditSellerModal(seller)}
                              className="btn-secondary py-1.5 px-2.5 text-xs"
                              title="Editar % comisión o estado"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Editar
                            </button>

                            <button
                              type="button"
                              disabled={seller.pending_commission_usd <= 0}
                              onClick={() => openPayoutModal(seller)}
                              className="btn-emerald py-1.5 px-3 text-xs disabled:opacity-40"
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                              Liquidar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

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

      {/* Edit Seller Rate / Status Modal */}
      {editSellerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Configurar Vendedor</h3>
                <p className="text-xs text-slate-500">
                  {editSellerTarget.full_name} · Código {editSellerTarget.referral_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditSellerTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Porcentaje de Comisión (%) *
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={editSellerRate}
                  onChange={(e) => setEditSellerRate(e.target.value)}
                  className="input-field text-base font-extrabold text-indigo-700"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Ej. 25% sobre $4.00 USD = $1.00 USD por cada mensualidad aprobada.
                </p>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-800">Vendedor Activo</p>
                  <p className="text-[11px] text-slate-500">
                    Si lo desactivas, su código no podrá usarse en nuevos registros.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={editSellerActive}
                  onChange={(e) => setEditSellerActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditSellerTarget(null)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={sellerActionBusy}
                  onClick={handleConfirmEditSeller}
                  className="btn-primary"
                >
                  {sellerActionBusy ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Liquidate Pending Commissions Modal */}
      {payoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Liquidar Comisiones Pendientes
                </h3>
                <p className="text-xs text-slate-500">{payoutTarget.full_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
                <p className="text-xs font-semibold text-emerald-800">
                  Total a Liquidar ({payoutTarget.pending_commissions_count} comisiones)
                </p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                  {formatCurrency(payoutTarget.pending_commission_usd, '$')}
                </p>
                {bcvRate > 0 && (
                  <p className="mt-0.5 text-xs font-bold text-indigo-700">
                    ≈ {formatCurrency(roundMoney(payoutTarget.pending_commission_usd * bcvRate), 'Bs.')}{' '}
                    (BCV {formatRateNumber(bcvRate)})
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">Pago Móvil del Vendedor</span>
                  <button
                    type="button"
                    onClick={() => handleCopySellerPagoMovil(payoutTarget)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    <Copy className="h-3 w-3" />
                    Copiar datos
                  </button>
                </div>
                <p className="text-slate-600">{getBankLabel(payoutTarget.bank_code)}</p>
                <p className="font-mono font-bold text-slate-900">
                  {payoutTarget.cedula_rif} · {payoutTarget.phone}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Número de Referencia del Pago Móvil enviado *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={payoutRef}
                  onChange={(e) => setPayoutRef(e.target.value)}
                  placeholder="Ej. 00938472"
                  className="input-field font-mono font-bold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayoutTarget(null)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={sellerActionBusy || payoutRef.trim().length < 3}
                  onClick={handleConfirmPayout}
                  className="btn-emerald"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {sellerActionBusy ? 'Liquidando...' : 'Marcar como Pagadas'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
