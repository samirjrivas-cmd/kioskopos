import { CheckCircle2, MessageCircle, Printer, Store as StoreIcon, X } from 'lucide-react';
import { Customer, Sale, Store } from '@/types/database';
import {
  formatCurrency,
  formatDateTime,
  formatLocalAmount,
  formatRateNumber,
  formatSecondaryCurrency,
  getLocalCurrencySymbol,
  getSalePaymentBreakdown,
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_SHORT,
  roundMoney,
} from '@/utils/format';

interface ReceiptModalProps {
  sale: Sale | null;
  store: Store | null;
  customer?: Customer | null;
  onClose: () => void;
  actionLabel?: string;
}

export function ReceiptModal({
  sale,
  store,
  customer,
  onClose,
  actionLabel = 'Nueva Venta',
}: ReceiptModalProps) {
  if (!sale || !store) return null;

  const localSymbol = sale.local_currency_symbol || getLocalCurrencySymbol(store);
  const appliedRate =
    sale.applied_exchange_rate && sale.applied_exchange_rate > 0
      ? sale.applied_exchange_rate
      : null;
  const appliedRateType = sale.applied_rate_type || null;
  const appliedRateLabel = appliedRateType
    ? RATE_TYPE_SHORT[appliedRateType]
    : null;

  const secondaryTotal =
    sale.local_total !== null && sale.local_total !== undefined && sale.local_total > 0
      ? formatCurrency(sale.local_total, localSymbol)
      : appliedRate
      ? formatCurrency(roundMoney(sale.total * appliedRate), localSymbol)
      : formatSecondaryCurrency(sale.total, store);

  const isCashSale =
    sale.payment_method === 'efectivo_usd' ||
    sale.payment_method === 'efectivo_bs' ||
    sale.payment_method === 'cash' ||
    sale.payment_method === 'cash_ves';

  const changeLocal =
    isCashSale && (sale.change_amount || 0) > 0 && appliedRate
      ? formatLocalAmount(sale.change_amount || 0, appliedRate, localSymbol)
      : null;

  const isMixedPayment =
    sale.payment_method === 'mixed' &&
    Array.isArray(sale.payment_details) &&
    sale.payment_details.length > 0;
  const paymentBreakdown = isMixedPayment ? getSalePaymentBreakdown(sale) : [];

  const casheaInfo =
    sale.payment_method === 'cashea' &&
    Array.isArray(sale.payment_details) &&
    sale.payment_details[0]?.cashea_downpayment_usd &&
    sale.payment_details[0].cashea_downpayment_usd > 0
      ? {
          downpaymentUsd: sale.payment_details[0].cashea_downpayment_usd,
          financedUsd:
            sale.payment_details[0].cashea_financed_usd ??
            roundMoney(Math.max(0, sale.total - sale.payment_details[0].cashea_downpayment_usd)),
        }
      : null;

  const rateDetailText =
    appliedRate && appliedRateLabel
      ? `${appliedRateLabel} (1 ${store.currency_symbol} = ${localSymbol} ${formatRateNumber(appliedRate)})`
      : appliedRate
      ? `1 ${store.currency_symbol} = ${localSymbol} ${formatRateNumber(appliedRate)}`
      : null;

  const handlePrint = () => {
    window.print();
  };

  const handleWhatsApp = () => {
    const lines: string[] = [
      `*${store.name.toUpperCase()}*`,
      store.tax_id ? `Doc. Fiscal: ${store.tax_id}` : '',
      store.phone ? `Tel: ${store.phone}` : '',
      `--------------------------`,
      `*Ticket:* ${sale.sale_number}`,
      `*Fecha:* ${formatDateTime(sale.created_at)}`,
      `*Cliente:* ${customer ? customer.name : 'Cliente General'}`,
      `*Método:* ${PAYMENT_METHOD_LABELS[sale.payment_method]}`,
      ...paymentBreakdown.map((leg) => {
        const vesPart =
          leg.amount_ves && leg.amount_ves > 0
            ? ` (${formatCurrency(leg.amount_ves, localSymbol)})`
            : '';
        return `  ↳ ${PAYMENT_METHOD_LABELS[leg.method]}: ${formatCurrency(
          leg.amount_usd,
          store.currency_symbol
        )}${vesPart}`;
      }),
      casheaInfo
        ? `  ↳ Inicial cobrada: ${formatCurrency(casheaInfo.downpaymentUsd, store.currency_symbol)} | Financiado Cashea: ${formatCurrency(casheaInfo.financedUsd, store.currency_symbol)}`
        : '',
      rateDetailText ? `*Tasa aplicada:* ${rateDetailText}` : '',
      `--------------------------`,
      ...(sale.items || []).map(
        (it) =>
          `• ${it.quantity} x ${it.product_name} — ${formatCurrency(it.subtotal, store.currency_symbol)}`
      ),
      `--------------------------`,
      sale.discount > 0 ? `Subtotal: ${formatCurrency(sale.subtotal, store.currency_symbol)}` : '',
      sale.discount > 0 ? `Descuento: -${formatCurrency(sale.discount, store.currency_symbol)}` : '',
      `*TOTAL: ${formatCurrency(sale.total, store.currency_symbol)}*`,
      secondaryTotal ? `*Equivalente (${localSymbol}):* ${secondaryTotal}` : '',
      isCashSale && sale.amount_received
        ? `Recibido: ${formatCurrency(sale.amount_received, store.currency_symbol)} | Vuelto: ${formatCurrency(sale.change_amount || 0, store.currency_symbol)}${changeLocal ? ` (${changeLocal})` : ''}`
        : '',
      `--------------------------`,
      store.receipt_footer || '¡Gracias por su compra!',
      `_Powered by Kiosco VPOS_`,
    ].filter(Boolean);

    const text = encodeURIComponent(lines.join('\n'));
    const cleanPhone = (customer?.phone || '').replace(/[^\d]/g, '');
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${text}`
      : `https://wa.me/?text=${text}`;

    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto">
      <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header (not printed) */}
        <div className="no-print flex items-center justify-between border-b border-slate-100 bg-emerald-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
            <span className="text-sm font-semibold">Comprobante de Venta</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Thermal Ticket Area */}
        <div className="max-h-[70vh] overflow-y-auto bg-slate-100/70 p-4">
          <div
            id="thermal-receipt-print-area"
            className="mx-auto max-w-[330px] rounded-xl border border-slate-200 bg-white p-5 font-mono text-xs text-slate-800 shadow-sm"
          >
            {/* Store Branding */}
            <div className="flex flex-col items-center text-center border-b border-dashed border-slate-300 pb-3.5">
              {store.logo_url ? (
                <img
                  src={store.logo_url}
                  alt={store.name}
                  className="mb-2 h-14 w-14 rounded-xl object-cover border border-slate-200"
                />
              ) : (
                <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 border border-slate-200">
                  <StoreIcon className="h-6 w-6" />
                </div>
              )}
              <h4 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                {store.name}
              </h4>
              {store.tax_id && <p className="text-[11px] text-slate-600">{store.tax_id}</p>}
              {store.address && <p className="text-[11px] text-slate-600 mt-0.5">{store.address}</p>}
              {store.phone && <p className="text-[11px] text-slate-600">Tel: {store.phone}</p>}
            </div>

            {/* Metadata */}
            <div className="border-b border-dashed border-slate-300 py-2.5 space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Ticket:</span>
                <span className="font-bold text-slate-900">{sale.sale_number}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fecha:</span>
                <span>{formatDateTime(sale.created_at)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-medium truncate max-w-[180px]">
                  {customer ? customer.name : 'Cliente General'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Método:</span>
                <span className="font-bold text-slate-900">
                  {PAYMENT_METHOD_LABELS[sale.payment_method]}
                </span>
              </div>
              {isMixedPayment && (
                <div className="mt-1 pt-1 border-t border-dotted border-slate-200 space-y-0.5 text-[10px]">
                  {paymentBreakdown.map((leg, idx) => (
                    <div key={`${leg.method}-${idx}`} className="flex justify-between gap-2">
                      <span className="text-slate-600">• {PAYMENT_METHOD_LABELS[leg.method]}:</span>
                      <span className="font-semibold text-slate-900 text-right">
                        {formatCurrency(leg.amount_usd, store.currency_symbol)}
                        {leg.amount_ves && leg.amount_ves > 0
                          ? ` (${formatCurrency(leg.amount_ves, localSymbol)})`
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {casheaInfo && (
                <div className="mt-1 pt-1 border-t border-dotted border-slate-200 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span className="text-slate-600">• Inicial cobrada:</span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(casheaInfo.downpaymentUsd, store.currency_symbol)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">• Financiado Cashea:</span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(casheaInfo.financedUsd, store.currency_symbol)}
                    </span>
                  </div>
                </div>
              )}
              {appliedRate && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Tasa aplicada:</span>
                  <span className="font-bold text-slate-900">
                    {appliedRateLabel ? `${appliedRateLabel} ` : ''}
                    ({localSymbol} {formatRateNumber(appliedRate)})
                  </span>
                </div>
              )}
            </div>

            {/* Items */}
            <div className="border-b border-dashed border-slate-300 py-2.5">
              <div className="grid grid-cols-12 text-[10px] font-bold uppercase text-slate-500 pb-1.5">
                <span className="col-span-6">Producto</span>
                <span className="col-span-2 text-right">Cant</span>
                <span className="col-span-4 text-right">Importe</span>
              </div>
              <div className="space-y-1.5">
                {(sale.items || []).map((item) => (
                  <div key={item.id} className="grid grid-cols-12 items-start gap-1 text-[11px]">
                    <div className="col-span-6 leading-tight">
                      <p className="font-medium text-slate-900">{item.product_name}</p>
                      <p className="text-[10px] text-slate-500">
                        @ {formatCurrency(item.unit_price, store.currency_symbol)}
                      </p>
                    </div>
                    <span className="col-span-2 text-right">{item.quantity}</span>
                    <span className="col-span-4 text-right font-semibold">
                      {formatCurrency(item.subtotal, store.currency_symbol)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Totals */}
            <div className="py-2.5 space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal:</span>
                <span>{formatCurrency(sale.subtotal, store.currency_symbol)}</span>
              </div>
              {sale.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Descuento:</span>
                  <span>-{formatCurrency(sale.discount, store.currency_symbol)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 text-sm font-extrabold text-slate-900 border-t border-slate-200">
                <span>TOTAL:</span>
                <span>{formatCurrency(sale.total, store.currency_symbol)}</span>
              </div>
              {secondaryTotal && (
                <div className="flex justify-between text-[11px] font-bold text-slate-700">
                  <span>
                    Equiv. ({localSymbol}){appliedRateLabel ? ` [${appliedRateLabel}]` : ''}:
                  </span>
                  <span>{secondaryTotal}</span>
                </div>
              )}
              {appliedRate && (
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Tasa {appliedRateLabel || 'aplicada'}:</span>
                  <span>
                    1 {store.currency_symbol} = {localSymbol} {formatRateNumber(appliedRate)}
                  </span>
                </div>
              )}
              {isCashSale &&
                sale.amount_received !== null &&
                sale.amount_received !== undefined && (
                  <div className="pt-1.5 mt-1 border-t border-dashed border-slate-200 space-y-0.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Recibido:</span>
                      <span>{formatCurrency(sale.amount_received, store.currency_symbol)}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Vuelto:</span>
                      <span>{formatCurrency(sale.change_amount || 0, store.currency_symbol)}</span>
                    </div>
                    {changeLocal && (
                      <div className="flex justify-between text-[10px] text-slate-600">
                        <span>Vuelto ({localSymbol}):</span>
                        <span>{changeLocal}</span>
                      </div>
                    )}
                  </div>
                )}
            </div>

            {/* Footer */}
            <div className="border-t border-dashed border-slate-300 pt-3 text-center text-[11px] text-slate-600">
              <p>{store.receipt_footer || '¡Gracias por su compra!'}</p>
              <p className="mt-2 inline-flex items-center justify-center gap-1.5 text-[9px] text-slate-400">
                <img
                  src="/brand/logo.png"
                  alt="Kiosco VPOS"
                  className="h-3.5 w-3.5 rounded-xs object-contain"
                />
                <span>Powered by Kiosco VPOS</span>
              </p>
            </div>
          </div>
        </div>

        {/* Actions (not printed) */}
        <div className="no-print border-t border-slate-100 bg-white p-4 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={handlePrint} className="btn-primary">
              <Printer className="h-4 w-4" />
              Imprimir Ticket
            </button>
            <button type="button" onClick={handleWhatsApp} className="btn-emerald">
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </button>
          </div>
          <button type="button" onClick={onClose} className="btn-secondary w-full">
            {actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
