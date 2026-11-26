import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { MovementType, Product } from '@/types/database';
import { formatStock, isDecimalUnit } from '@/utils/format';

interface InventoryAdjustModalProps {
  product: Product | null;
  defaultType?: Exclude<MovementType, 'sale'>;
  onClose: () => void;
}

export function InventoryAdjustModal({
  product,
  defaultType = 'purchase',
  onClose,
}: InventoryAdjustModalProps) {
  const { adjustInventory } = useApp();
  const [type, setType] = useState<Exclude<MovementType, 'sale'>>(defaultType);
  const [quantity, setQuantity] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (product) {
      setType(defaultType);
      setQuantity(defaultType === 'adjustment' ? String(product.current_stock) : '');
      setReason('');
    }
  }, [product, defaultType]);

  if (!product) return null;

  const allowDecimals = isDecimalUnit(product.unit_type);
  const parsedQty = parseFloat(quantity);
  const validQty = !Number.isNaN(parsedQty) && (type === 'adjustment' ? parsedQty >= 0 : parsedQty > 0);

  const previewNewStock = (() => {
    if (!validQty) return product.current_stock;
    if (type === 'purchase') return Number((product.current_stock + parsedQty).toFixed(3));
    if (type === 'loss') return Math.max(0, Number((product.current_stock - parsedQty).toFixed(3)));
    return Math.max(0, Number(parsedQty.toFixed(3)));
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validQty) {
      toast.error('Ingresa una cantidad válida.');
      return;
    }
    setSaving(true);
    try {
      await adjustInventory(product, type, parsedQty, reason);
      toast.success(`Inventario actualizado: ${product.name}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo ajustar el inventario');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Ajuste Rápido de Inventario</h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[300px]">{product.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Type selector */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setType('purchase');
                setQuantity('');
              }}
              className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition ${
                type === 'purchase'
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowDownLeft className="h-4 w-4" />
              <span>Entrada / Compra</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setType('loss');
                setQuantity('');
              }}
              className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition ${
                type === 'loss'
                  ? 'border-rose-500 bg-rose-50 text-rose-700 ring-2 ring-rose-500/20'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
              <span>Merma / Daño</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setType('adjustment');
                setQuantity(String(product.current_stock));
              }}
              className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition ${
                type === 'adjustment'
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-500/20'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <RefreshCw className="h-4 w-4" />
              <span>Ajuste Manual</span>
            </button>
          </div>

          {/* Quantity */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {type === 'purchase'
                ? 'Cantidad que ingresa'
                : type === 'loss'
                ? 'Cantidad de merma / salida'
                : 'Nuevo stock físico exacto'}
            </label>
            <input
              type="number"
              step={allowDecimals ? '0.01' : '1'}
              min={type === 'adjustment' ? '0' : allowDecimals ? '0.01' : '1'}
              required
              autoFocus
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder={allowDecimals ? 'Ej. 5.5' : 'Ej. 24'}
              className="input-field text-lg font-semibold"
            />
          </div>

          {/* Live Stock Preview */}
          <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Stock Actual</p>
              <p className="text-sm font-bold text-slate-700">
                {formatStock(product.current_stock, product.unit_type)}
              </p>
            </div>
            <div className="text-slate-400 font-bold">→</div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">Nuevo Stock</p>
              <p
                className={`text-base font-bold ${
                  previewNewStock <= product.min_stock ? 'text-amber-600' : 'text-emerald-600'
                }`}
              >
                {formatStock(previewNewStock, product.unit_type)}
              </p>
            </div>
          </div>

          {/* Reason */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Motivo / Referencia (Kardex)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                type === 'purchase'
                  ? 'Ej. Factura #1042 Distribuidora'
                  : type === 'loss'
                  ? 'Ej. Botella rota / Producto vencido'
                  : 'Ej. Conteo físico semanal'
              }
              className="input-field"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={saving || !validQty} className="btn-primary">
              {saving ? 'Guardando...' : 'Confirmar Movimiento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
