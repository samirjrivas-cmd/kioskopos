import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileImage,
  Send,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { uploadPaymentReceipt } from '@/lib/supabase';
import {
  SubscriptionPaymentMethod,
  SubscriptionPaymentType,
} from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  formatRateNumber,
  getStoreRate,
  roundMoney,
} from '@/utils/format';
import {
  DEFAULT_MONTHLY_PRICE_USD,
  getSubscriptionState,
  OFFICIAL_PAGO_MOVIL,
  SUBSCRIPTION_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_PAYMENT_STATUS_LABELS,
  SUBSCRIPTION_PAYMENT_TYPE_LABELS,
} from '@/utils/subscription';

export function SubscriptionPage() {
  const {
    user,
    store,
    subscriptionPayments,
    isDemoMode,
    submitSubscriptionPayment,
  } = useApp();

  const subState = getSubscriptionState(store);
  const bcvRate = getStoreRate(store, 'bcv');
  const monthlyPriceUsd =
    store?.monthly_price_usd && store.monthly_price_usd > 0
      ? store.monthly_price_usd
      : DEFAULT_MONTHLY_PRICE_USD;
  const monthlyPriceVes = bcvRate > 0 ? roundMoney(monthlyPriceUsd * bcvRate) : 0;

  const isTrialPending = store?.subscription_status === 'trial_pending';

  const [paymentType, setPaymentType] = useState<SubscriptionPaymentType>(
    isTrialPending ? 'trial_1bs' : 'monthly_renewal'
  );
  const [paymentMethod, setPaymentMethod] =
    useState<SubscriptionPaymentMethod>('pago_movil');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [amountVes, setAmountVes] = useState<string>(
    isTrialPending ? '1.00' : monthlyPriceVes > 0 ? monthlyPriceVes.toFixed(2) : ''
  );
  const [amountUsd, setAmountUsd] = useState<string>(
    isTrialPending ? '0.00' : monthlyPriceUsd.toFixed(2)
  );
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-sync suggested amounts when switching payment type or when BCV rate updates
  useEffect(() => {
    if (paymentType === 'trial_1bs') {
      setAmountVes('1.00');
      setAmountUsd('0.00');
    } else {
      setAmountUsd(monthlyPriceUsd.toFixed(2));
      if (bcvRate > 0) {
        setAmountVes(roundMoney(monthlyPriceUsd * bcvRate).toFixed(2));
      }
    }
  }, [paymentType, monthlyPriceUsd, bcvRate]);

  // If store status changes out of trial_pending (e.g. right after activating trial), switch default to renewal
  useEffect(() => {
    if (store && store.subscription_status !== 'trial_pending' && paymentType === 'trial_1bs') {
      setPaymentType('monthly_renewal');
    }
  }, [store?.subscription_status]);

  const handleCopyPagoMovil = async () => {
    try {
      await navigator.clipboard.writeText(OFFICIAL_PAGO_MOVIL.copyString);
      setCopied(true);
      toast.success('Datos de Pago Móvil copiados al portapapeles.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.info(`Copia manual: ${OFFICIAL_PAGO_MOVIL.copyString}`);
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingReceipt(true);
    try {
      const url = await uploadPaymentReceipt(file, user.id, isDemoMode);
      setReceiptUrl(url);
      toast.success('Comprobante cargado correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error subiendo comprobante');
    } finally {
      setUploadingReceipt(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRef = referenceNumber.trim();
    if (cleanRef.length < 4) {
      toast.error('Ingresa los últimos 4 a 8 dígitos del número de referencia.');
      return;
    }

    const parsedVes = parseFloat(amountVes.replace(',', '.')) || 0;
    const parsedUsd = parseFloat(amountUsd.replace(',', '.')) || 0;

    if (paymentMethod !== 'usdt' && parsedVes <= 0) {
      toast.error('Ingresa el monto pagado en Bolívares (Bs.).');
      return;
    }
    if (paymentMethod === 'usdt' && parsedUsd <= 0) {
      toast.error('Ingresa el monto pagado en USD / USDT.');
      return;
    }
    if (!receiptUrl) {
      toast.error('Debes adjuntar la imagen (capture) del comprobante de pago.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitSubscriptionPayment({
        paymentType,
        paymentMethod,
        amountVes: parsedVes,
        amountUsd: parsedUsd,
        referenceNumber: cleanRef,
        receiptUrl,
      });

      setReferenceNumber('');
      setReceiptUrl('');

      if (result.autoActivatedTrial) {
        toast.success(
          '¡2 meses (60 días) de prueba gratuita activados de inmediato! Tu comprobante quedó en verificación.',
          { duration: 6000 }
        );
      } else {
        toast.success(
          'Reporte de pago enviado. Verificaremos tu comprobante y actualizaremos tu vigencia muy pronto.',
          { duration: 5000 }
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo enviar el reporte de pago');
    } finally {
      setSubmitting(false);
    }
  };

  const toneBadgeClass: Record<typeof subState.badgeTone, string> = {
    amber: 'bg-amber-100 text-amber-800 border-amber-200',
    indigo: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    rose: 'bg-rose-100 text-rose-800 border-rose-200',
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Suscripción y Pagos
          </h1>
          <p className="text-sm text-slate-500">
            Activa 2 meses (60 días) de prueba gratuita con un pago simbólico de Bs. 1,00 y luego $4.00 USD/mes vía Pago Móvil.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 self-start rounded-full border px-3.5 py-1.5 text-xs font-bold ${
            toneBadgeClass[subState.badgeTone]
          }`}
        >
          <CalendarClock className="h-3.5 w-3.5" />
          {subState.badgeLabel}
        </span>
      </div>

      {/* Status Alert Banner: Trial Pending OR Expired/Suspended */}
      {isTrialPending && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 p-5 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  2 meses (60 días) de prueba gratuita con un pago simbólico de Bs. 1,00
                </h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-2xl">
                  Para validar tu comercio y evitar cuentas duplicadas, realiza un Pago Móvil de{' '}
                  <strong className="text-indigo-700">Bs. 1,00</strong> a nuestra cuenta oficial y
                  sube el capture abajo.{' '}
                  <strong>Tus 2 meses (60 días) de prueba se activan al instante</strong> mientras
                  verificamos el comprobante. Luego, la mensualidad es de solo{' '}
                  <strong className="text-emerald-700">$4.00 USD/mes</strong>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPaymentType('trial_1bs')}
              className="btn-primary shrink-0 text-xs"
            >
              Activar Prueba (1 Bs)
            </button>
          </div>
        </div>
      )}

      {subState.effectiveStatus === 'suspended' && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-rose-800">
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-rose-600" />
          <div className="text-xs space-y-1">
            <p className="font-extrabold text-sm">Cuenta suspendida — Caja POS restringida</p>
            <p>
              Tu comercio se encuentra temporalmente suspendido. Reporta un pago válido o revisa las
              notas del administrador en tu historial de pagos para reactivar el servicio.
            </p>
          </div>
        </div>
      )}

      {subState.isExpired && subState.effectiveStatus !== 'suspended' && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
          <div className="text-xs space-y-1">
            <p className="font-extrabold text-sm">
              {subState.isPosBlocked
                ? 'Tu suscripción está vencida y el registro de ventas en Caja fue pausado'
                : `Tu suscripción venció hace ${subState.daysOverdue} ${
                    subState.daysOverdue === 1 ? 'día' : 'días'
                  } (período de gracia activo)`}
            </p>
            <p>
              Reporta tu pago mensual de{' '}
              <strong>{formatCurrency(monthlyPriceUsd, '$')}</strong>
              {monthlyPriceVes > 0 ? ` (≈ ${formatCurrency(monthlyPriceVes, 'Bs.')} a tasa BCV)` : ''}{' '}
              para mantener tu acceso ininterrumpido.
            </p>
          </div>
        </div>
      )}

      {/* Top Row: Current Plan Summary + Official Pago Móvil Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Current Subscription Overview */}
        <div className="card p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">Estado de tu Plan</h2>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              Plan {store?.subscription_plan === 'mensual' ? 'Mensual' : 'Prueba'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Mensualidad Kiosco VPOS
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {formatCurrency(monthlyPriceUsd, '$')}
                <span className="text-xs font-semibold text-slate-400"> / mes</span>
              </p>
              {monthlyPriceVes > 0 ? (
                <p className="mt-1 text-xs font-bold text-indigo-700">
                  ≈ {formatCurrency(monthlyPriceVes, 'Bs.')}{' '}
                  <span className="text-[10px] font-medium text-slate-500">
                    (BCV {formatRateNumber(bcvRate)})
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  Sincroniza la tasa BCV para ver el monto en Bs.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Vigencia / Vencimiento
              </p>
              <p className="mt-1 text-base font-extrabold text-slate-900">
                {store?.subscription_expires_at
                  ? new Intl.DateTimeFormat('es-VE', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    }).format(new Date(store.subscription_expires_at))
                  : 'Sin activar'}
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                {subState.daysRemaining !== null && subState.daysRemaining > 0
                  ? `${subState.daysRemaining} ${
                      subState.daysRemaining === 1 ? 'día restante' : 'días restantes'
                    }`
                  : subState.isExpired
                  ? `Vencida hace ${subState.daysOverdue}d`
                  : 'Pendiente por activar prueba'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3 text-xs text-slate-600 space-y-1">
            <p className="font-bold text-slate-800">Incluye acceso completo sin límites:</p>
            <p>
              • Punto de Venta rápido, inventario con Kardex, control de fiados, tasa dual BCV/USDT
              en tiempo real y tickets térmicos / WhatsApp.
            </p>
          </div>
        </div>

        {/* Official Pago Móvil Details Card */}
        <div className="card p-6 border-indigo-200/70 bg-gradient-to-br from-white via-white to-indigo-50/40 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Datos Oficiales de Pago Móvil — Kiosco VPOS
              </h2>
              <p className="text-[11px] text-slate-500">
                Realiza tu pago y adjunta el comprobante en el formulario inferior.
              </p>
            </div>
            <span className="rounded-lg bg-indigo-100 px-2.5 py-1 text-[11px] font-extrabold text-indigo-700">
              {OFFICIAL_PAGO_MOVIL.bankCode}
            </span>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200/80 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-500">Banco</span>
              <span className="font-bold text-slate-900">
                {OFFICIAL_PAGO_MOVIL.bankName} ({OFFICIAL_PAGO_MOVIL.bankCode})
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200/80 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-500">Cédula / RIF</span>
              <span className="font-mono font-bold text-slate-900">
                {OFFICIAL_PAGO_MOVIL.idFormatted}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200/80 px-4 py-2.5">
              <span className="text-xs font-semibold text-slate-500">Teléfono</span>
              <span className="font-mono font-bold text-slate-900">
                {OFFICIAL_PAGO_MOVIL.phoneFormatted}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyPagoMovil}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition shadow-sm ${
              copied
                ? 'bg-emerald-600 text-white'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
            }`}
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" />
                ¡Copiado! ({OFFICIAL_PAGO_MOVIL.copyString})
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copiar datos para Pago Móvil ({OFFICIAL_PAGO_MOVIL.copyString})
              </>
            )}
          </button>
        </div>
      </div>

      {/* Report Payment Form + Receipt Upload */}
      <form onSubmit={handleSubmitPayment} className="card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">Reportar Pago / Enviar Comprobante</h2>
            <p className="text-xs text-slate-500">
              Ingresa la referencia de tu operación y sube el capture de pantalla del banco.
            </p>
          </div>
          {paymentType === 'trial_1bs' && isTrialPending && (
            <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold text-emerald-700">
              ⚡ Activación inmediata de 60 días (2 meses) al enviar
            </span>
          )}
        </div>

        {/* Payment Type Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setPaymentType('trial_1bs')}
            className={`rounded-xl border p-4 text-left transition ${
              paymentType === 'trial_1bs'
                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-500/20'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-indigo-900">
                Activación Prueba (2 meses / 60 días)
              </span>
              <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-extrabold text-indigo-700">
                Bs. 1,00
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              2 meses (60 días) de prueba gratuita con un pago simbólico de Bs. 1,00. Luego $4.00 USD/mes.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setPaymentType('monthly_renewal')}
            className={`rounded-xl border p-4 text-left transition ${
              paymentType === 'monthly_renewal'
                ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-emerald-900">
                Renovación Mensual (30 días)
              </span>
              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-700">
                {formatCurrency(monthlyPriceUsd, '$')}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {monthlyPriceVes > 0
                ? `Equivalente hoy a Tasa BCV (${formatRateNumber(bcvRate)}): ${formatCurrency(
                    monthlyPriceVes,
                    'Bs.'
                  )}`
                : 'Extiende tu suscripción activa por 30 días adicionales.'}
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {/* Method */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Método de Pago
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pago_movil', label: 'Pago Móvil' },
                    { id: 'transferencia', label: 'Transferencia' },
                    { id: 'usdt', label: 'USDT' },
                  ] as Array<{ id: SubscriptionPaymentMethod; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`rounded-xl border py-2.5 text-xs font-bold transition ${
                      paymentMethod === m.id
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Número de Referencia (últimos 4-8 dígitos) *
                </label>
                <input
                  type="text"
                  required
                  minLength={4}
                  maxLength={24}
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="Ej. 482910"
                  className="input-field font-mono font-bold"
                />
              </div>

              {paymentMethod === 'usdt' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Monto pagado (USDT / USD) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountUsd}
                    onChange={(e) => setAmountUsd(e.target.value)}
                    className="input-field font-bold text-emerald-700"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Monto pagado (Bs.) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountVes}
                    onChange={(e) => setAmountVes(e.target.value)}
                    placeholder={
                      paymentType === 'trial_1bs'
                        ? '1.00'
                        : monthlyPriceVes > 0
                        ? monthlyPriceVes.toFixed(2)
                        : 'Ej. 250.00'
                    }
                    className="input-field font-bold text-indigo-700"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Receipt Screenshot Upload */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Comprobante de Pago (Capture / Imagen) *
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptUpload}
              className="hidden"
            />

            {receiptUrl ? (
              <div className="relative h-40 w-full overflow-hidden rounded-xl border border-emerald-300 bg-slate-50">
                <img
                  src={receiptUrl}
                  alt="Comprobante cargado"
                  className="h-full w-full object-contain bg-slate-100"
                />
                <div className="absolute top-2 right-2 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewImageUrl(receiptUrl)}
                    className="rounded-lg bg-slate-900/75 p-1.5 text-white hover:bg-slate-900"
                    title="Ampliar"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptUrl('')}
                    className="rounded-lg bg-rose-600/90 p-1.5 text-white hover:bg-rose-700"
                    title="Quitar imagen"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-4 text-center hover:border-indigo-400 hover:bg-indigo-50/40 transition"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 text-indigo-600 shadow-2xs">
                  {uploadingReceipt ? (
                    <Upload className="h-5 w-5 animate-bounce" />
                  ) : (
                    <FileImage className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    {uploadingReceipt
                      ? 'Subiendo comprobante...'
                      : 'Toca aquí para subir el capture del pago'}
                  </p>
                  <p className="text-[11px] text-slate-400">PNG, JPG o WebP (máx. 5 MB)</p>
                </div>
              </button>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={submitting || uploadingReceipt || !receiptUrl}
            className="btn-primary px-6 py-2.5"
          >
            <Send className="h-4 w-4" />
            {submitting
              ? 'Enviando comprobante...'
              : paymentType === 'trial_1bs' && isTrialPending
              ? 'Enviar Comprobante y Activar 60 Días (2 Meses)'
              : 'Enviar Reporte de Pago'}
          </button>
        </div>
      </form>

      {/* Payment History Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-bold text-slate-900">Historial de Pagos del Comercio</h2>
          <p className="text-xs text-slate-500">
            Consulta el estado de verificación de todos tus comprobantes enviados.
          </p>
        </div>

        {subscriptionPayments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Aún no has enviado ningún reporte de pago.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Fecha</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Método</th>
                  <th className="px-4 py-3">Referencia</th>
                  <th className="px-4 py-3 text-right">Monto</th>
                  <th className="px-4 py-3 text-center">Capture</th>
                  <th className="px-5 py-3 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscriptionPayments.map((pay) => (
                  <tr key={pay.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(pay.created_at)}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-bold text-slate-800">
                      {SUBSCRIPTION_PAYMENT_TYPE_LABELS[pay.payment_type]}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {SUBSCRIPTION_PAYMENT_METHOD_LABELS[pay.payment_method]}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs font-bold text-slate-900">
                      {pay.reference_number}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {pay.amount_ves > 0 && (
                        <p className="text-xs font-extrabold text-slate-900">
                          {formatCurrency(pay.amount_ves, 'Bs.')}
                        </p>
                      )}
                      {pay.amount_usd > 0 && (
                        <p className="text-[11px] font-semibold text-emerald-700">
                          {formatCurrency(pay.amount_usd, '$')}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => setPreviewImageUrl(pay.receipt_url)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Ver capture
                      </button>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          pay.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : pay.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {pay.status === 'approved' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : pay.status === 'rejected' ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {SUBSCRIPTION_PAYMENT_STATUS_LABELS[pay.status]}
                      </span>
                      {pay.admin_notes && (
                        <p className="mt-1 text-[11px] text-rose-600 max-w-[220px] ml-auto">
                          Nota: {pay.admin_notes}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Receipt Image Lightbox Modal */}
      {previewImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-xs"
          onClick={() => setPreviewImageUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full rounded-2xl bg-white p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 px-1">
              <span className="text-xs font-bold text-slate-700">Comprobante de Pago</span>
              <button
                type="button"
                onClick={() => setPreviewImageUrl(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={previewImageUrl}
              alt="Comprobante ampliado"
              className="max-h-[75vh] w-full rounded-xl object-contain bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
