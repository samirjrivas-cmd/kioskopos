import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Image as ImageIcon,
  Layers,
  Package,
  Plus,
  Save,
  Shuffle,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { uploadImageAsset } from '@/lib/supabase';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { UnitType } from '@/types/database';
import {
  calculateRealProfitability,
  formatCurrency,
  formatLocalAmount,
  formatRateNumber,
  formatSecondaryCurrency,
  formatStock,
  generateBarcode,
  getLocalCurrencySymbol,
  getStoreRate,
  isDecimalUnit,
  roundMoney,
  UNIT_LABELS,
} from '@/utils/format';

const CATEGORY_COLORS = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#64748B',
];

export function ProductFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const navigate = useNavigate();

  const { user, store, categories, products, isDemoMode, addProduct, editProduct, addCategory } =
    useApp();

  const existingProduct = isEditing ? products.find((p) => p.id === id) : undefined;

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [barcode, setBarcode] = useState('');
  const [unitType, setUnitType] = useState<UnitType>('unit');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);

  // Bidirectional smart pricing states
  const [costPrice, setCostPrice] = useState<string>('0');
  const [profitMargin, setProfitMargin] = useState<string>('30');
  const [salePrice, setSalePrice] = useState<string>('0');

  // Optional wholesale pricing
  const [enableWholesale, setEnableWholesale] = useState(false);
  const [wholesalePrice, setWholesalePrice] = useState<string>('');
  const [wholesaleMinQty, setWholesaleMinQty] = useState<string>('6');

  // Stock control
  const [currentStock, setCurrentStock] = useState<string>('0');
  const [minStock, setMinStock] = useState<string>('5');

  // Modals & UI states
  const [scannerOpen, setScannerOpen] = useState(false);
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (existingProduct) {
      setName(existingProduct.name);
      setCategoryId(existingProduct.category_id || '');
      setBarcode(existingProduct.barcode || '');
      setUnitType(existingProduct.unit_type);
      setImageUrl(existingProduct.image_url || '');
      setCostPrice(String(existingProduct.cost_price));
      setProfitMargin(String(existingProduct.profit_margin));
      setSalePrice(String(existingProduct.sale_price));
      if (existingProduct.wholesale_price && existingProduct.wholesale_min_qty) {
        setEnableWholesale(true);
        setWholesalePrice(String(existingProduct.wholesale_price));
        setWholesaleMinQty(String(existingProduct.wholesale_min_qty));
      } else {
        setEnableWholesale(false);
        setWholesalePrice('');
        setWholesaleMinQty('6');
      }
      setCurrentStock(String(existingProduct.current_stock));
      setMinStock(String(existingProduct.min_stock));
    }
  }, [existingProduct]);

  // Bidirectional pricing handlers
  const handleCostChange = (raw: string) => {
    setCostPrice(raw);
    const cost = parseFloat(raw);
    const margin = parseFloat(profitMargin);
    if (!Number.isNaN(cost) && cost >= 0 && !Number.isNaN(margin)) {
      const nextSale = roundMoney(cost * (1 + margin / 100));
      setSalePrice(nextSale.toFixed(2));
    }
  };

  const handleMarginChange = (raw: string) => {
    setProfitMargin(raw);
    const cost = parseFloat(costPrice);
    const margin = parseFloat(raw);
    if (!Number.isNaN(cost) && cost >= 0 && !Number.isNaN(margin)) {
      const nextSale = roundMoney(cost * (1 + margin / 100));
      setSalePrice(nextSale.toFixed(2));
    }
  };

  const handleSalePriceChange = (raw: string) => {
    setSalePrice(raw);
    const cost = parseFloat(costPrice);
    const sale = parseFloat(raw);
    if (!Number.isNaN(cost) && cost > 0 && !Number.isNaN(sale)) {
      const nextMargin = roundMoney(((sale - cost) / cost) * 100);
      setProfitMargin(nextMargin.toFixed(2));
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingImage(true);
    try {
      const url = await uploadImageAsset(file, 'products', user.id, isDemoMode);
      setImageUrl(url);
      toast.success('Imagen subida correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error subiendo imagen');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateCategory = async () => {
    if (!newCatName.trim()) {
      toast.error('Ingresa el nombre de la categoría.');
      return;
    }
    try {
      const created = await addCategory(newCatName, newCatColor);
      setCategoryId(created.id);
      setNewCatName('');
      setNewCatOpen(false);
      toast.success(`Categoría "${created.name}" creada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo crear la categoría');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('El nombre del producto es obligatorio.');
      return;
    }

    const costNum = Math.max(0, parseFloat(costPrice) || 0);
    const saleNum = Math.max(0, parseFloat(salePrice) || 0);
    const marginNum = parseFloat(profitMargin) || 0;
    const stockNum = Math.max(0, parseFloat(currentStock) || 0);
    const minStockNum = Math.max(0, parseFloat(minStock) || 0);

    let wPrice: number | null = null;
    let wMinQty: number | null = null;
    if (enableWholesale) {
      const parsedWPrice = parseFloat(wholesalePrice);
      const parsedWQty = parseFloat(wholesaleMinQty);
      if (Number.isNaN(parsedWPrice) || parsedWPrice <= 0 || Number.isNaN(parsedWQty) || parsedWQty <= 0) {
        toast.error('Completa un Precio al Mayor y una cantidad mínima válidos.');
        return;
      }
      wPrice = roundMoney(parsedWPrice);
      wMinQty = parsedWQty;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category_id: categoryId || null,
        barcode: barcode.trim(),
        unit_type: unitType,
        image_url: imageUrl.trim() || null,
        cost_price: roundMoney(costNum),
        profit_margin: roundMoney(marginNum),
        sale_price: roundMoney(saleNum),
        wholesale_price: wPrice,
        wholesale_min_qty: wMinQty,
        current_stock: isDecimalUnit(unitType) ? Number(stockNum.toFixed(3)) : Math.round(stockNum),
        min_stock: isDecimalUnit(unitType) ? Number(minStockNum.toFixed(3)) : Math.round(minStockNum),
        is_active: true,
      };

      if (isEditing && id) {
        await editProduct(id, payload);
        toast.success('Producto actualizado correctamente.');
      } else {
        await addProduct(payload);
        toast.success('Producto creado y agregado al inventario.');
      }
      navigate('/catalogo');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al guardar el producto');
    } finally {
      setSaving(false);
    }
  };

  const currency = store?.currency_symbol || '$';
  const localSymbol = getLocalCurrencySymbol(store);
  const bcvRate = getStoreRate(store, 'bcv');
  const usdtRate = getStoreRate(store, 'usdt');
  const costVal = parseFloat(costPrice) || 0;
  const marginVal = parseFloat(profitMargin) || 0;
  const saleVal = parseFloat(salePrice) || 0;
  const unitProfit = roundMoney(saleVal - costVal);
  const profitability = calculateRealProfitability(costVal, saleVal, bcvRate, usdtRate, marginVal);
  const dualSalePreview = formatSecondaryCurrency(saleVal, store);
  const selectedCategory = categories.find((c) => c.id === categoryId);
  const allowDecimals = isDecimalUnit(unitType);

  const handleProtectBcvMargin = () => {
    if (profitability.suggestedBcvSaleUsd > 0) {
      handleSalePriceChange(profitability.suggestedBcvSaleUsd.toFixed(2));
      toast.info(
        `Precio ajustado a ${formatCurrency(profitability.suggestedBcvSaleUsd, currency)} para cubrir reposición USDT al cobrar a BCV.`
      );
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 pb-10">
      {/* Top Action Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/catalogo')}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 shadow-xs"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              {isEditing ? 'Editar Producto' : 'Nuevo Producto'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Configura código, precios inteligentes y control de stock
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/catalogo')}
            className="btn-secondary"
          >
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="btn-primary px-5">
            <Save className="h-4 w-4" />
            {saving ? 'Guardando...' : isEditing ? 'Guardar Cambios' : 'Guardar Producto'}
          </button>
        </div>
      </div>

      {/* 2-Column Wink Style Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Column (2/3) */}
        <div className="space-y-6 lg:col-span-2">
          {/* Card 1: Basic Info */}
          <div className="card p-6 space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Tag className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">Información General</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nombre del Producto *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Cerveza Pilsen Lata 355ml, Harina PAN 1kg..."
                  className="input-field"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">Categoría</label>
                  <button
                    type="button"
                    onClick={() => setNewCatOpen((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    <Plus className="h-3 w-3" />
                    Nueva categoría
                  </button>
                </div>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="input-field"
                >
                  <option value="">Sin categoría</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Unidad de Venta
                </label>
                <select
                  value={unitType}
                  onChange={(e) => setUnitType(e.target.value as UnitType)}
                  className="input-field"
                >
                  {Object.entries(UNIT_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Inline New Category Panel */}
              {newCatOpen && (
                <div className="sm:col-span-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900">Crear Nueva Categoría</span>
                    <button
                      type="button"
                      onClick={() => setNewCatOpen(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Ej. Golosinas, Panadería, Helados..."
                      className="input-field flex-1"
                    />
                    <div className="flex items-center gap-1.5">
                      {CATEGORY_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setNewCatColor(col)}
                          className={`h-6 w-6 rounded-full transition ${
                            newCatColor === col ? 'ring-2 ring-offset-2 ring-slate-900 scale-110' : ''
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateCategory}
                      className="btn-primary py-2 px-3 text-xs shrink-0"
                    >
                      Agregar
                    </button>
                  </div>
                </div>
              )}

              {/* Barcode / SKU */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Código de Barras / SKU (compatible con lector USB y cámara)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      // Prevent USB scanner Enter from prematurely submitting the form
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                    placeholder="Escanea con lector USB o escribe el código..."
                    className="input-field font-mono flex-1"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBarcode(generateBarcode())}
                      className="btn-secondary py-2 px-3 text-xs"
                      title="Generar código EAN-13 aleatorio"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      Generar
                    </button>
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="btn-secondary py-2 px-3 text-xs text-indigo-700 border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/70"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Cámara
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Smart Bidirectional Pricing */}
          <div className="card p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Precios Inteligentes</h2>
              </div>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                Cálculo bidireccional automático
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Costo de Compra ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={costPrice}
                  onChange={(e) => handleCostChange(e.target.value)}
                  className="input-field text-base font-semibold"
                />
                {profitability.replacementCostLocal !== null && (
                  <p className="mt-1 text-[11px] font-medium text-emerald-700">
                    Reposición USDT: {formatCurrency(profitability.replacementCostLocal, localSymbol)}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  % Margen de Ganancia
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    value={profitMargin}
                    onChange={(e) => handleMarginChange(e.target.value)}
                    className="input-field pr-8 text-base font-semibold text-emerald-700"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                    %
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Precio de Venta ({currency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={salePrice}
                  onChange={(e) => handleSalePriceChange(e.target.value)}
                  className="input-field text-base font-extrabold text-indigo-700 border-indigo-200 bg-indigo-50/30"
                />
                {(profitability.saleLocalBcv !== null || profitability.saleLocalUsdt !== null) && (
                  <div className="mt-1 flex flex-wrap gap-x-2 text-[11px] font-medium">
                    {profitability.saleLocalBcv !== null && (
                      <span className="text-indigo-700">
                        BCV: {formatCurrency(profitability.saleLocalBcv, localSymbol)}
                      </span>
                    )}
                    {profitability.saleLocalUsdt !== null && (
                      <span className="text-emerald-700">
                        USDT: {formatCurrency(profitability.saleLocalUsdt, localSymbol)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Live Dual-Rate Real Profitability Summary */}
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">Ganancia nominal (cobro USDT / USD):</span>
                  <span
                    className={`font-extrabold ${
                      unitProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {unitProfit >= 0 ? '+' : ''}
                    {formatCurrency(unitProfit, currency)} ({profitability.nominalMarginPct.toFixed(1)}%)
                  </span>
                </div>
                {profitability.replacementCostLocal !== null && (
                  <span className="text-[11px] font-semibold text-slate-500">
                    Ref. reposición USDT: {localSymbol} {formatRateNumber(usdtRate)}
                  </span>
                )}
              </div>

              {profitability.hasDualSpread && costVal > 0 && (
                <div
                  className={`rounded-lg border px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    profitability.realProfitUsdAtBcv <= 0
                      ? 'border-rose-200 bg-rose-50/80 text-rose-800'
                      : profitability.realMarginPctAtBcv < 10
                      ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      Rentabilidad real cobrando a BCV (reposición a USDT):{' '}
                      <span>
                        {profitability.realProfitUsdAtBcv >= 0 ? '+' : ''}
                        {formatCurrency(profitability.realProfitUsdAtBcv, currency)} (
                        {profitability.realMarginPctAtBcv.toFixed(1)}%)
                      </span>
                    </p>
                    <p className="text-[11px] opacity-85">
                      Al cobrar {formatLocalAmount(saleVal, bcvRate, localSymbol)} a BCV ({formatRateNumber(bcvRate)}) y reponer a USDT ({formatRateNumber(usdtRate)}), recibes{' '}
                      <strong>{formatCurrency(profitability.realCollectedUsdtAtBcv, currency)}</strong> reales.
                    </p>
                  </div>

                  {usdtRate > bcvRate &&
                    profitability.suggestedBcvSaleUsd > saleVal + 0.01 &&
                    marginVal > 0 && (
                      <button
                        type="button"
                        onClick={handleProtectBcvMargin}
                        className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 transition shadow-2xs"
                      >
                        Proteger margen ({formatCurrency(profitability.suggestedBcvSaleUsd, currency)})
                      </button>
                    )}
                </div>
              )}
            </div>

            {/* Optional Wholesale Price */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <label className="flex items-center justify-between cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    Activar Precio al Mayor (Opcional)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    El POS aplicará este precio automáticamente cuando el cliente lleve la cantidad mínima.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={enableWholesale}
                  onChange={(e) => setEnableWholesale(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>

              {enableWholesale && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Precio al Mayor ({currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={wholesalePrice}
                      onChange={(e) => setWholesalePrice(e.target.value)}
                      placeholder="Ej. 1.75"
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      A partir de (cantidad mínima)
                    </label>
                    <input
                      type="number"
                      step={allowDecimals ? '0.1' : '1'}
                      min="1"
                      value={wholesaleMinQty}
                      onChange={(e) => setWholesaleMinQty(e.target.value)}
                      placeholder="Ej. 6"
                      className="input-field"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Stock Control */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Layers className="h-4 w-4 text-amber-600" />
              <h2 className="text-sm font-bold text-slate-900">Control de Stock</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Stock Actual {allowDecimals ? '(acepta decimales)' : ''}
                </label>
                <input
                  type="number"
                  step={allowDecimals ? '0.01' : '1'}
                  min="0"
                  required
                  value={currentStock}
                  onChange={(e) => setCurrentStock(e.target.value)}
                  className="input-field font-semibold"
                />
                {isEditing && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Para registrar entradas/mermas con Kardex, usa "Ajustar Stock" desde el catálogo.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Stock Mínimo para Alertas
                </label>
                <input
                  type="number"
                  step={allowDecimals ? '0.01' : '1'}
                  min="0"
                  required
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="input-field font-semibold"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Side Column (1/3): Image Upload + Live POS Preview */}
        <div className="space-y-6">
          <div className="card p-6 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <ImageIcon className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">Imagen del Producto</h2>
            </div>

            <div className="relative flex h-48 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50">
              {imageUrl ? (
                <>
                  <img
                    src={imageUrl}
                    alt="Vista previa"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="absolute top-2 right-2 rounded-full bg-slate-900/70 p-1.5 text-white hover:bg-rose-600 transition"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              ) : (
                <div className="text-center p-4">
                  <Package className="mx-auto h-10 w-10 text-slate-300 mb-2" />
                  <p className="text-xs text-slate-500">Sube una foto o pega una URL</p>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />

            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              className="btn-secondary w-full text-xs"
            >
              <Upload className="h-4 w-4" />
              {uploadingImage ? 'Subiendo imagen...' : 'Subir Imagen desde Archivo'}
            </button>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                O pega URL de imagen
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="input-field text-xs"
              />
            </div>
          </div>

          {/* Live POS Card Preview */}
          <div className="card p-5 space-y-3 bg-slate-50/70">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Vista Previa en Caja POS
            </p>
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="relative h-28 bg-slate-100">
                {imageUrl ? (
                  <img src={imageUrl} alt="Preview" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-300">
                    <Package className="h-8 w-8" />
                  </div>
                )}
                <span className="absolute top-2 right-2 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  {formatStock(parseFloat(currentStock) || 0, unitType)}
                </span>
              </div>
              <div className="p-3">
                {selectedCategory && (
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: selectedCategory.color }}
                  >
                    {selectedCategory.name}
                  </span>
                )}
                <p className="font-bold text-sm text-slate-900 truncate">
                  {name.trim() || 'Nombre del Producto'}
                </p>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-base font-extrabold text-indigo-600">
                    {formatCurrency(saleVal, currency)}
                  </span>
                  {dualSalePreview && (
                    <span className="text-[11px] font-medium text-slate-500">{dualSalePreview}</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setBarcode(code);
          toast.success(`Código detectado: ${code}`);
        }}
      />
    </form>
  );
}
