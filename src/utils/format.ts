import {
  CanonicalPaymentMethod,
  PaymentMethod,
  PaymentSplitLeg,
  RateType,
  Sale,
  SinglePaymentMethod,
  Store,
  UnitType,
} from '@/types/database';

export const RATE_TYPE_LABELS: Record<RateType, string> = {
  bcv: 'Tasa BCV (Oficial)',
  usdt: 'Tasa USDT (Mercado)',
};

export const RATE_TYPE_SHORT: Record<RateType, string> = {
  bcv: 'BCV',
  usdt: 'USDT',
};

export function formatCurrency(amount: number, symbol = '$'): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);
  return `${symbol} ${formatted}`;
}

export function formatRateNumber(rate: number): string {
  const safe = Number.isFinite(rate) && rate > 0 ? rate : 0;
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function getLocalCurrencySymbol(store: Store | null): string {
  return store?.secondary_currency_symbol?.trim() || 'Bs.';
}

export function getStoreRate(store: Store | null, rateType: RateType): number {
  if (!store) return 0;
  if (rateType === 'bcv') {
    if (store.bcv_rate > 0) return store.bcv_rate;
    if (store.exchange_rate && store.exchange_rate > 0) return store.exchange_rate;
    return 0;
  }
  return store.usdt_rate > 0 ? store.usdt_rate : 0;
}

export function getEffectiveStoreRate(
  store: Store | null,
  preferredType?: RateType
): { rateType: RateType; rate: number; symbol: string } {
  const symbol = getLocalCurrencySymbol(store);
  const targetType: RateType = preferredType || store?.default_pos_rate_type || 'bcv';
  const primaryRate = getStoreRate(store, targetType);
  if (primaryRate > 0) {
    return { rateType: targetType, rate: primaryRate, symbol };
  }
  const fallbackType: RateType = targetType === 'bcv' ? 'usdt' : 'bcv';
  const fallbackRate = getStoreRate(store, fallbackType);
  if (fallbackRate > 0) {
    return { rateType: fallbackType, rate: fallbackRate, symbol };
  }
  return { rateType: targetType, rate: 0, symbol };
}

export function formatLocalAmount(
  usdAmount: number,
  rate: number | null | undefined,
  symbol = 'Bs.'
): string | null {
  if (!rate || !Number.isFinite(rate) || rate <= 0) return null;
  return formatCurrency(roundMoney(usdAmount * rate), symbol);
}

export function formatSecondaryCurrency(
  amount: number,
  store: Store | null,
  rateType?: RateType
): string | null {
  const { rate, symbol } = getEffectiveStoreRate(store, rateType);
  if (!rate || rate <= 0) {
    return null;
  }
  return formatCurrency(roundMoney(amount * rate), symbol);
}

export function formatRateUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return 'Sin sincronizar';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sin sincronizar';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export interface RealProfitabilityMetrics {
  nominalProfitUsd: number;
  nominalMarginPct: number;
  hasDualSpread: boolean;
  spreadPct: number;
  replacementCostLocal: number | null;
  saleLocalBcv: number | null;
  saleLocalUsdt: number | null;
  realCollectedUsdtAtBcv: number;
  realProfitUsdAtBcv: number;
  realMarginPctAtBcv: number;
  suggestedBcvSaleUsd: number;
}

/**
 * Calcula la rentabilidad real tomando como costo de reposición la tasa USDT.
 * Si el producto se cobra a tasa BCV pero se repone a tasa USDT, refleja
 * el poder adquisitivo real en USDT obtenido por la venta.
 */
