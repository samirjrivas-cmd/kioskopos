import { PaymentMethod, Store, UnitType } from '@/types/database';

export function formatCurrency(amount: number, symbol = '$'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);
  return `${symbol} ${formatted}`;
}

export function formatSecondaryCurrency(amount: number, store: Store | null): string | null {
  if (!store?.secondary_currency_symbol || !store.exchange_rate || store.exchange_rate <= 0) {
    return null;
  }
  return formatCurrency(amount * store.exchange_rate, store.secondary_currency_symbol);
}

export function formatStock(qty: number, unitType: UnitType): string {
  const isDecimal = unitType === 'kg' || unitType === 'liter';
  const num = Number.isFinite(qty) ? qty : 0;
  const formatted = isDecimal
    ? Number(num.toFixed(3)).toString()
    : Math.round(num).toString();
  const shortUnit: Record<UnitType, string> = {
    unit: 'und',
    box: 'caja',
    kg: 'kg',
    liter: 'L',
  };
  return `${formatted} ${shortUnit[unitType]}`;
}

export const UNIT_LABELS: Record<UnitType, string> = {
  unit: 'Unidad',
  box: 'Caja / Bulto',
  kg: 'Kilogramo (kg)',
  liter: 'Litro (L)',
};

export const UNIT_SHORT: Record<UnitType, string> = {
  unit: 'Und',
  box: 'Caja',
  kg: 'Kg',
  liter: 'L',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia / Pago Móvil',
  card: 'Punto de Venta / Tarjeta',
  credit: 'Crédito / Fiado',
};

export function isDecimalUnit(unitType: UnitType): boolean {
  return unitType === 'kg' || unitType === 'liter';
}

export function generateBarcode(): string {
  // Generates a valid 13-digit EAN-13 barcode starting with 759
  const prefix = '759';
  let body = prefix;
  for (let i = 0; i < 9; i++) {
    body += Math.floor(Math.random() * 10).toString();
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(body[i], 10);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${body}${checkDigit}`;
}

export function generateSaleNumber(existingCount: number): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(4, '0');
  return `V-${y}${m}${d}-${seq}`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function isSameLocalDay(iso: string, refDate = new Date()): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getEffectiveUnitPrice(
  product: { sale_price: number; wholesale_price: number | null; wholesale_min_qty: number | null },
  quantity: number
): { price: number; isWholesale: boolean } {
  if (
    product.wholesale_price !== null &&
    product.wholesale_price > 0 &&
    product.wholesale_min_qty !== null &&
    product.wholesale_min_qty > 0 &&
    quantity >= product.wholesale_min_qty
  ) {
    return { price: product.wholesale_price, isWholesale: true };
  }
  return { price: product.sale_price, isWholesale: false };
}
