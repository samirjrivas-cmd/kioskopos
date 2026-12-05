import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  Edit3,
  Link2,
  LogOut,
  RefreshCw,
  Save,
  Sparkles,
  Store as StoreIcon,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import {
  fetchMySellerDashboard,
  registerSellerProfile,
  updateSellerProfile,
} from '@/lib/dataService';
import { TableSkeleton } from '@/components/Skeleton';
import { Seller, SellerCommission, SellerReferredStore } from '@/types/database';
import { formatCurrency, formatDateTime, roundMoney } from '@/utils/format';
import {
  getBankLabel,
  normalizeReferralCode,
  POST_AUTH_REDIRECT_KEY,
  SUBSCRIPTION_STATUS_LABELS,
  VENEZUELA_BANKS,
} from '@/utils/subscription';

interface SellerPortalPageProps {
  standalone?: boolean;
}

export function SellerPortalPage({ standalone = false }: SellerPortalPageProps) {
  const { user, store, isDemoMode, signOut } = useApp();
  const navigate = useNavigate();

  const [seller, setSeller] = useState<Seller | null>(null);
  const [referredStores, setReferredStores] = useState<SellerReferredStore[]>([]);
  const [commissions, setCommissions] = useState<SellerCommission[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Registration form state
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [referralCode, setReferralCode] = useState('');
  const [bankCode, setBankCode] = useState('0102');
  const [cedulaRif, setCedulaRif] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit Payout Info modal/panel
  const [editingProfile, setEditingProfile] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetchMySellerDashboard(user.id, isDemoMode);
        setSeller(res.seller);
        setReferredStores(res.referredStores);
        setCommissions(res.commissions);

        if (res.seller) {
          setFullName(res.seller.full_name);
          setBankCode(res.seller.bank_code || '0102');
          setCedulaRif(res.seller.cedula_rif || '');
          setPhone(res.seller.phone || '');
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'No se pudo cargar el Portal de Vendedores.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, isDemoMode]
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const metrics = useMemo(() => {
    const nowMs = Date.now();
    const totalReferred = referredStores.length;
    const activePaying = referredStores.filter(
      (s) =>
        s.subscription_status === 'active' &&
        (!s.subscription_expires_at || new Date(s.subscription_expires_at).getTime() >= nowMs)
    ).length;
    const pendingUsd = roundMoney(
      commissions
        .filter((c) => c.status === 'pending')
        .reduce((acc, c) => acc + c.commission_amount_usd, 0)
    );
    const paidUsd = roundMoney(
      commissions
        .filter((c) => c.status === 'paid')
        .reduce((acc, c) => acc + c.commission_amount_usd, 0)
    );
    return { totalReferred, activePaying, pendingUsd, paidUsd };
  }, [referredStores, commissions]);

  const inviteLink = seller
    ? `${window.location.origin}/auth?ref=${encodeURIComponent(seller.referral_code)}`
    : '';

  const handleCopy = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      toast.success(
        kind === 'link'
          ? 'Enlace de invitación copiado al portapapeles.'
          : 'Código de referido copiado.'
      );
      window.setTimeout(() => setCopiedType(null), 2500);
    } catch {
      toast.info(text);
    }
  };

  const handleRegisterSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const cleanCode = normalizeReferralCode(referralCode);
    if (!fullName.trim()) {
      toast.error('Ingresa tu nombre completo.');
      return;
    }
    if (cleanCode.length < 3) {
      toast.error('Tu código de referido debe tener al menos 3 letras o números (ej. JUAN01).');
      return;
    }
    if (!cedulaRif.trim() || !phone.trim()) {
      toast.error('Completa tu cédula y teléfono Pago Móvil para recibir tus comisiones.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await registerSellerProfile(
        user.id,
        {
          full_name: fullName.trim(),
          referral_code: cleanCode,
          bank_code: bankCode,
          cedula_rif: cedulaRif.trim(),
          phone: phone.trim(),
        },
        isDemoMode
      );
      setSeller(created);
      toast.success(`¡Bienvenido al equipo! Tu código ${created.referral_code} ya está activo.`);
      await loadDashboard(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo completar tu registro');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePayoutProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seller) return;
    setSubmitting(true);
    try {
      const updated = await updateSellerProfile(
        seller.id,
        {
          full_name: fullName.trim(),
          bank_code: bankCode,
          cedula_rif: cedulaRif.trim(),
          phone: phone.trim(),
        },
        isDemoMode
      );
      setSeller(updated);
      setEditingProfile(false);
      toast.success('Datos de Pago Móvil actualizados.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo actualizar tu perfil');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    await signOut();
    navigate('/auth');
  };

  const renderStoreStatusBadge = (st: SellerReferredStore) => {
    const isExpired =
      st.subscription_expires_at &&
      new Date(st.subscription_expires_at).getTime() < Date.now() &&
      st.subscription_status !== 'suspended' &&
      st.subscription_status !== 'trial_pending';

    const effective = isExpired ? 'expired' : st.subscription_status;
    const styleMap = {
      trial_pending: 'bg-amber-50 text-amber-800 border-amber-200',
      trial_active: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      expired: 'bg-rose-50 text-rose-700 border-rose-200',
      suspended: 'bg-rose-100 text-rose-800 border-rose-300',
    };

    return (
      <span
        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styleMap[effective]}`}
      >
        {SUBSCRIPTION_STATUS_LABELS[effective]}
      </span>
    );
  };

  const pageBody = loading ? (
    <TableSkeleton rows={5} />
  ) : !seller ? (
    /* SELLER REGISTRATION FORM */
    <div className="mx-auto max-w-2xl space-y-6 pb-10">
      <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-700 via-slate-900 to-indigo-950 p-6 text-white shadow-lg">
        <div className="flex items-center gap-3 mb-3">
          <img
            src="/brand/logo.png"
            alt="Kiosco VPOS"
            className="h-11 w-11 rounded-xl object-contain bg-white p-1 shadow-sm shrink-0"
          />
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Programa de Vendedores Kiosco VPOS
          </div>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight">
          Gana comisiones recurrentes vendiendo Kiosco VPOS
        </h1>
        <p className="mt-2 text-sm text-indigo-100 leading-relaxed">
          Tus clientes reciben <strong>2 meses (60 días) de prueba gratuita por Bs. 1,00</strong> y
          luego pagan solo <strong>$4.00 USD/mes</strong>. Tú recibes{' '}
          <strong className="text-emerald-300">25% de comisión ($1.00 USD)</strong> por cada
          mensualidad aprobada, pagado directo a tu Pago Móvil.
        </p>
      </div>

      <form onSubmit={handleRegisterSeller} className="card p-6 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">Registra tu Perfil de Vendedor</h2>
          <p className="text-xs text-slate-500">
            Elige tu código único de referido y configura tu Pago Móvil para recibir liquidaciones.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nombre completo *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ej. Juan Pérez"
              className="input-field"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Código de Referido deseado (MAYÚSCULAS, sin espacios) *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={20}
              value={referralCode}
              onChange={(e) => setReferralCode(normalizeReferralCode(e.target.value))}
              placeholder="Ej. JUAN01"
              className="input-field font-mono text-base font-extrabold uppercase tracking-wider text-indigo-700"
            />
            {referralCode.length >= 3 && (
              <p className="mt-1 text-[11px] text-slate-500">
                Tu enlace será:{' '}
                <span className="font-mono font-semibold text-indigo-600">
                  {window.location.origin}/auth?ref={referralCode}
                </span>
              </p>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Banco para Pago Móvil *
            </label>
            <select
              value={bankCode}
              onChange={(e) => setBankCode(e.target.value)}
              className="input-field"
            >
              {VENEZUELA_BANKS.map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.code} — {bank.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Cédula / RIF Pago Móvil *
            </label>
            <input
              type="text"
              required
              value={cedulaRif}
              onChange={(e) => setCedulaRif(e.target.value)}
              placeholder="Ej. V-20.123.456"
              className="input-field font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Teléfono Pago Móvil *
            </label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej. 0412-5551234"
              className="input-field font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button type="submit" disabled={submitting} className="btn-primary px-6 py-2.5">
            <Award className="h-4 w-4" />
            {submitting ? 'Activando perfil...' : 'Activar mi Cuenta de Vendedor'}
          </button>
        </div>
      </form>
    </div>
  ) : (
    /* ACTIVE SELLER DASHBOARD */
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 mb-1">
            <Award className="h-3.5 w-3.5" />
            Vendedor {seller.is_active ? 'Activo' : 'Inactivo'} · Comisión {seller.commission_rate}%
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Portal de Vendedores — {seller.full_name}
          </h1>
          <p className="text-sm text-slate-500">
            Comparte tu enlace de invitación y haz seguimiento a tus clientes y comisiones en tiempo real.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setEditingProfile(true)}
            className="btn-secondary text-xs"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Datos Pago Móvil
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadDashboard(true)}
            className="btn-secondary text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* Referral Code & Invite Link Banner */}
      <div className="card p-5 border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-white to-emerald-50/70">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-700">
              Tu Código y Enlace de Invitación
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-xl bg-indigo-600 px-4 py-1.5 font-mono text-lg font-extrabold tracking-widest text-white shadow-sm">
                {seller.referral_code}
              </span>
              <span className="text-xs text-slate-600 font-mono bg-white border border-slate-200 rounded-lg px-3 py-1.5 truncate max-w-xs sm:max-w-md">
                {inviteLink}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Pago Móvil registrado: <strong>{getBankLabel(seller.bank_code)}</strong> ·{' '}
              <span className="font-mono">{seller.cedula_rif}</span> ·{' '}
              <span className="font-mono">{seller.phone}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy(seller.referral_code, 'code')}
              className="btn-secondary text-xs"
            >
              {copiedType === 'code' ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              Copiar Código
            </button>
            <button
              type="button"
              onClick={() => handleCopy(inviteLink, 'link')}
              className="btn-primary text-xs"
            >
              {copiedType === 'link' ? (
                <Check className="h-4 w-4" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              {copiedType === 'link' ? '¡Enlace Copiado!' : 'Copiar Enlace de Invitación'}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Negocios Referidos
            </span>
            <Users className="h-5 w-5 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{metrics.totalReferred}</p>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Activos ($4/mes)
            </span>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-600">{metrics.activePaying}</p>
        </div>

        <div className="card p-5 border-amber-200 bg-amber-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
              Pendientes por Cobrar
            </span>
            <Clock className="h-5 w-5 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">
            {formatCurrency(metrics.pendingUsd, '$')}
          </p>
        </div>

        <div className="card p-5 border-emerald-200 bg-emerald-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
              Comisiones Cobradas
            </span>
            <DollarSign className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700">
            {formatCurrency(metrics.paidUsd, '$')}
          </p>
        </div>
      </div>

      {/* Table 1: Mis Negocios Referidos */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">Mis Negocios Referidos</h2>
          <p className="text-xs text-slate-500">
            Comercios registrados con tu código {seller.referral_code} y estado de su suscripción.
          </p>
        </div>

        {referredStores.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Aún no tienes comercios referidos. Comparte tu enlace de invitación para comenzar a ganar comisiones.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Comercio</th>
                  <th className="px-4 py-3">Fecha de Registro</th>
                  <th className="px-4 py-3">Estado de Suscripción</th>
                  <th className="px-5 py-3 text-right">Vencimiento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {referredStores.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 text-xs font-bold text-slate-900">{st.name}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(st.created_at)}
                    </td>
                    <td className="px-4 py-3.5">{renderStoreStatusBadge(st)}</td>
                    <td className="px-5 py-3.5 text-right text-xs font-medium text-slate-700 whitespace-nowrap">
                      {st.subscription_expires_at ? formatDateTime(st.subscription_expires_at) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Table 2: Historial de Comisiones */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">Historial de Comisiones</h2>
          <p className="text-xs text-slate-500">
            Cada mensualidad aprobada de tus referidos genera automáticamente tu comisión.
          </p>
        </div>

        {commissions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Aún no se han generado comisiones. Cuando alguno de tus clientes pague su mensualidad y sea aprobada, aparecerá aquí automáticamente.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-4 py-3">Comercio</th>
                  <th className="px-4 py-3 text-right">Pago Cliente</th>
                  <th className="px-4 py-3 text-right">% Aplicado</th>
                  <th className="px-4 py-3 text-right">Comisión Ganada</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-5 py-3 text-right">Ref. Liquidación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {commissions.map((cm) => (
                  <tr key={cm.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(cm.created_at)}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-bold text-slate-900">
                      {cm.store_name}
                    </td>
                    <td className="px-4 py-3.5 text-right text-xs text-slate-600">
                      {formatCurrency(cm.gross_amount_usd, '$')}
                    </td>
                    <td className="px-4 py-3.5 text-right text-xs font-semibold text-indigo-700">
                      {cm.commission_rate.toFixed(0)}%
                    </td>
                    <td className="px-4 py-3.5 text-right text-xs font-extrabold text-emerald-700">
                      +{formatCurrency(cm.commission_amount_usd, '$')}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          cm.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {cm.status === 'paid' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {cm.status === 'paid' ? 'Pagado' : 'Pendiente de pago'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-slate-600">
                      {cm.payout_reference || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Payout Profile Modal */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-indigo-600" />
                <h3 className="text-base font-bold text-slate-900">Datos para Recibir Comisiones</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleUpdatePayoutProfile} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre completo *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Banco Pago Móvil *
                </label>
                <select
                  value={bankCode}
                  onChange={(e) => setBankCode(e.target.value)}
                  className="input-field"
                >
                  {VENEZUELA_BANKS.map((bank) => (
                    <option key={bank.code} value={bank.code}>
                      {bank.code} — {bank.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cédula / RIF *
                  </label>
                  <input
                    type="text"
                    required
                    value={cedulaRif}
                    onChange={(e) => setCedulaRif(e.target.value)}
                    className="input-field font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Teléfono *
                  </label>
                  <input
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="input-field font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  <Save className="h-4 w-4" />
                  {submitting ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (!standalone) {
    return pageBody;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="border-b border-slate-200 bg-white px-4 sm:px-6 py-3.5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/logo.png"
              alt="Kiosco VPOS"
              className="h-9 w-9 rounded-xl object-contain bg-white p-0.5 border border-slate-200 shadow-xs shrink-0"
            />
            <div>
              <span className="text-base font-extrabold text-slate-900">
                Kiosco <span className="text-teal-600">VPOS</span>
              </span>
              <p className="text-[11px] text-slate-500">Portal de Vendedores y Referidos</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {!store && (
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
                  navigate('/onboarding');
                }}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <StoreIcon className="h-3.5 w-3.5" />
                Crear mi Comercio
              </button>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-6xl">{pageBody}</div>
      </main>
    </div>
  );
}