export function calculateRealProfitability(
  costUsd: number,
  saleUsd: number,
  bcvRate: number,
  usdtRate: number,
  targetMarginPct?: number
): RealProfitabilityMetrics {
  const safeCost = Number.isFinite(costUsd) && costUsd > 0 ? costUsd : 0;
  const safeSale = Number.isFinite(saleUsd) && saleUsd > 0 ? saleUsd : 0;
  const nominalProfitUsd = roundMoney(safeSale - safeCost);
  const nominalMarginPct =
    safeCost > 0 ? roundMoney(((safeSale - safeCost) / safeCost) * 100) : 0;

  const hasDualSpread = bcvRate > 0 && usdtRate > 0;
  const spreadPct = hasDualSpread
    ? roundMoney(((usdtRate - bcvRate) / bcvRate) * 100)
    : 0;

  const replacementCostLocal = usdtRate > 0 ? roundMoney(safeCost * usdtRate) : null;
  const saleLocalBcv = bcvRate > 0 ? roundMoney(safeSale * bcvRate) : null;
  const saleLocalUsdt = usdtRate > 0 ? roundMoney(safeSale * usdtRate) : null;

  const realCollectedUsdtAtBcv = hasDualSpread
    ? roundMoney((safeSale * bcvRate) / usdtRate)
    : safeSale;
  const realProfitUsdAtBcv = roundMoney(realCollectedUsdtAtBcv - safeCost);
  const realMarginPctAtBcv =
    safeCost > 0
      ? roundMoney(((realCollectedUsdtAtBcv - safeCost) / safeCost) * 100)
      : 0;

  const desiredMargin =
    targetMarginPct !== undefined && Number.isFinite(targetMarginPct)
      ? targetMarginPct
      : nominalMarginPct;
  const suggestedBcvSaleUsd =
    hasDualSpread && safeCost > 0
      ? roundMoney(safeCost * (1 + desiredMargin / 100) * (usdtRate / bcvRate))
      : roundMoney(safeCost * (1 + desiredMargin / 100));

  return {
    nominalProfitUsd,
    nominalMarginPct,
    hasDualSpread,
    spreadPct,
    replacementCostLocal,
    saleLocalBcv,
    saleLocalUsdt,
    realCollectedUsdtAtBcv,
    realProfitUsdAtBcv,
    realMarginPctAtBcv,
    suggestedBcvSaleUsd,
  };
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
  efectivo_usd: 'Efectivo USD $',
  efectivo_bs: 'Efectivo Bs.',
  pago_movil: 'Pago Móvil',
  biopago: 'BiopagoBDV',
  punto_venta: 'Punto de Venta / Débito',
  cashea: 'Cashea',
  zelle: 'Zelle',
  usdt: 'Binance / USDT',
  credit: 'Crédito / Fiado',
  mixed: 'Pago Mixto',
  // Compatibilidad retroactiva con ventas previas
  cash: 'Efectivo USD $',
  cash_ves: 'Efectivo Bs.',
  transfer: 'Pago Móvil',
  card: 'Punto de Venta / Débito',
  zelle_usdt: 'Zelle',
};

export const SINGLE_PAYMENT_METHOD_ORDER: CanonicalPaymentMethod[] = [
  'biopago',
  'cashea',
  'zelle',
  'pago_movil',
  'punto_venta',
  'efectivo_usd',
  'efectivo_bs',
  'usdt',
  'credit',
];

export function normalizeCanonicalPaymentMethod(
  method: SinglePaymentMethod | PaymentMethod
): CanonicalPaymentMethod {
  switch (method) {
    case 'cash':
    case 'efectivo_usd':
      return 'efectivo_usd';
    case 'cash_ves':
    case 'efectivo_bs':
      return 'efectivo_bs';
    case 'transfer':
    case 'pago_movil':
      return 'pago_movil';
    case 'card':
    case 'punto_venta':
      return 'punto_venta';
    case 'biopago':
      return 'biopago';
    case 'cashea':
      return 'cashea';
    case 'zelle':
    case 'zelle_usdt':
      return 'zelle';
    case 'usdt':
      return 'usdt';
    case 'credit':
      return 'credit';
    default:
      return 'efectivo_usd';
  }
}

export function isCashPaymentMethod(method: PaymentMethod): boolean {
  return (
    method === 'efectivo_usd' ||
    method === 'efectivo_bs' ||
    method === 'cash' ||
    method === 'cash_ves'
  );
}

export function isBolivaresTerminalMethod(method: PaymentMethod): boolean {
  return (
    method === 'biopago' ||
    method === 'pago_movil' ||
    method === 'punto_venta' ||
    method === 'transfer' ||
    method === 'card'
  );
}

export function isBolivaresMethod(method: PaymentMethod): boolean {
  return (
    isBolivaresTerminalMethod(method) ||
    method === 'efectivo_bs' ||
    method === 'cash_ves'
  );
}

export function getSalePaymentBreakdown(sale: Sale): PaymentSplitLeg[] {
  if (Array.isArray(sale.payment_details) && sale.payment_details.length > 0) {
    return sale.payment_details.map((leg) => ({
      ...leg,
      method: normalizeCanonicalPaymentMethod(leg.method),
    }));
  }

  const singleMethod: CanonicalPaymentMethod =
    sale.payment_method === 'mixed'
      ? 'efectivo_usd'
      : normalizeCanonicalPaymentMethod(sale.payment_method);
  const computedLocal =
    sale.local_total !== null && sale.local_total !== undefined && sale.local_total > 0
      ? sale.local_total
      : sale.applied_exchange_rate && sale.applied_exchange_rate > 0
      ? roundMoney(sale.total * sale.applied_exchange_rate)
      : null;

  return [
    {
      method: singleMethod,
      amount_usd: roundMoney(sale.total),
      amount_ves: computedLocal,
      input_currency: isBolivaresMethod(singleMethod) ? 'local' : 'usd',
      rate_type: sale.applied_rate_type ?? null,
      rate: sale.applied_exchange_rate ?? null,
    },
  ];
}

export function getSaleCreditUsdAmount(
  paymentMethod: PaymentMethod,
  total: number,
  paymentDetails?: PaymentSplitLeg[] | null
): number {
  if (paymentMethod === 'credit') return roundMoney(total);
  if (paymentMethod === 'mixed' && Array.isArray(paymentDetails)) {
    return roundMoney(
      paymentDetails
        .filter((leg) => leg.method === 'credit')
        .reduce((acc, leg) => acc + (leg.amount_usd || 0), 0)
    );
  }
  return 0;
}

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
