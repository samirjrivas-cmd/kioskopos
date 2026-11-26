import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Coins,
  Image as ImageIcon,
  Plus,
  Receipt,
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
import { formatCurrency } from '@/utils/format';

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
  const [enableDual, setEnableDual] = useState(false);
  const [secondaryCurrency, setSecondaryCurrency] = useState('Bs');
  const [exchangeRate, setExchangeRate] = useState('36.50');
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
      if (store.secondary_currency_symbol && store.exchange_rate) {
        setEnableDual(true);
        setSecondaryCurrency(store.secondary_currency_symbol);
        setExchangeRate(String(store.exchange_rate));
      } else {
        setEnableDual(false);
        setSecondaryCurrency('Bs');
        setExchangeRate('36.50');
      }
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
    const parsedRate = parseFloat(exchangeRate);
    if (enableDual && (Number.isNaN(parsedRate) || parsedRate <= 0)) {
      toast.error('Ingresa una tasa de cambio válida mayor a 0.');
      return;
    }

    setSaving(true);
    try {
      await updateStore({
        name: name.trim(),
        logo_url: logoUrl,
        tax_id: taxId.trim(),
        phone: phone.trim(),
        address: address.trim(),
        currency_symbol: currencySymbol.trim() || '$',
        secondary_currency_symbol: enableDual ? secondaryCurrency.trim() || 'Bs' : null,
        exchange_rate: enableDual ? parsedRate : null,
        receipt_footer: receiptFooter.trim() || '¡Gracias por su compra!',
      });
      toast.success('Configuración del comercio guardada correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error guardando configuración');
    } finally {
      setSaving(false);
    }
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

  const rateNum = parseFloat(exchangeRate);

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

          {/* Card 2: Currency & Exchange Rate */}
          <div className="card p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Coins className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">Monedas y Tasa de Cambio</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Símbolo Moneda Principal
                </label>
                <input
                  type="text"
                  required
                  value={currencySymbol}
                  onChange={(e) => setCurrencySymbol(e.target.value)}
                  placeholder="$, Bs, R$, COP..."
                  className="input-field font-bold"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">Moneda Secundaria Dual</p>
                  <p className="text-[11px] text-slate-500">Conversión automática en POS</p>
                </div>
                <input
                  type="checkbox"
                  checked={enableDual}
                  onChange={(e) => setEnableDual(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </div>

              {enableDual && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Símbolo Moneda Secundaria
                    </label>
                    <input
                      type="text"
                      value={secondaryCurrency}
                      onChange={(e) => setSecondaryCurrency(e.target.value)}
                      placeholder="Bs"
                      className="input-field font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tasa de Cambio (1 {currencySymbol} =)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.0001"
                      value={exchangeRate}
                      onChange={(e) => setExchangeRate(e.target.value)}
                      className="input-field font-bold text-indigo-700"
                    />
                  </div>
                </>
              )}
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
                {enableDual && !Number.isNaN(rateNum) && rateNum > 0 && (
                  <div className="flex justify-between text-[10px] text-slate-500">
                    <span>Ref. ({secondaryCurrency})</span>
                    <span>{formatCurrency(2.2 * rateNum, secondaryCurrency)}</span>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                {receiptFooter || '¡Gracias por su compra!'}
              </p>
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
