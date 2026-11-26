import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Edit3,
  History,
  LayoutGrid,
  List,
  Package,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { InventoryAdjustModal } from '@/components/InventoryAdjustModal';
import { TableSkeleton } from '@/components/Skeleton';
import { MovementType, Product } from '@/types/database';
import {
  calculateRealProfitability,
  formatCurrency,
  formatDateTime,
  formatLocalAmount,
  formatStock,
  getLocalCurrencySymbol,
  getStoreRate,
  UNIT_SHORT,
} from '@/utils/format';

export function CatalogPage() {
  const {
    store,
    categories,
    products,
    movements,
    dataLoading,
    removeProduct,
    loadDemoCatalog,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<'products' | 'kardex'>('products');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [stockFilter, setStockFilter] = useState<string>(searchParams.get('stock') || 'all');
  const [kardexTypeFilter, setKardexTypeFilter] = useState<string>('all');
  const [kardexProductFilter, setKardexProductFilter] = useState<string>('all');
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [seeding, setSeeding] = useState(false);

  const currency = store?.currency_symbol || '$';
  const localSymbol = getLocalCurrencySymbol(store);
  const bcvRate = getStoreRate(store, 'bcv');
  const usdtRate = getStoreRate(store, 'usdt');

  const categoryMap = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const c of categories) {
      map.set(c.id, { name: c.name, color: c.color });
    }
    return map;
  }, [categories]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;

      if (stockFilter === 'available' && p.current_stock <= p.min_stock) return false;
      if (stockFilter === 'low' && (p.current_stock <= 0 || p.current_stock > p.min_stock))
        return false;
      if (stockFilter === 'out' && p.current_stock > 0) return false;

      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchBarcode = (p.barcode || '').toLowerCase().includes(q);
        if (!matchName && !matchBarcode) return false;
      }
      return true;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (kardexTypeFilter !== 'all' && m.type !== kardexTypeFilter) return false;
      if (kardexProductFilter !== 'all' && m.product_id !== kardexProductFilter) return false;
      return true;
    });
  }, [movements, kardexTypeFilter, kardexProductFilter]);

  const handleStockFilterChange = (val: string) => {
    setStockFilter(val);
    if (val === 'all') {
      searchParams.delete('stock');
    } else {
      searchParams.set('stock', val);
    }
    setSearchParams(searchParams, { replace: true });
  };

  const handleDelete = async (product: Product) => {
    const confirmed = window.confirm(
      `¿Eliminar "${product.name}" del catálogo? Esta acción no se puede deshacer.`
    );
    if (!confirmed) return;
    try {
      await removeProduct(product.id);
      toast.success('Producto eliminado del catálogo.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar el producto');
    }
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      await loadDemoCatalog();
      toast.success('Catálogo de ejemplo cargado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar ejemplo');
    } finally {
      setSeeding(false);
    }
  };

  const renderStockBadge = (p: Product) => {
    if (p.current_stock <= 0) {
      return (
        <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 border border-rose-200">
          Agotado
        </span>
      );
    }
    if (p.current_stock <= p.min_stock) {
      return (
        <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 border border-amber-200">
          Bajo ({formatStock(p.current_stock, p.unit_type)})
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
        {formatStock(p.current_stock, p.unit_type)}
      </span>
    );
  };

  const renderMovementBadge = (type: MovementType) => {
    const map: Record<MovementType, { label: string; cls: string }> = {
      purchase: { label: 'Entrada / Compra', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      sale: { label: 'Venta POS', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
      loss: { label: 'Merma / Daño', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
      adjustment: { label: 'Ajuste Manual', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
    };
    const item = map[type];
    return (
      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${item.cls}`}>
        {item.label}
      </span>
    );
  };

  if (dataLoading) {
    return <TableSkeleton rows={7} />;
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Catálogo e Inventario
          </h1>
          <p className="text-sm text-slate-500">
            Gestiona precios, márgenes, stock y trazabilidad Kardex al estilo Wink POS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'products'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              Productos ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('kardex')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'kardex'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Kardex ({movements.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/catalogo/productos/nuevo')}
            className="btn-primary shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Nuevo Producto
          </button>
        </div>
      </div>

      {activeTab === 'products' ? (
        <>
          {/* Filter Bar */}
          <div className="card p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nombre o código de barras..."
                className="input-field pl-10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="h-4 w-4 text-slate-400 hidden sm:block" />
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="input-field py-2 text-xs w-auto min-w-[140px]"
                >
                  <option value="all">Todas las categorías</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={stockFilter}
                onChange={(e) => handleStockFilterChange(e.target.value)}
                className="input-field py-2 text-xs w-auto min-w-[135px]"
              >
                <option value="all">Todo el stock</option>
                <option value="available">Disponible</option>
                <option value="low">Stock Bajo</option>
                <option value="out">Agotado</option>
              </select>

              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Vista de Tabla"
                  className={`rounded-md p-1.5 transition ${
                    viewMode === 'table'
                      ? 'bg-white text-indigo-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title="Vista de Cuadrícula"
                  className={`rounded-md p-1.5 transition ${
                    viewMode === 'grid'
                      ? 'bg-white text-indigo-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Products Display */}
          {products.length === 0 ? (
            <div className="card p-12 text-center flex flex-col items-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 mb-4">
                <Package className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900">Tu catálogo está vacío</h3>
              <p className="mt-1 text-sm text-slate-500 max-w-md">
                Agrega tu primer producto manualmente o carga nuestro catálogo de ejemplo para Bodega y Licorería.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('/catalogo/productos/nuevo')}
                  className="btn-primary"
                >
                  <Plus className="h-4 w-4" />
                  Crear Primer Producto
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedDemo}
                  className="btn-emerald"
                >
                  <Sparkles className="h-4 w-4" />
                  {seeding ? 'Cargando...' : 'Cargar catálogo de ejemplo'}
                </button>
              </div>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="card p-10 text-center text-sm text-slate-500">
              No se encontraron productos que coincidan con los filtros seleccionados.
            </div>
          ) : viewMode === 'table' ? (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3.5">Producto</th>
                      <th className="px-4 py-3.5">Categoría</th>
                      <th className="px-4 py-3.5 text-right">Costo</th>
                      <th className="px-4 py-3.5 text-right">Margen</th>
                      <th className="px-4 py-3.5 text-right">Precio Venta</th>
                      <th className="px-4 py-3.5 text-center">Stock</th>
                      <th className="px-5 py-3.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((p) => {
                      const cat = p.category_id ? categoryMap.get(p.category_id) : null;
                      const prof = calculateRealProfitability(
                        p.cost_price,
                        p.sale_price,
                        bcvRate,
                        usdtRate
                      );
                      const bcvSaleText = formatLocalAmount(p.sale_price, bcvRate, localSymbol);
                      const usdtSaleText = formatLocalAmount(p.sale_price, usdtRate, localSymbol);
                      const costUsdtText = formatLocalAmount(p.cost_price, usdtRate, localSymbol);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 transition">
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              {p.image_url ? (
                                <img
                                  src={p.image_url}
                                  alt={p.name}
                                  className="h-11 w-11 rounded-xl object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                                  <Package className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 truncate max-w-[260px]">
                                  {p.name}
                                </p>
                                <div className="flex items-center gap-2 text-xs text-slate-400">
                                  <span className="font-mono">{p.barcode || 'Sin código'}</span>
                                  <span>·</span>
                                  <span>{UNIT_SHORT[p.unit_type]}</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            {cat ? (
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                                style={{
                                  backgroundColor: `${cat.color}18`,
                                  color: cat.color,
                                }}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: cat.color }}
                                />
                                {cat.name}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">Sin categoría</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right text-xs font-medium text-slate-600">
                            <p>{formatCurrency(p.cost_price, currency)}</p>
                            {costUsdtText && (
                              <p className="text-[10px] text-emerald-700 font-semibold">
                                Rep. {costUsdtText}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <span className="inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                              +{p.profit_margin.toFixed(1)}%
                            </span>
                            {prof.hasDualSpread && p.cost_price > 0 && usdtRate !== bcvRate && (
                              <p
                                title="Rentabilidad real cobrando a BCV con reposición a tasa USDT"
                                className={`mt-0.5 text-[10px] font-bold ${
                                  prof.realMarginPctAtBcv <= 0
                                    ? 'text-rose-600'
                                    : prof.realMarginPctAtBcv < 10
                                    ? 'text-amber-600'
                                    : 'text-slate-500'
                                }`}
                              >
                                Real BCV: {prof.realMarginPctAtBcv >= 0 ? '+' : ''}
                                {prof.realMarginPctAtBcv.toFixed(1)}%
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <p className="font-bold text-slate-900">
                              {formatCurrency(p.sale_price, currency)}
                            </p>
                            {bcvSaleText && (
                              <p className="text-[10px] text-indigo-600 font-semibold">
                                BCV: {bcvSaleText}
                              </p>
                            )}
                            {usdtSaleText && (
                              <p className="text-[10px] text-emerald-700 font-medium">
                                USDT: {usdtSaleText}
                              </p>
                            )}
                            {p.wholesale_price && p.wholesale_min_qty && (
                              <p className="text-[10px] text-emerald-700 font-medium">
                                Mayor: {formatCurrency(p.wholesale_price, currency)} (≥{p.wholesale_min_qty})
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-center">{renderStockBadge(p)}</td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setAdjustProduct(p)}
                                title="Ajustar Inventario"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 hover:border-indigo-200 transition"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Stock
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/catalogo/productos/${p.id}/editar`)}
                                title="Editar Producto"
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(p)}
                                title="Eliminar Producto"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Grid View */
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredProducts.map((p) => {
                const cat = p.category_id ? categoryMap.get(p.category_id) : null;
                const prof = calculateRealProfitability(
                  p.cost_price,
                  p.sale_price,
                  bcvRate,
                  usdtRate
                );
                const bcvSaleText = formatLocalAmount(p.sale_price, bcvRate, localSymbol);
                const usdtSaleText = formatLocalAmount(p.sale_price, usdtRate, localSymbol);
                return (
                  <div
                    key={p.id}
                    className="card overflow-hidden flex flex-col transition hover:shadow-soft hover:border-indigo-200"
                  >
                    <div className="relative h-40 bg-slate-100 overflow-hidden">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                          <Package className="h-12 w-12" />
                        </div>
                      )}
                      <div className="absolute top-2.5 right-2.5">{renderStockBadge(p)}</div>
                      {cat && (
                        <span
                          className="absolute bottom-2.5 left-2.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold shadow-xs backdrop-blur-xs"
                          style={{ color: cat.color }}
                        >
                          {cat.name}
                        </span>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm line-clamp-2">{p.name}</h3>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {p.barcode || 'Sin código'} · {UNIT_SHORT[p.unit_type]}
                        </p>
                      </div>

                      <div className="flex items-end justify-between border-t border-slate-100 pt-3">
                        <div>
                          <p className="text-lg font-extrabold text-slate-900">
                            {formatCurrency(p.sale_price, currency)}
                          </p>
                          {bcvSaleText && (
                            <p className="text-[10px] font-semibold text-indigo-600">
                              BCV: {bcvSaleText}
                            </p>
                          )}
                          {usdtSaleText && (
                            <p className="text-[10px] font-medium text-emerald-700">
                              USDT: {usdtSaleText}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="inline-flex rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                            +{p.profit_margin.toFixed(0)}% margen
                          </span>
                          {prof.hasDualSpread && p.cost_price > 0 && usdtRate !== bcvRate && (
                            <p
                              className={`mt-0.5 text-[10px] font-bold ${
                                prof.realMarginPctAtBcv <= 0
                                  ? 'text-rose-600'
                                  : prof.realMarginPctAtBcv < 10
                                  ? 'text-amber-600'
                                  : 'text-slate-500'
                              }`}
                            >
                              Real BCV: {prof.realMarginPctAtBcv >= 0 ? '+' : ''}
                              {prof.realMarginPctAtBcv.toFixed(0)}%
                            </p>
                          )}
                          {p.wholesale_price && p.wholesale_min_qty && (
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              Mayor: {formatCurrency(p.wholesale_price, currency)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setAdjustProduct(p)}
                          className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Ajustar Stock
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/catalogo/productos/${p.id}/editar`)}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* KARDEX TAB */
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-center gap-3">
            <select
              value={kardexTypeFilter}
              onChange={(e) => setKardexTypeFilter(e.target.value)}
              className="input-field py-2 text-xs w-auto min-w-[170px]"
            >
              <option value="all">Todos los movimientos</option>
              <option value="purchase">Entradas / Compras</option>
              <option value="sale">Salidas por Venta</option>
              <option value="loss">Mermas / Daños</option>
              <option value="adjustment">Ajustes Manuales</option>
            </select>

            <select
              value={kardexProductFilter}
              onChange={(e) => setKardexProductFilter(e.target.value)}
              className="input-field py-2 text-xs w-auto min-w-[220px]"
            >
              <option value="all">Todos los productos</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="card overflow-hidden">
            {filteredMovements.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No hay movimientos de inventario registrados con los filtros actuales.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Fecha y Hora</th>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3 text-right">Variación</th>
                      <th className="px-4 py-3 text-right">Stock Ant → Nuevo</th>
                      <th className="px-5 py-3">Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMovements.map((m) => {
                      const prod = productMap.get(m.product_id);
                      const isPositive = m.quantity > 0;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                            {formatDateTime(m.created_at)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800 text-xs">
                            {prod ? prod.name : 'Producto eliminado'}
                          </td>
                          <td className="px-4 py-3">{renderMovementBadge(m.type)}</td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-0.5 text-xs font-bold ${
                                isPositive ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              {isPositive ? (
                                <ArrowDownLeft className="h-3.5 w-3.5" />
                              ) : (
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              )}
                              {isPositive ? `+${m.quantity}` : m.quantity}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right text-xs text-slate-600 font-mono whitespace-nowrap">
                            {m.previous_stock} → <strong className="text-slate-900">{m.new_stock}</strong>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">
                            {m.reason || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <InventoryAdjustModal
        product={adjustProduct}
        onClose={() => setAdjustProduct(null)}
      />
    </div>
  );
}
