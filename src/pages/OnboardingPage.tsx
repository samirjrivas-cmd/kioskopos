import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Coins,
  Image as ImageIcon,
  LogOut,
  Sparkles,
  Store as StoreIcon,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { uploadImageAsset } from '@/lib/supabase';
import { formatCurrency } from '@/utils/format';

const CURRENCY_PRESETS = [
  { symbol: '$', label: 'Dólar ($)' },
  { symbol: 'Bs', label: 'Bolívar (Bs)' },
  { symbol: 'R$', label: 'Real (R$)' },
  { symbol: 'COP', label: 'Peso Col. (COP)' },
  { symbol: 'S/', label: 'Sol (S/)' },
  { symbol: 'MX$', label: 'Peso Mex. (MX$)' },
];

export function OnboardingPage() {
  const { user, createStore, signOut, isDemoMode } = useApp();
  const [step, setStep] = useState<1 | 2>(1);
  const [logoShape, setLogoShape] = useState<'rounded' | 'circle'>('rounded');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [name, setName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [enableDualCurrency, setEnableDualCurrency] = useState(false);
  const [secondaryCurrency, setSecondaryCurrency] = useState('Bs');
  const [exchangeRate, setExchangeRate] = useState('36.50');
  const [receiptFooter, setReceiptFooter] = useState(
    '¡Gracias por su compra! No se aceptan devoluciones en licores abiertos.'
  );
  const [loadDemoCatalog, setLoadDemoCatalog] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingLogo(true);
    try {
      const url = await uploadImageAsset(file, 'logos', user.id, isDemoMode);
      setLogoUrl(url);
      toast.success('Logo cargado correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo subir el logo');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleNextStep = () => {
    if (!name.trim()) {
      toast.error('Ingresa el nombre de tu comercio para continuar.');
      return;
    }
    setStep(2);
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setStep(1);
      toast.error('El nombre del comercio es obligatorio.');
      return;
    }

    const parsedRate = parseFloat(exchangeRate);
    if (enableDualCurrency && (Number.isNaN(parsedRate) || parsedRate <= 0)) {
      toast.error('Ingresa una tasa de cambio válida mayor a 0.');
      return;
    }

    setSubmitting(true);
    try {
      await createStore(
        {
          name: name.trim(),
          logo_url: logoUrl,
          tax_id: taxId.trim(),
          phone: phone.trim(),
          address: address.trim(),
          currency_symbol: currencySymbol.trim() || '$',
          secondary_currency_symbol: enableDualCurrency ? secondaryCurrency.trim() || 'Bs' : null,
          exchange_rate: enableDualCurrency ? parsedRate : null,
          receipt_footer: receiptFooter.trim() || '¡Gracias por su compra!',
        },
        loadDemoCatalog
      );
      toast.success(
        loadDemoCatalog
          ? '¡Comercio configurado con catálogo de ejemplo listo para probar!'
          : '¡Comercio configurado exitosamente!'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al crear el comercio');
    } finally {
      setSubmitting(false);
    }
  };

  const rateNum = parseFloat(exchangeRate);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <StoreIcon className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-extrabold text-slate-900">
                Kiosko<span className="text-indigo-600">POS</span>
              </span>
              <p className="text-[11px] text-slate-500">Asistente de configuración inicial</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => signOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            Salir
          </button>
        </div>
      </header>

      {/* Main Wizard */}
      <div className="flex-1 px-4 py-8 sm:py-12">
        <div className="mx-auto max-w-2xl">
          {/* Step Indicator */}
          <div className="mb-8 flex items-center justify-center gap-4">
            <div className="flex items-center gap-2">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                  step >= 1
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                {step > 1 ? <Check className="h-4 w-4" /> : '1'}
              </div>
              <span className="text-sm font-semibold text-slate-800">Datos y Logo</span>
            </div>

            <div className={`h-0.5 w-14 rounded-full ${step === 2 ? 'bg-indigo-600' : 'bg-slate-200'}`} />

            <div className="flex items-center gap-2">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                  step === 2
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-200 text-slate-500'
                }`}
              >
                2
              </div>
              <span
                className={`text-sm font-semibold ${
                  step === 2 ? 'text-slate-800' : 'text-slate-400'
                }`}
              >
                Moneda y Catálogo
              </span>
            </div>
          </div>

          <form onSubmit={handleFinish} className="card overflow-hidden">
            {step === 1 ? (
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Building2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Identidad de tu Comercio</h2>
                    <p className="text-sm text-slate-500">
                      Tu logo y datos aparecerán en la barra lateral, en el POS y en los tickets de venta.
                    </p>
                  </div>
                </div>

                {/* Logo Uploader with circular/square preview toggle */}
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5">
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <div className="relative">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt="Logo del comercio"
                          className={`h-24 w-24 object-cover border-2 border-white shadow-md ${
                            logoShape === 'circle' ? 'rounded-full' : 'rounded-2xl'
                          }`}
                        />
                      ) : (
                        <div
                          className={`flex h-24 w-24 items-center justify-center bg-white border border-slate-200 text-slate-300 shadow-xs ${
                            logoShape === 'circle' ? 'rounded-full' : 'rounded-2xl'
                          }`}
                        >
                          <ImageIcon className="h-9 w-9" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 text-center sm:text-left space-y-2.5">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">Logo del Comercio</p>
                        <p className="text-xs text-slate-500">
                          PNG, JPG o WebP (máx. 5 MB). Se guarda en Supabase Storage.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploadingLogo}
                          onClick={() => fileInputRef.current?.click()}
                          className="btn-secondary py-1.5 px-3 text-xs"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          {uploadingLogo ? 'Subiendo...' : logoUrl ? 'Cambiar Logo' : 'Subir Logo'}
                        </button>
                        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setLogoShape('rounded')}
                            className={`rounded-md px-2 py-1 font-medium ${
                              logoShape === 'rounded'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'text-slate-500'
                            }`}
                          >
                            Cuadrada
                          </button>
                          <button
                            type="button"
                            onClick={() => setLogoShape('circle')}
                            className={`rounded-md px-2 py-1 font-medium ${
                              logoShape === 'circle'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'text-slate-500'
                            }`}
                          >
                            Circular
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Store Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Nombre del Comercio *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ej. Bodega y Licorería La Esquina"
                      className="input-field"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Documento Fiscal (RIF / NIT / CNPJ)
                    </label>
                    <input
                      type="text"
                      value={taxId}
                      onChange={(e) => setTaxId(e.target.value)}
                      placeholder="Ej. J-40123456-7"
                      className="input-field"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Teléfono / WhatsApp
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Ej. +58 412 555 0199"
                      className="input-field"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Dirección del Local
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Ej. Av. Bolívar c/c Calle 5, Local #2"
                      className="input-field"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button type="button" onClick={handleNextStep} className="btn-primary px-6">
                    Continuar
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 sm:p-8 space-y-6">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Coins className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Moneda y Preferencias de Caja</h2>
                    <p className="text-sm text-slate-500">
                      Configura tu moneda principal y activa la tasa secundaria si muestras precios duales.
                    </p>
                  </div>
                </div>

                {/* Primary currency presets */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-2">
                    Moneda Principal
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-3">
                    {CURRENCY_PRESETS.map((preset) => (
                      <button
                        key={preset.symbol}
                        type="button"
                        onClick={() => setCurrencySymbol(preset.symbol)}
                        className={`rounded-xl border px-2 py-2.5 text-center transition ${
                          currencySymbol === preset.symbol
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-500/20'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-base font-extrabold">{preset.symbol}</div>
                        <div className="text-[10px] truncate">{preset.label.split(' ')[0]}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dual currency toggle */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">
                        Precios Duales / Tasa de Cambio Secundaria (Opcional)
                      </p>
                      <p className="text-xs text-slate-500">
                        Muestra automáticamente la conversión en el POS y en los tickets.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enableDualCurrency}
                      onClick={() => setEnableDualCurrency((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${
                        enableDualCurrency ? 'bg-indigo-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                          enableDualCurrency ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {enableDualCurrency && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Símbolo Moneda Secundaria
                        </label>
                        <input
                          type="text"
                          value={secondaryCurrency}
                          onChange={(e) => setSecondaryCurrency(e.target.value)}
                          placeholder="Ej. Bs"
                          className="input-field"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tasa (1 {currencySymbol} equivale a)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.0001"
                          value={exchangeRate}
                          onChange={(e) => setExchangeRate(e.target.value)}
                          placeholder="Ej. 36.50"
                          className="input-field"
                        />
                      </div>
                      {!Number.isNaN(rateNum) && rateNum > 0 && (
                        <div className="sm:col-span-2 rounded-lg bg-white border border-indigo-100 px-3 py-2 text-xs text-indigo-800 flex items-center justify-between">
                          <span>Vista previa en caja:</span>
                          <span className="font-bold">
                            {formatCurrency(10, currencySymbol)} ≈{' '}
                            {formatCurrency(10 * rateNum, secondaryCurrency || 'Bs')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Receipt footer */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Pie de página del Ticket
                  </label>
                  <textarea
                    rows={2}
                    value={receiptFooter}
                    onChange={(e) => setReceiptFooter(e.target.value)}
                    className="input-field resize-none"
                  />
                </div>

                {/* Optional Demo Catalog */}
                <label className="flex items-start gap-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 cursor-pointer hover:bg-emerald-50 transition">
                  <input
                    type="checkbox"
                    checked={loadDemoCatalog}
                    onChange={(e) => setLoadDemoCatalog(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                  />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                      <Sparkles className="h-4 w-4 text-emerald-600" />
                      Cargar catálogo de ejemplo para Bodega / Licorería
                    </div>
                    <p className="mt-0.5 text-xs text-emerald-800/80">
                      Incluye 16 productos realistas (Bebidas, Licores, Víveres, Charcutería, Limpieza), clientes de prueba e historial de 7 días para explorar todas las funciones al instante.
                    </p>
                  </div>
                </label>

                <div className="flex items-center justify-between pt-2">
                  <button type="button" onClick={() => setStep(1)} className="btn-secondary">
                    <ArrowLeft className="h-4 w-4" />
                    Atrás
                  </button>
                  <button type="submit" disabled={submitting} className="btn-primary px-6">
                    {submitting ? 'Configurando comercio...' : 'Finalizar y Abrir POS'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
