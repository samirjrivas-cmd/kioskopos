import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Clock,
  Coins,
  Image as ImageIcon,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Sparkles,
  Store as StoreIcon,
  Tags,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { uploadImageAsset } from '@/lib/supabase';
import { RateType } from '@/types/database';
import {
  formatCurrency,
  formatRateNumber,
  formatRateUpdatedAt,
  getStoreRate,
  RATE_TYPE_SHORT,
} from '@/utils/format';

const CATEGORY_COLORS = [
  '#0EA5E9',
  '#8B5CF6',
  '#F59E0B',
  '#10B981',
  '#EF4444',
  '#4F46E5',
  '#EC4899',
  '#64748B',
];

export function SettingsPage() {
  const {
    user,
    store,
    categories,
    isDemoMode,
    syncingRates,
    rateSyncWarning,
    syncExchangeRates,
    updateStore,
    addCategory,
    removeCategory,
    loadDemoCatalog,
  } = useApp();

  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [taxId, setTaxId] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [secondaryCurrency, setSecondaryCurrency] = useState('Bs.');
  const [bcvRate, setBcvRate] = useState('0');
  const [usdtRate, setUsdtRate] = useState('0');
  const [defaultPosRateType, setDefaultPosRateType] = useState<RateType>('bcv');
  const [receiptFooter, setReceiptFooter] = useState('');

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Category manager
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (store) {
      setName(store.name);
      setLogoUrl(store.logo_url);
      setTaxId(store.tax_id || '');
      setPhone(store.phone || '');
      setAddress(store.address || '');
      setCurrencySymbol(store.currency_symbol || '$');
      setSecondaryCurrency(store.secondary_currency_symbol || 'Bs.');
      const resolvedBcv = getStoreRate(store, 'bcv');
      const resolvedUsdt = getStoreRate(store, 'usdt');
      setBcvRate(resolvedBcv > 0 ? String(resolvedBcv) : '');
      setUsdtRate(resolvedUsdt > 0 ? String(resolvedUsdt) : '');
      setDefaultPosRateType(store.default_pos_rate_type || 'bcv');
      setReceiptFooter(store.receipt_footer || '');
    }
  }, [store]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingLogo(true);
    try {
      const url = await uploadImageAsset(file, 'logos', user.id, isDemoMode);
      setLogoUrl(url);
      toast.success('Logo actualizado. Haz clic en Guardar Cambios para aplicarlo.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error subiendo logo');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('El nombre del comercio es obligatorio.');
      return;
    }

    const parsedBcv = bcvRate.trim() === '' ? 0 : parseFloat(bcvRate.replace(',', '.'));
    const parsedUsdt = usdtRate.trim() === '' ? 0 : parseFloat(usdtRate.replace(',', '.'));

    if (Number.isNaN(parsedBcv) || parsedBcv < 0) {
      toast.error('Ingresa una Tasa BCV válida (0 o mayor).');
      return;
    }
    if (Number.isNaN(parsedUsdt) || parsedUsdt < 0) {
      toast.error('Ingresa una Tasa USDT válida (0 o mayor).');
      return;
    }

    const ratesChanged =
      !store ||
      Math.abs(parsedBcv - (store.bcv_rate || 0)) > 0.0001 ||
      Math.abs(parsedUsdt - (store.usdt_rate || 0)) > 0.0001;

    const legacyRate =
      defaultPosRateType === 'usdt'
        ? parsedUsdt > 0
          ? parsedUsdt
          : parsedBcv > 0
          ? parsedBcv
          : null
        : parsedBcv > 0
        ? parsedBcv
        : parsedUsdt > 0
        ? parsedUsdt
        : null;

    setSaving(true);
    try {
      await updateStore({
        name: name.trim(),
        logo_url: logoUrl,
        tax_id: taxId.trim(),
        phone: phone.trim(),
        address: address.trim(),
        currency_symbol: currencySymbol.trim() || '$',
        secondary_currency_symbol: secondaryCurrency.trim() || 'Bs.',
        exchange_rate: legacyRate,
        bcv_rate: parsedBcv,
        usdt_rate: parsedUsdt,
        rates_updated_at: ratesChanged ? new Date().toISOString() : store?.rates_updated_at || null,
        default_pos_rate_type: defaultPosRateType,
        receipt_footer: receiptFooter.trim() || '¡Gracias por su compra!',
      });
      toast.success('Configuración y tasas guardadas correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error guardando configuración');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncNow = async () => {
    await syncExchangeRates({ silent: false });
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await addCategory(newCatName, newCatColor);
      setNewCatName('');
      toast.success('Categoría agregada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo agregar la categoría');
    }
  };

  const handleDeleteCategory = async (id: string, catName: string) => {
    if (!window.confirm(`¿Eliminar la categoría "${catName}"?`)) return;
    try {
      await removeCategory(id);
      toast.success('Categoría eliminada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar');
    }
  };

  const handleLoadDemo = async () => {
    if (
      !window.confirm(
        '¿Deseas cargar los productos, clientes y ventas de ejemplo para Bodega/Licorería?'
      )
    )
      return;
    setSeeding(true);
    try {
      await loadDemoCatalog();
      toast.success('Datos de demostración cargados correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error cargando datos de ejemplo');
    } finally {
      setSeeding(false);
    }
  };

  const bcvNum = parseFloat(bcvRate.replace(',', '.')) || 0;
  const usdtNum = parseFloat(usdtRate.replace(',', '.')) || 0;
  const activePreviewRate =
    defaultPosRateType === 'usdt'
      ? usdtNum > 0
        ? usdtNum
        : bcvNum
      : bcvNum > 0
      ? bcvNum
      : usdtNum;
  const spreadPct =
    bcvNum > 0 && usdtNum > 0 ? ((usdtNum - bcvNum) / bcvNum) * 100 : null;

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          Configuración del Comercio
        </h1>
        <p className="text-sm text-slate-500">
          Personaliza el logo, datos fiscales, monedas, tasa de cambio y tickets de tu negocio.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Settings Form */}
        <form onSubmit={handleSave} className="space-y-6 lg:col-span-2">
          {/* Card 1: Branding & Fiscal Info */}
          <div className="card p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Building2 className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">Identidad y Datos Fiscales</h2>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5 rounded-xl bg-slate-50 border border-slate-200/80 p-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={name}
                  className="h-20 w-20 rounded-2xl object-cover border border-slate-200 shadow-xs"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white border border-slate-200 text-slate-300">
                  <ImageIcon className="h-8 w-8" />
                </div>
              )}
              <div className="text-center sm:text-left space-y-2">
                <p className="text-sm font-bold text-slate-800">Logo del Comercio</p>
                <p className="text-xs text-slate-500">
                  Se muestra en la barra lateral, en el POS y en los tickets impresos.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => fileInputRef.current?.click()}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingLogo ? 'Subiendo...' : 'Cambiar Logo'}
                  </button>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl(null)}
                      className="text-xs font-medium text-rose-600 hover:underline px-2"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            </div>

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
                  className="input-field"
                />
              </div>
            </div>
          </div>

          {/* Card 2: Dual Exchange Rate Panel (BCV & USDT) */}
          <div id="tasas" className="card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-emerald-600" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Gestión de Tipo de Cambio Dual (BCV / USDT)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Sincroniza automáticamente o fija manualmente tus tasas de cierre / modo sin internet.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={syncingRates}
                onClick={handleSyncNow}
                className="btn-secondary py-1.5 px-3 text-xs border-indigo-200 bg-indigo-50/60 text-indigo-700 hover:bg-indigo-100"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingRates ? 'animate-spin' : ''}`} />
                {syncingRates ? 'Sincronizando...' : 'Sincronizar Tasas Ahora'}
              </button>
            </div>

            {rateSyncWarning && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>{rateSyncWarning}</span>
              </div>
            )}

            {/* Currency symbols */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Símbolo Moneda Base (USD)
                </label>
                <input
                  type="text"
                  required
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  placeholder="$"
                  className="input-field font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Símbolo Moneda Local
                </label>
                <input
                  type="text"
                  value={secondaryCurrency}
                  onChange={(e) => setSecondaryCurrency(e.target.value)}
                  placeholder="Bs."
                  className="input-field font-bold"
                />
              </div>
            </div>

            {/* Editable BCV and USDT Rates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-indigo-900">
                    Tasa Oficial (BCV)
                  </label>
                  <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                    Banco Central
                  </span>
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    {secondaryCurrency || 'Bs.'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={bcvRate}
                    onChange={(e) => setBcvRate(e.target.value)}
                    placeholder="Ej. 52.40"
                    className="input-field pl-11 text-base font-extrabold text-indigo-800 bg-white"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Ideal para cobros por Punto de Venta bancario, Pago Móvil o Transferencia.
                </p>
              </div>

              <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-emerald-900">
                    Tasa de Mercado (USDT)
                  </label>
                  <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                    Reposición / Binance
                  </span>
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    {secondaryCurrency || 'Bs.'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={usdtRate}
                    onChange={(e) => setUsdtRate(e.target.value)}
                    placeholder="Ej. 61.50"
                    className="input-field pl-11 text-base font-extrabold text-emerald-800 bg-white"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Referencia para reposición de inventario, rentabilidad real y pagos digitales.
                </p>
              </div>
            </div>

            {/* Spread & Timestamp Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                Última actualización:{' '}
                <strong className="text-slate-800">
                  {formatRateUpdatedAt(store?.rates_updated_at)}
                </strong>
              </span>
              {spreadPct !== null && (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    spreadPct > 15
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200/70 text-slate-700'
                  }`}
                >
                  Brecha cambiaria (USDT vs BCV): {spreadPct >= 0 ? '+' : ''}
                  {spreadPct.toFixed(1)}%
                </span>
              )}
            </div>

            {/* Default POS Checkout Rate Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Tasa Predeterminada para Cobros en Caja (POS)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDefaultPosRateType('bcv')}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    defaultPosRateType === 'bcv'
                      ? 'border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-indigo-900">
                      Tasa BCV (Oficial)
                    </span>
                    <span className="text-xs font-bold text-indigo-700">
                      {secondaryCurrency || 'Bs.'} {formatRateNumber(bcvNum)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    La caja abrirá preseleccionada en tasa oficial BCV (podrás alternar en el checkout).
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDefaultPosRateType('usdt')}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    defaultPosRateType === 'usdt'
                      ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-emerald-900">
                      Tasa USDT (Mercado)
                    </span>
                    <span className="text-xs font-bold text-emerald-700">
                      {secondaryCurrency || 'Bs.'} {formatRateNumber(usdtNum)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    La caja abrirá preseleccionada en tasa USDT (podrás alternar en el checkout).
                  </p>
                </button>
              </div>
            </div>
          </div>

          {/* Card 3: Ticket Footer */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Receipt className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">Personalización del Ticket</h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mensaje de Pie de Página en Tickets y Recibos
              </label>
              <textarea
                rows={3}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                placeholder="Ej. ¡Gracias por su compra! No se aceptan devoluciones en licores abiertos."
                className="input-field resize-none"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button type="submit" disabled={saving} className="btn-primary px-6">
                <Save className="h-4 w-4" />
                {saving ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </div>
        </form>

        {/* Right Side Column: Ticket Preview, Categories & Demo Loader */}
        <div className="space-y-6">
          {/* Live Mini Ticket Preview */}
          <div className="card p-5 space-y-3 bg-slate-50/70">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Vista Previa del Ticket
            </p>
            <div className="rounded-xl border border-slate-200 bg-white p-4 font-mono text-[11px] text-slate-700 shadow-xs space-y-2.5 text-center">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={name}
                  className="mx-auto h-11 w-11 rounded-lg object-cover border border-slate-200"
                />
              ) : (
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <StoreIcon className="h-5 w-5" />
                </div>
              )}
              <div>
                <p className="font-extrabold uppercase text-slate-900">{name || 'Mi Comercio'}</p>
                {taxId && <p className="text-[10px] text-slate-500">{taxId}</p>}
                {address && <p className="text-[10px] text-slate-500">{address}</p>}
                {phone && <p className="text-[10px] text-slate-500">Tel: {phone}</p>}
              </div>
              <div className="border-y border-dashed border-slate-300 py-2 text-left space-y-1">
                <div className="flex justify-between">
                  <span>2x Cerveza Pilsen</span>
                  <span className="font-bold">{formatCurrency(2.2, currencySymbol)}</span>
                </div>
                <div className="flex justify-between font-extrabold text-slate-900 pt-1">
                  <span>TOTAL</span>
                  <span>{formatCurrency(2.2, currencySymbol)}</span>
                </div>
                {activePreviewRate > 0 && (
                  <>
                    <div className="flex justify-between text-[10px] text-slate-600 font-semibold">
                      <span>Total ({secondaryCurrency || 'Bs.'})</span>
                      <span>{formatCurrency(2.2 * activePreviewRate, secondaryCurrency || 'Bs.')}</span>
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-400">
                      <span>Tasa {RATE_TYPE_SHORT[defaultPosRateType]}</span>
                      <span>
                        {secondaryCurrency || 'Bs.'} {formatRateNumber(activePreviewRate)}
                      </span>
                    </div>
                  </>
                )}
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                {receiptFooter || '¡Gracias por su compra!'}
              </p>
              <p className="pt-1 text-[9px] text-slate-400">Powered by Kiosco VPOS</p>
            </div>
          </div>

          {/* Categories Manager */}
          <div className="card p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Tags className="h-4 w-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">Categorías del Catálogo</h3>
            </div>

            <form onSubmit={handleAddCategory} className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Nueva categoría..."
                  className="input-field py-2 text-xs flex-1"
                />
                <button type="submit" className="btn-primary py-2 px-3 text-xs">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewCatColor(c)}
                    className={`h-5 w-5 rounded-full transition ${
                      newCatColor === c ? 'ring-2 ring-offset-2 ring-slate-800 scale-110' : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </form>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {categories.map((cat) => (
                <span
                  key={cat.id}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
                  style={{
                    backgroundColor: `${cat.color}15`,
                    borderColor: `${cat.color}40`,
                    color: cat.color,
                  }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat.color }} />
                  {cat.name}
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat.id, cat.name)}
                    className="ml-0.5 opacity-60 hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Demo Data Loader */}
          <div className="card p-5 space-y-3 border-emerald-200 bg-emerald-50/40">
            <div className="flex items-center gap-2 text-emerald-800">
              <Sparkles className="h-4 w-4" />
              <h3 className="text-sm font-bold">Datos de Demostración</h3>
            </div>
            <p className="text-xs text-emerald-800/80 leading-relaxed">
              ¿Deseas poblar tu comercio con productos de prueba (Bebidas, Licores, Víveres, Charcutería), clientes y ventas de ejemplo?
            </p>
            <button
              type="button"
              disabled={seeding}
              onClick={handleLoadDemo}
              className="btn-emerald w-full text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {seeding ? 'Cargando datos...' : 'Cargar catálogo de ejemplo para Bodega/Licorería'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
