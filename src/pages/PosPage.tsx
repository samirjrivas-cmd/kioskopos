import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeftRight,
  Banknote,
  CalendarClock,
  Camera,
  Check,
  Coins,
  Copy,
  CreditCard,
  Fingerprint,
  Layers,
  Lock,
  Minus,
  Package,
  Percent,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Store as StoreIcon,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { BarcodeScannerModal } from '@/components/BarcodeScannerModal';
import { ReceiptModal } from '@/components/ReceiptModal';
import {
  CanonicalPaymentMethod,
  CartItem,
  PaymentMethod,
  PaymentSplitLeg,
  Product,
  RateType,
  Sale,
} from '@/types/database';
import {
  formatCurrency,
  formatLocalAmount,
  formatRateNumber,
  formatStock,
  getEffectiveStoreRate,
  getEffectiveUnitPrice,
  getLocalCurrencySymbol,
  getStoreRate,
  isBolivaresMethod,
  isCashPaymentMethod,
  isDecimalUnit,
  normalizeCanonicalPaymentMethod,
  PAYMENT_METHOD_LABELS,
  RATE_TYPE_SHORT,
  roundMoney,
} from '@/utils/format';
import { getSubscriptionState } from '@/utils/subscription';
import {
  clearPosCartDraft,
  loadPosCartDraft,
  savePosCartDraft,
} from '@/lib/offlineSync';

export function PosPage() {
  const { store, categories, products, customers, completeSale } = useApp();
  const navigate = useNavigate();
  const subState = getSubscriptionState(store);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [discountInput, setDiscountInput] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<'catalog' | 'cart'>('catalog');

  // Scanner & Modals
  const [scannerOpen, setScannerOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo_usd');
  const [selectedRateType, setSelectedRateType] = useState<RateType>(
    store?.default_pos_rate_type || 'bcv'
  );
  const [cashInputCurrency, setCashInputCurrency] = useState<'usd' | 'local'>('usd');
  const [amountReceived, setAmountReceived] = useState<string>('');
  const [copiedAmountKey, setCopiedAmountKey] = useState<string | null>(null);
  const [casheaDownpayment, setCasheaDownpayment] = useState<string>('');
  const [mixLeg1Method, setMixLeg1Method] = useState<CanonicalPaymentMethod>('biopago');
  const [mixLeg1Currency, setMixLeg1Currency] = useState<'usd' | 'local'>('local');
  const [mixLeg1Amount, setMixLeg1Amount] = useState<string>('');
  const [mixLeg2Method, setMixLeg2Method] = useState<CanonicalPaymentMethod>('efectivo_usd');
  const [processingSale, setProcessingSale] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [completedSaleCustomerId, setCompletedSaleCustomerId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const draftRestoredStoreIdRef = useRef<string | null>(null);
  const currency = store?.currency_symbol || '$';
  const localSymbol = getLocalCurrencySymbol(store);
  const bcvRate = getStoreRate(store, 'bcv');
  const usdtRate = getStoreRate(store, 'usdt');
  const { rateType: effectiveRateType, rate: activeRate } = getEffectiveStoreRate(
    store,
    selectedRateType
  );

  // Restauración anti-apagón del carrito y sesión de caja desde localStorage (aislado por store.id)
  useEffect(() => {
    if (!store?.id || products.length === 0) return;
    if (draftRestoredStoreIdRef.current === store.id) return;
    draftRestoredStoreIdRef.current = store.id;

    const draft = loadPosCartDraft(store.id);
    if (!draft) return;

    const productMap = new Map(products.map((p) => [p.id, p]));
    const restoredItems: CartItem[] = [];
    for (const item of draft.items) {
      const prod = productMap.get(item.productId);
      if (prod && prod.is_active && prod.current_stock > 0 && item.quantity > 0) {
        restoredItems.push({
          product: prod,
          quantity: Number(Math.min(item.quantity, prod.current_stock).toFixed(3)),
        });
      }
    }

    if (restoredItems.length > 0) {
      setCart(restoredItems);
    }
    if (draft.selectedCustomerId) setSelectedCustomerId(draft.selectedCustomerId);
    if (draft.discountType === 'fixed' || draft.discountType === 'percent') {
      setDiscountType(draft.discountType);
    }
    if (draft.discountInput) setDiscountInput(draft.discountInput);
    if (draft.paymentMethod) {
      setPaymentMethod(
        draft.paymentMethod === 'mixed'
          ? 'mixed'
          : normalizeCanonicalPaymentMethod(draft.paymentMethod)
      );
    }
    if (draft.selectedRateType === 'bcv' || draft.selectedRateType === 'usdt') {
      setSelectedRateType(draft.selectedRateType);
    }

    if (restoredItems.length > 0) {
      toast.info('Carrito recuperado automáticamente del respaldo local.', { duration: 3500 });
    }
  }, [store?.id, products]);

  // Guardado inmediato en localStorage ante cualquier cambio (anti-apagón)
  useEffect(() => {
    if (!store?.id) return;
    if (draftRestoredStoreIdRef.current !== store.id) return;

    const hasDraftContent =
      cart.length > 0 ||
      Boolean(selectedCustomerId) ||
      Boolean(discountInput.trim());

    if (!hasDraftContent) {
      clearPosCartDraft(store.id);
      return;
    }

    savePosCartDraft(store.id, {
      items: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
      selectedCustomerId,
      discountType,
      discountInput,
      paymentMethod,
      selectedRateType,
      updatedAt: new Date().toISOString(),
    });
  }, [
    store?.id,
    cart,
    selectedCustomerId,
    discountType,
    discountInput,
    paymentMethod,
    selectedRateType,
  ]);

  // Sync default POS rate when store preference changes (only when cart is empty)
  useEffect(() => {
    if (store?.default_pos_rate_type && !checkoutOpen && cart.length === 0) {
      setSelectedRateType(store.default_pos_rate_type);
    }
  }, [store?.default_pos_rate_type, checkoutOpen, cart.length]);

  // Keep autofocus on search for USB barcode scanner
  useEffect(() => {
    if (!checkoutOpen && !scannerOpen && !completedSale) {
      searchInputRef.current?.focus();
    }
  }, [checkoutOpen, scannerOpen, completedSale]);

  const activeProducts = useMemo(() => products.filter((p) => p.is_active), [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category_id !== selectedCategory) return false;
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeProducts, search, selectedCategory]);

  const cartMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) map.set(item.product.id, item.quantity);
    return map;
  }, [cart]);

  const addToCart = (product: Product) => {
    if (product.current_stock <= 0) {
      toast.error(`"${product.name}" está agotado.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      const step = isDecimalUnit(product.unit_type) ? 0.5 : 1;
      if (existing) {
        const nextQty = Number((existing.quantity + step).toFixed(3));
        if (nextQty > product.current_stock) {
          toast.warning(`Stock máximo disponible: ${formatStock(product.current_stock, product.unit_type)}`);
          return prev;
        }
        return prev.map((i) => (i.product.id === product.id ? { ...i, quantity: nextQty } : i));
      }
      const initialQty = Math.min(product.current_stock, 1);
      return [...prev, { product, quantity: initialQty }];
    });
  };

  const updateCartQuantity = (productId: string, nextQty: number) => {
    if (Number.isNaN(nextQty)) return;
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((i) => i.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId) return item;
        const clamped = Math.min(nextQty, item.product.current_stock);
        if (nextQty > item.product.current_stock) {
          toast.warning(
            `Stock disponible: ${formatStock(item.product.current_stock, item.product.unit_type)}`
          );
        }
        return { ...item, quantity: Number(clamped.toFixed(3)) };
      })
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const handleBarcodeMatch = (code: string) => {
    const clean = code.trim().toLowerCase();
    if (!clean) return false;
    const exact = activeProducts.find((p) => (p.barcode || '').toLowerCase() === clean);
    if (exact) {
      addToCart(exact);
      toast.success(`Agregado: ${exact.name}`);
      setSearch('');
      return true;
    }
    return false;
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      e.preventDefault();
      const matched = handleBarcodeMatch(search);
      if (!matched && filteredProducts.length === 1) {
        addToCart(filteredProducts[0]);
        setSearch('');
      }
    }
  };

  // Calculations
  const cartSummary = useMemo(() => {
    let subtotal = 0;
    const enrichedItems = cart.map((item) => {
      const { price, isWholesale } = getEffectiveUnitPrice(item.product, item.quantity);
      const lineTotal = roundMoney(price * item.quantity);
      subtotal += lineTotal;
      return { ...item, unitPrice: price, isWholesale, lineTotal };
    });

    subtotal = roundMoney(subtotal);
    const rawDiscount = parseFloat(discountInput) || 0;
    let discountAmount = 0;
    if (rawDiscount > 0) {
      discountAmount =
        discountType === 'percent'
          ? roundMoney(subtotal * (Math.min(100, rawDiscount) / 100))
          : roundMoney(Math.min(subtotal, rawDiscount));
    }

    const total = roundMoney(Math.max(0, subtotal - discountAmount));
    const totalCount = cart.reduce((acc, i) => acc + i.quantity, 0);

    return { enrichedItems, subtotal, discountAmount, total, totalCount };
  }, [cart, discountInput, discountType]);

  const openCheckout = () => {
    if (subState.isPosBlocked) {
      toast.error(
        'El registro de ventas en Caja está pausado por vencimiento/suspensión. Reporta tu pago en Suscripción.'
      );
      navigate('/suscripcion');
      return;
    }
    if (cart.length === 0) {
      toast.error('El carrito está vacío.');
      return;
    }
    setCashInputCurrency('usd');
    setAmountReceived(cartSummary.total.toFixed(2));
    setCheckoutOpen(true);
  };

  // Keyboard shortcut F9 to open Checkout
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9' && cart.length > 0 && !checkoutOpen) {
        e.preventDefault();
        if (subState.isPosBlocked) {
          toast.error('Suscripción vencida o suspendida. Ve a Suscripción para reportar tu pago.');
          navigate('/suscripcion');
          return;
        }
        setCashInputCurrency('usd');
        setAmountReceived(cartSummary.total.toFixed(2));
        setCheckoutOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cart.length, checkoutOpen, cartSummary.total, subState.isPosBlocked, navigate]);

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;
  const localTotalNum = activeRate > 0 ? roundMoney(cartSummary.total * activeRate) : null;
  const secondaryTotal =
    localTotalNum !== null ? formatCurrency(localTotalNum, localSymbol) : null;

  const rawReceived = parseFloat(amountReceived) || 0;
  const receivedUsd =
    cashInputCurrency === 'local' && activeRate > 0
      ? roundMoney(rawReceived / activeRate)
      : roundMoney(rawReceived);
  const isCashSufficient =
    cashInputCurrency === 'local' && localTotalNum !== null
      ? rawReceived + 0.005 >= localTotalNum
      : receivedUsd + 0.005 >= cartSummary.total;
  const changeAmountUsd = roundMoney(Math.max(0, receivedUsd - cartSummary.total));
  const changeAmountLocal =
    activeRate > 0
      ? cashInputCurrency === 'local' && localTotalNum !== null
        ? roundMoney(Math.max(0, rawReceived - localTotalNum))
        : roundMoney(changeAmountUsd * activeRate)
      : null;
  const secondaryChange =
    changeAmountLocal !== null ? formatCurrency(changeAmountLocal, localSymbol) : null;

  const handleSelectCheckoutRate = (nextType: RateType) => {
    const nextRateInfo = getEffectiveStoreRate(store, nextType);
    const prevLocalExact = localTotalNum;
    setSelectedRateType(nextType);
    if (
      cashInputCurrency === 'local' &&
      nextRateInfo.rate > 0 &&
      prevLocalExact !== null &&
      Math.abs(rawReceived - prevLocalExact) < 0.02
    ) {
      setAmountReceived(roundMoney(cartSummary.total * nextRateInfo.rate).toFixed(2));
    }
  };

  const handleSwitchCashCurrency = (nextCurr: 'usd' | 'local') => {
    if (nextCurr === cashInputCurrency) return;
    setCashInputCurrency(nextCurr);
    if (nextCurr === 'local' && localTotalNum !== null) {
      setAmountReceived(localTotalNum.toFixed(2));
    } else {
      setAmountReceived(cartSummary.total.toFixed(2));
    }
  };

  const isCashMethod = isCashPaymentMethod(paymentMethod);
  const isUsdMethod =
    paymentMethod === 'efectivo_usd' ||
    paymentMethod === 'cash' ||
    paymentMethod === 'zelle' ||
    paymentMethod === 'usdt' ||
    paymentMethod === 'zelle_usdt';
  const bcvTerminalRate = bcvRate > 0 ? bcvRate : activeRate;
  const bcvTerminalAmountVes =
    bcvTerminalRate > 0 ? roundMoney(cartSummary.total * bcvTerminalRate) : null;
  const syncedVesAmount =
    activeRate > 0 ? roundMoney(cartSummary.total * activeRate) : bcvTerminalAmountVes;
  const syncedRateValue = activeRate > 0 ? activeRate : bcvTerminalRate;

  // Cálculos Cashea (inicial opcional + cuotas financiadas)
  const rawCasheaDown = parseFloat(casheaDownpayment.replace(',', '.')) || 0;
  const casheaDownUsd = roundMoney(Math.min(Math.max(0, rawCasheaDown), cartSummary.total));
  const casheaFinancedUsd = roundMoney(Math.max(0, cartSummary.total - casheaDownUsd));
  const casheaDownVes =
    bcvTerminalRate > 0 && casheaDownUsd > 0
      ? roundMoney(casheaDownUsd * bcvTerminalRate)
      : null;
  const casheaInstallmentUsd = casheaFinancedUsd > 0 ? roundMoney(casheaFinancedUsd / 3) : 0;

  const handleCopyPlainNumber = async (val: number, key: string) => {
    const plain = val.toFixed(2);
    try {
      await navigator.clipboard.writeText(plain);
      setCopiedAmountKey(key);
      toast.success(`Monto ${plain} copiado al portapapeles.`);
      window.setTimeout(() => setCopiedAmountKey(null), 2000);
    } catch {
      toast.info(`Monto exacto: ${plain}`);
    }
  };

  const handleSelectPaymentMethod = (nextMethod: PaymentMethod) => {
    setPaymentMethod(nextMethod);
    const rateForBs = bcvRate > 0 ? bcvRate : activeRate;
    if (isBolivaresMethod(nextMethod) && bcvRate > 0) {
      setSelectedRateType('bcv');
    }
    if ((nextMethod === 'efectivo_bs' || nextMethod === 'cash_ves') && rateForBs > 0) {
      setCashInputCurrency('local');
      setAmountReceived(roundMoney(cartSummary.total * rateForBs).toFixed(2));
    } else if (nextMethod === 'efectivo_usd' || nextMethod === 'cash') {
      setCashInputCurrency('usd');
      setAmountReceived(cartSummary.total.toFixed(2));
    } else if (nextMethod === 'mixed') {
      const nextCurr = isBolivaresMethod(mixLeg1Method) && activeRate > 0 ? 'local' : 'usd';
      setMixLeg1Currency(nextCurr);
    }
  };

  // Cálculos Pago Mixto (2 métodos)
  const mixRate = activeRate > 0 ? activeRate : bcvRate;
  const rawLeg1 = parseFloat(mixLeg1Amount.replace(',', '.')) || 0;
  const mixLeg1Usd =
    mixLeg1Currency === 'local'
      ? mixRate > 0
        ? roundMoney(rawLeg1 / mixRate)
        : 0
      : roundMoney(rawLeg1);
  const mixLeg1Ves =
    mixLeg1Currency === 'local'
      ? roundMoney(rawLeg1)
      : mixRate > 0
      ? roundMoney(rawLeg1 * mixRate)
      : null;

  const mixLeg2Usd = roundMoney(Math.max(0, cartSummary.total - mixLeg1Usd));
  const mixLeg2Ves =
    mixRate > 0
      ? localTotalNum !== null && mixLeg1Ves !== null
        ? roundMoney(Math.max(0, localTotalNum - mixLeg1Ves))
        : roundMoney(mixLeg2Usd * mixRate)
      : null;

  const isMixedValid =
    paymentMethod !== 'mixed' ||
    (mixLeg1Usd > 0.009 && mixLeg2Usd > 0.009 && mixLeg1Usd < cartSummary.total);

  const involvesCredit =
    paymentMethod === 'credit' ||
    (paymentMethod === 'mixed' &&
      (mixLeg1Method === 'credit' || mixLeg2Method === 'credit'));
  const mixedCreditUsd =
    paymentMethod === 'credit'
      ? cartSummary.total
      : paymentMethod === 'mixed'
      ? roundMoney(
          (mixLeg1Method === 'credit' ? mixLeg1Usd : 0) +
            (mixLeg2Method === 'credit' ? mixLeg2Usd : 0)
        )
      : 0;

  const creditProjectedDebt = selectedCustomer
    ? roundMoney(selectedCustomer.current_debt + mixedCreditUsd)
    : 0;
  const exceedsCreditLimit =
    selectedCustomer !== null &&
    selectedCustomer.credit_limit > 0 &&
    creditProjectedDebt > selectedCustomer.credit_limit;

  const handleConfirmSale = async () => {
    if (cart.length === 0) return;
    if (isCashMethod && !isCashSufficient) {
      toast.error('El monto recibido en efectivo es menor al total a pagar.');
      return;
    }
    if (paymentMethod === 'mixed' && !isMixedValid) {
      toast.error('Ingresa un monto parcial válido mayor a 0 y menor al total para dividir el Pago Mixto.');
      return;
    }
    if (involvesCredit && !selectedCustomerId) {
      toast.error('Selecciona un cliente registrado para registrar el saldo a Crédito / Fiado.');
      return;
    }

    const paymentDetails: PaymentSplitLeg[] | null =
      paymentMethod === 'mixed'
        ? [
            {
              method: mixLeg1Method,
              amount_usd: mixLeg1Usd,
              amount_ves: mixLeg1Ves,
              input_currency: mixLeg1Currency,
              rate_type: mixRate > 0 ? effectiveRateType : null,
              rate: mixRate > 0 ? mixRate : null,
            },
            {
              method: mixLeg2Method,
              amount_usd: mixLeg2Usd,
              amount_ves: mixLeg2Ves,
              input_currency: isBolivaresMethod(mixLeg2Method) ? 'local' : 'usd',
              rate_type: mixRate > 0 ? effectiveRateType : null,
              rate: mixRate > 0 ? mixRate : null,
            },
          ]
        : paymentMethod === 'cashea' && casheaDownUsd > 0
        ? [
            {
              method: 'cashea',
              amount_usd: cartSummary.total,
              amount_ves: bcvTerminalAmountVes,
              input_currency: 'usd',
              rate_type: activeRate > 0 ? effectiveRateType : null,
              rate: activeRate > 0 ? activeRate : null,
              cashea_downpayment_usd: casheaDownUsd,
              cashea_financed_usd: casheaFinancedUsd,
            },
          ]
        : null;

    setProcessingSale(true);
    try {
      const sale = await completeSale({
        customerId: selectedCustomerId || null,
        items: cartSummary.enrichedItems.map((i) => ({
          product: i.product,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
        })),
        subtotal: cartSummary.subtotal,
        discount: cartSummary.discountAmount,
        total: cartSummary.total,
        paymentMethod,
        paymentDetails,
        amountReceived: isCashMethod ? receivedUsd : null,
        changeAmount: isCashMethod ? changeAmountUsd : null,
        appliedRateType: activeRate > 0 ? effectiveRateType : null,
        appliedExchangeRate: activeRate > 0 ? activeRate : null,
        localCurrencySymbol: activeRate > 0 ? localSymbol : null,
        localTotal: localTotalNum,
      });

      if (store?.id) {
        clearPosCartDraft(store.id);
      }
      setCompletedSaleCustomerId(selectedCustomerId || null);
      setCompletedSale(sale);
      setCheckoutOpen(false);
      setCart([]);
      setDiscountInput('');
      setDiscountType('fixed');
      setSelectedCustomerId('');
      setPaymentMethod('efectivo_usd');
      setCasheaDownpayment('');
      setMixLeg1Amount('');
      setCashInputCurrency('usd');
      setSelectedRateType(store?.default_pos_rate_type || 'bcv');
      setMobileTab('catalog');
      if (!sale.sale_number.startsWith('V-OFF-')) {
        toast.success(`Venta ${sale.sale_number} registrada con éxito.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al procesar la venta');
    } finally {
      setProcessingSale(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Dynamic POS Header with Store Branding */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-card shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {store?.logo_url ? (
            <img
              src={store.logo_url}
              alt={store.name}
              className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 border border-slate-200">
              <StoreIcon className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-sm font-extrabold text-slate-900">
              Caja Rápida — {store?.name}
            </h1>
            <p className="text-[11px] text-slate-500 hidden sm:block">
              Escanea código de barras o haz clic en un producto · Atajo <kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] border border-slate-200">F9</kbd> para cobrar
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(bcvRate > 0 || usdtRate > 0) && (
            <div className="hidden md:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
              <ArrowLeftRight className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
              <button
                type="button"
                disabled={bcvRate <= 0}
                onClick={() => handleSelectCheckoutRate('bcv')}
                className={`rounded-lg px-2.5 py-1 transition disabled:opacity-40 ${
                  effectiveRateType === 'bcv'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                BCV {bcvRate > 0 ? formatRateNumber(bcvRate) : '--'}
              </button>
              <button
                type="button"
                disabled={usdtRate <= 0}
                onClick={() => handleSelectCheckoutRate('usdt')}
                className={`rounded-lg px-2.5 py-1 transition disabled:opacity-40 ${
                  effectiveRateType === 'usdt'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                USDT {usdtRate > 0 ? formatRateNumber(usdtRate) : '--'}
              </button>
            </div>
          )}

          {/* Mobile Tabs */}
          <div className="flex lg:hidden rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMobileTab('catalog')}
              className={`rounded-md px-3 py-1.5 ${
                mobileTab === 'catalog' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600'
              }`}
            >
              Productos
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('cart')}
              className={`rounded-md px-3 py-1.5 flex items-center gap-1 ${
                mobileTab === 'cart' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-600'
              }`}
            >
              Carrito
              {cart.length > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 text-[10px] text-white">
                  {cart.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column POS Layout (65% Left / 35% Right on Desktop) */}
      <div className="grid flex-1 min-h-0 grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT COLUMN (65% -> ~8 cols) */}
        <div
          className={`flex flex-col min-h-0 gap-3 lg:col-span-8 ${
            mobileTab === 'cart' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Search + Category Pills */}
          <div className="card p-3 space-y-2.5 shrink-0">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Buscar por nombre o escanear código de barras (Enter para agregar)..."
                  className="input-field pl-10 pr-9"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                title="Escanear con cámara"
                className="btn-secondary px-3 text-indigo-700 border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100"
              >
                <Camera className="h-4 w-4" />
                <span className="hidden sm:inline text-xs font-semibold">Escanear</span>
              </button>
            </div>

            {/* Horizontal Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selectedCategory === 'all'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Todos ({activeProducts.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    selectedCategory === cat.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid */}
          <div className="flex-1 overflow-y-auto pr-1">
            {filteredProducts.length === 0 ? (
              <div className="card flex h-full min-h-[260px] flex-col items-center justify-center p-8 text-center">
                <Package className="h-10 w-10 text-slate-300 mb-2" />
                <p className="text-sm font-semibold text-slate-700">No hay productos disponibles</p>
                <p className="text-xs text-slate-400 mt-1">
                  Prueba otra búsqueda o agrega productos desde el Catálogo.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4 pb-4">
                {filteredProducts.map((prod) => {
                  const inCartQty = cartMap.get(prod.id) || 0;
                  const outOfStock = prod.current_stock <= 0;
                  const lowStock = !outOfStock && prod.current_stock <= prod.min_stock;
                  const dual = formatLocalAmount(prod.sale_price, activeRate, localSymbol);

                  return (
                    <button
                      key={prod.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addToCart(prod)}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition active:scale-[0.98] ${
                        outOfStock
                          ? 'border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed'
                          : inCartQty > 0
                          ? 'border-indigo-500 bg-indigo-50/20 ring-2 ring-indigo-500/20 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-indigo-300 hover:shadow-soft'
                      }`}
                    >
                      <div className="relative h-28 w-full bg-slate-100 overflow-hidden">
                        {prod.image_url ? (
                          <img
                            src={prod.image_url}
                            alt={prod.name}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-300">
                            <Package className="h-8 w-8" />
                          </div>
                        )}

                        {/* Stock Badge */}
                        <span
                          className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold shadow-xs ${
                            outOfStock
                              ? 'bg-rose-600 text-white'
                              : lowStock
                              ? 'bg-amber-500 text-white'
                              : 'bg-emerald-600/95 text-white'
                          }`}
                        >
                          {outOfStock ? 'Agotado' : formatStock(prod.current_stock, prod.unit_type)}
                        </span>

                        {/* In-Cart Quantity Badge */}
                        {inCartQty > 0 && (
                          <span className="absolute top-2 left-2 flex h-6 min-w-[24px] items-center justify-center rounded-full bg-indigo-600 px-1.5 text-xs font-extrabold text-white shadow-md">
                            {inCartQty}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-2.5">
                        <p className="text-xs font-bold text-slate-800 line-clamp-2 leading-snug">
                          {prod.name}
                        </p>
                        <div className="mt-2">
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="text-sm font-extrabold text-indigo-700">
                              {formatCurrency(prod.sale_price, currency)}
                            </span>
                            {prod.wholesale_price && prod.wholesale_min_qty && (
                              <span className="rounded bg-emerald-50 px-1 py-0.5 text-[9px] font-bold text-emerald-700">
                                Mayor ≥{prod.wholesale_min_qty}
                              </span>
                            )}
                          </div>
                          {dual && (
                            <p className="text-[10px] font-medium text-slate-500">{dual}</p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (35% -> ~4 cols): CART */}
        <div
          className={`card flex flex-col min-h-0 overflow-hidden lg:col-span-4 ${
            mobileTab === 'catalog' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Cart Header & Customer Selector */}
          <div className="border-b border-slate-100 p-3.5 space-y-2.5 bg-slate-50/70 shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">Carrito de Venta</h2>
                {cart.length > 0 && (
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                    {cart.length} {cart.length === 1 ? 'ítem' : 'ítems'}
                  </span>
                )}
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-medium text-rose-600 hover:text-rose-700"
                >
                  Vaciar
                </button>
              )}
            </div>

            <div className="relative">
              <Users className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="input-field py-2 pl-9 text-xs font-medium"
              >
                <option value="">Cliente General (Contado)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.current_debt > 0 ? `(Deuda: ${formatCurrency(c.current_debt, currency)})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-3.5">
            {cartSummary.enrichedItems.length === 0 ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center p-6">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 mb-3">
                  <ShoppingBag className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-700">Carrito vacío</p>
                <p className="mt-1 text-xs text-slate-400">
                  Haz clic en un producto o escanea su código de barras para comenzar.
                </p>
              </div>
            ) : (
              cartSummary.enrichedItems.map((item) => {
                const decimal = isDecimalUnit(item.product.unit_type);
                const step = decimal ? 0.25 : 1;
                return (
                  <div key={item.product.id} className="py-3 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 leading-snug line-clamp-2">
                          {item.product.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                          <span className="text-slate-500">
                            {formatCurrency(item.unitPrice, currency)}
                          </span>
                          {item.isWholesale && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              Mayorista
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-xs font-extrabold text-slate-900">
                          {formatCurrency(item.lineTotal, currency)}
                        </p>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.product.id)}
                          className="mt-1 text-slate-300 hover:text-rose-500 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item.product.id, item.quantity - step)}
                          className="px-2 py-1 text-slate-600 hover:bg-slate-200/70 rounded-l-lg"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          step={decimal ? '0.01' : '1'}
                          min={decimal ? '0.01' : '1'}
                          max={item.product.current_stock}
                          value={item.quantity}
                          onChange={(e) =>
                            updateCartQuantity(item.product.id, parseFloat(e.target.value))
                          }
                          className="w-14 bg-white py-1 text-center text-xs font-bold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item.product.id, item.quantity + step)}
                          className="px-2 py-1 text-slate-600 hover:bg-slate-200/70 rounded-r-lg"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <span className="text-[10px] text-slate-400">
                        Disp: {formatStock(item.product.current_stock, item.product.unit_type)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Discount & Totals Footer */}
          <div className="border-t border-slate-200 bg-slate-50/80 p-3.5 space-y-3 shrink-0">
            {/* Global Discount */}
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setDiscountType('fixed')}
                  className={`rounded-md px-2 py-1 ${
                    discountType === 'fixed' ? 'bg-indigo-600 text-white' : 'text-slate-500'
                  }`}
                >
                  {currency}
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  className={`rounded-md px-2 py-1 ${
                    discountType === 'percent' ? 'bg-indigo-600 text-white' : 'text-slate-500'
                  }`}
                >
                  <Percent className="h-3 w-3" />
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder={
                  discountType === 'percent' ? 'Descuento global (%)' : `Descuento global (${currency})`
                }
                className="input-field py-1.5 text-xs flex-1"
              />
            </div>

            {/* Totals Breakdown */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span>{formatCurrency(cartSummary.subtotal, currency)}</span>
              </div>
              {cartSummary.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Descuento</span>
                  <span>-{formatCurrency(cartSummary.discountAmount, currency)}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between pt-1.5 border-t border-slate-200">
                <div>
                  <span className="text-sm font-bold text-slate-900">Total a Pagar</span>
                  {activeRate > 0 && (
                    <div className="mt-1 inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        disabled={bcvRate <= 0}
                        onClick={() => handleSelectCheckoutRate('bcv')}
                        className={`rounded-md px-2 py-0.5 transition disabled:opacity-40 ${
                          effectiveRateType === 'bcv'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        BCV
                      </button>
                      <button
                        type="button"
                        disabled={usdtRate <= 0}
                        onClick={() => handleSelectCheckoutRate('usdt')}
                        className={`rounded-md px-2 py-0.5 transition disabled:opacity-40 ${
                          effectiveRateType === 'usdt'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        USDT
                      </button>
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xl font-extrabold text-indigo-700">
                    {formatCurrency(cartSummary.total, currency)}
                  </p>
                  {secondaryTotal && (
                    <p className="text-xs font-bold text-slate-600">
                      ≈ {secondaryTotal}{' '}
                      <span className="text-[10px] font-semibold text-slate-400">
                        ({RATE_TYPE_SHORT[effectiveRateType]})
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            {subState.isPosBlocked ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2 text-center">
                <p className="inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-rose-700">
                  <Lock className="h-3.5 w-3.5" />
                  {subState.effectiveStatus === 'suspended'
                    ? 'Cuenta suspendida — Ventas bloqueadas'
                    : 'Suscripción vencida — Ventas pausadas'}
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/suscripcion')}
                  className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700 transition shadow-sm"
                >
                  Ir a Suscripción para Reportar Pago
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={openCheckout}
                className="btn-primary w-full py-3 text-sm font-bold shadow-md"
              >
                Cobrar {cart.length > 0 ? formatCurrency(cartSummary.total, currency) : ''}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* CHECKOUT MODAL */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto">
          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Finalizar Cobro</h3>
                <p className="text-xs text-slate-500">Selecciona el método de pago para emitir el ticket</p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Quick Dual-Rate Switcher in Checkout */}
              {(bcvRate > 0 || usdtRate > 0) && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span>Tasa de Cobro en esta Venta</span>
                    <span className="text-indigo-600">Recalcula al instante</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={bcvRate <= 0}
                      onClick={() => handleSelectCheckoutRate('bcv')}
                      className={`rounded-xl border p-2.5 text-left transition disabled:opacity-45 ${
                        effectiveRateType === 'bcv'
                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-500/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-indigo-900">Tasa BCV</span>
                        <span className="text-xs font-extrabold text-indigo-700">
                          Bs. {bcvRate > 0 ? formatRateNumber(bcvRate) : '0,00'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Biopago, Punto, Pago Móvil
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={usdtRate <= 0}
                      onClick={() => handleSelectCheckoutRate('usdt')}
                      className={`rounded-xl border p-2.5 text-left transition disabled:opacity-45 ${
                        effectiveRateType === 'usdt'
                          ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-emerald-900">Tasa USDT</span>
                        <span className="text-xs font-extrabold text-emerald-700">
                          Bs. {usdtRate > 0 ? formatRateNumber(usdtRate) : '0,00'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        Efectivo o pagos digitales
                      </p>
                    </button>
                  </div>
                </div>
              )}

              {/* Big Total Banner — Doble Moneda Simultánea ($ USD + Bs.) */}
              <div
                className={`rounded-2xl border p-4 text-center ${
                  effectiveRateType === 'usdt'
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-indigo-50 border-indigo-100'
                }`}
              >
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${
                    effectiveRateType === 'usdt' ? 'text-emerald-700' : 'text-indigo-600'
                  }`}
                >
                  Total a Cobrar
                </p>
                <p
                  className={`mt-1 text-3xl font-extrabold tracking-tight ${
                    effectiveRateType === 'usdt' ? 'text-emerald-950' : 'text-indigo-950'
                  }`}
                >
                  {formatCurrency(cartSummary.total, '$')}{' '}
                  <span className="text-lg font-bold opacity-75">USD</span>
                </p>

                <div
                  className={`mt-2.5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border px-3.5 py-1.5 ${
                    effectiveRateType === 'usdt'
                      ? 'border-emerald-200 bg-white/85 text-emerald-800'
                      : 'border-indigo-200 bg-white/85 text-indigo-800'
                  }`}
                >
                  <span className="text-xl font-extrabold">
                    {syncedVesAmount !== null
                      ? formatCurrency(syncedVesAmount, 'Bs.')
                      : 'Bs. 0,00'}
                  </span>
                  <span className="text-xs font-semibold opacity-80">
                    {syncedRateValue > 0
                      ? `(Tasa ${RATE_TYPE_SHORT[effectiveRateType]}: Bs. ${formatRateNumber(syncedRateValue)})`
                      : '(Sin tasa configurada)'}
                  </span>
                </div>
              </div>

              {/* Payment Method Grid (10 Venezuelan POS methods including BiopagoBDV, Cashea, Zelle, USDT & Pago Mixto) */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { id: 'biopago' as PaymentMethod, label: 'BiopagoBDV', icon: Fingerprint, accent: 'teal' },
                  { id: 'pago_movil' as PaymentMethod, label: 'Pago Móvil', icon: Smartphone, accent: 'indigo' },
                  { id: 'punto_venta' as PaymentMethod, label: 'Punto / Débito', icon: CreditCard, accent: 'indigo' },
                  { id: 'efectivo_usd' as PaymentMethod, label: 'Efectivo USD $', icon: Banknote, accent: 'indigo' },
                  { id: 'efectivo_bs' as PaymentMethod, label: 'Efectivo Bs.', icon: Coins, accent: 'indigo' },
                  { id: 'cashea' as PaymentMethod, label: 'Cashea', icon: CalendarClock, accent: 'amber' },
                  { id: 'zelle' as PaymentMethod, label: 'Zelle', icon: Zap, accent: 'purple' },
                  { id: 'usdt' as PaymentMethod, label: 'Binance / USDT', icon: Wallet, accent: 'emerald' },
                  { id: 'credit' as PaymentMethod, label: 'Crédito / Fiado', icon: UserCheck, accent: 'rose' },
                  { id: 'mixed' as PaymentMethod, label: 'Pago Mixto', icon: Layers, accent: 'purple' },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = paymentMethod === m.id;
                  const activeClass =
                    m.accent === 'teal'
                      ? 'border-teal-600 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                      : m.accent === 'purple'
                      ? 'border-purple-600 bg-purple-50 text-purple-900 ring-2 ring-purple-500/20'
                      : m.accent === 'emerald'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20'
                      : m.accent === 'amber'
                      ? 'border-amber-500 bg-amber-50 text-amber-900 ring-2 ring-amber-500/20'
                      : m.accent === 'rose'
                      ? 'border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-500/20'
                      : 'border-indigo-600 bg-indigo-50 text-indigo-800 ring-2 ring-indigo-500/20';

                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectPaymentMethod(m.id)}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-center text-[11px] font-bold transition ${
                        active
                          ? activeClass
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active
                            ? m.accent === 'teal'
                              ? 'text-teal-600'
                              : m.accent === 'purple'
                              ? 'text-purple-600'
                              : m.accent === 'emerald'
                              ? 'text-emerald-600'
                              : m.accent === 'amber'
                              ? 'text-amber-600'
                              : m.accent === 'rose'
                              ? 'text-rose-600'
                              : 'text-indigo-600'
                            : 'text-slate-400'
                        }`}
                      />
                      <span className="leading-tight">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Asistente para Métodos en Bolívares (BiopagoBDV / Pago Móvil / Punto / Efectivo Bs.) */}
              {isBolivaresMethod(paymentMethod) && syncedVesAmount !== null && (
                <div
                  className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    paymentMethod === 'biopago'
                      ? 'border-teal-300 bg-teal-50/70'
                      : 'border-indigo-200 bg-indigo-50/60'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        paymentMethod === 'biopago' ? 'text-teal-800' : 'text-indigo-700'
                      }`}
                    >
                      Monto exacto a digitar en Bs. · {PAYMENT_METHOD_LABELS[paymentMethod]}
                    </p>
                    <p
                      className={`mt-0.5 text-2xl font-extrabold ${
                        paymentMethod === 'biopago' ? 'text-teal-950' : 'text-indigo-950'
                      }`}
                    >
                      {formatCurrency(syncedVesAmount, 'Bs.')}
                    </p>
                    <p
                      className={`mt-1 text-xs font-semibold ${
                        paymentMethod === 'biopago' ? 'text-teal-800/90' : 'text-indigo-700/90'
                      }`}
                    >
                      Equivalente a{' '}
                      <strong className="font-extrabold">
                        {formatCurrency(cartSummary.total, '$')} USD
                      </strong>{' '}
                      (Tasa {RATE_TYPE_SHORT[effectiveRateType]}: Bs.{' '}
                      {formatRateNumber(syncedRateValue)})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyPlainNumber(syncedVesAmount, 'terminal-main')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition shadow-xs shrink-0 ${
                      copiedAmountKey === 'terminal-main'
                        ? 'bg-emerald-600 text-white'
                        : paymentMethod === 'biopago'
                        ? 'bg-teal-600 text-white hover:bg-teal-700'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                    }`}
                  >
                    {copiedAmountKey === 'terminal-main' ? (
                      <>
                        <Check className="h-4 w-4" />
                        ¡Copiado ({syncedVesAmount.toFixed(2)})!
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copiar {syncedVesAmount.toFixed(2)}
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Asistente para Métodos en Divisas (Efectivo USD $ / Zelle / Binance USDT) */}
              {isUsdMethod && (
                <div
                  className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    paymentMethod === 'usdt'
                      ? 'border-emerald-300 bg-emerald-50/70'
                      : paymentMethod === 'zelle'
                      ? 'border-purple-300 bg-purple-50/70'
                      : 'border-indigo-200 bg-indigo-50/60'
                  }`}
                >
                  <div className="min-w-0">
                    <p
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        paymentMethod === 'usdt'
                          ? 'text-emerald-800'
                          : paymentMethod === 'zelle'
                          ? 'text-purple-800'
                          : 'text-indigo-700'
                      }`}
                    >
                      Monto exacto en divisas · {PAYMENT_METHOD_LABELS[paymentMethod]}
                    </p>
                    <p
                      className={`mt-0.5 text-2xl font-extrabold ${
                        paymentMethod === 'usdt'
                          ? 'text-emerald-950'
                          : paymentMethod === 'zelle'
                          ? 'text-purple-950'
                          : 'text-indigo-950'
                      }`}
                    >
                      {formatCurrency(cartSummary.total, '$')}{' '}
                      <span className="text-base font-bold opacity-80">USD</span>
                    </p>
                    {syncedVesAmount !== null && syncedRateValue > 0 && (
                      <p
                        className={`mt-1 text-xs font-semibold ${
                          paymentMethod === 'usdt'
                            ? 'text-emerald-800/90'
                            : paymentMethod === 'zelle'
                            ? 'text-purple-800/90'
                            : 'text-indigo-700/90'
                        }`}
                      >
                        Equivalente a{' '}
                        <strong className="font-extrabold">
                          {formatCurrency(syncedVesAmount, 'Bs.')}
                        </strong>{' '}
                        (Tasa {RATE_TYPE_SHORT[effectiveRateType]}: Bs.{' '}
                        {formatRateNumber(syncedRateValue)})
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyPlainNumber(cartSummary.total, 'usd-main')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition shadow-xs shrink-0 ${
                      copiedAmountKey === 'usd-main'
                        ? 'bg-emerald-600 text-white'
                        : paymentMethod === 'usdt'
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : paymentMethod === 'zelle'
                        ? 'bg-purple-600 text-white hover:bg-purple-700'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                    }`}
                  >
                    {copiedAmountKey === 'usd-main' ? (
                      <>
                        <Check className="h-4 w-4" />
                        ¡Copiado ({cartSummary.total.toFixed(2)})!
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copiar {cartSummary.total.toFixed(2)}
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Asistente Cashea (Inicial opcional en tienda + saldo financiado en cuotas) */}
              {paymentMethod === 'cashea' && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-amber-900">
                        Asistente Cashea (Inicial + Cuotas)
                      </p>
                      <p className="text-[11px] text-amber-700">
                        Opcional: registra la inicial cobrada en tienda para reflejarla en el ticket.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {[40, 50, 60].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setCasheaDownpayment(
                              roundMoney((cartSummary.total * pct) / 100).toFixed(2)
                            )
                          }
                          className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          {pct}%
                        </button>
                      ))}
                      {casheaDownpayment && (
                        <button
                          type="button"
                          onClick={() => setCasheaDownpayment('')}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
                        >
                          Limpiar
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase text-amber-800">
                        Inicial cobrada ({currency})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={cartSummary.total}
                        value={casheaDownpayment}
                        onChange={(e) => setCasheaDownpayment(e.target.value)}
                        placeholder={`Ej. ${roundMoney(cartSummary.total * 0.4).toFixed(2)}`}
                        className="input-field py-2 text-sm font-extrabold text-amber-950 bg-white"
                      />
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-white px-3 py-2 flex flex-col justify-center">
                      <p className="text-[11px] font-bold uppercase text-slate-500">
                        Saldo financiado Cashea
                      </p>
                      <p className="text-base font-extrabold text-amber-900">
                        {formatCurrency(casheaFinancedUsd, currency)}
                      </p>
                      {casheaInstallmentUsd > 0 && (
                        <p className="text-[11px] text-slate-500">
                          Ref: 3 cuotas de {formatCurrency(casheaInstallmentUsd, currency)}
                        </p>
                      )}
                    </div>
                  </div>

                  {casheaDownVes !== null && casheaDownVes > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2">
                      <span className="text-xs font-semibold text-amber-900">
                        Inicial en Bs (BCV {formatRateNumber(bcvTerminalRate)}):{' '}
                        <strong className="text-sm">
                          {formatCurrency(casheaDownVes, localSymbol)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyPlainNumber(casheaDownVes, 'cashea-down')}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-700"
                      >
                        {copiedAmountKey === 'cashea-down' ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            ¡Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar {casheaDownVes.toFixed(2)}
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Pago Mixto (Split Payment between 2 Methods) */}
              {paymentMethod === 'mixed' && (
                <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-purple-900">
                      Dividir Cobro en 2 Métodos
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const half =
                          mixLeg1Currency === 'local' && localTotalNum !== null
                            ? roundMoney(localTotalNum / 2)
                            : roundMoney(cartSummary.total / 2);
                        setMixLeg1Amount(half.toFixed(2));
                      }}
                      className="rounded-lg border border-purple-200 bg-white px-2 py-0.5 text-[11px] font-bold text-purple-700 hover:bg-purple-100"
                    >
                      50% / 50%
                    </button>
                  </div>

                  {/* Pago 1 */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase text-slate-500">Pago 1</span>
                      {mixRate > 0 && (
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => setMixLeg1Currency('local')}
                            className={`rounded-md px-2 py-0.5 ${
                              mixLeg1Currency === 'local'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-500'
                            }`}
                          >
                            {localSymbol}
                          </button>
                          <button
                            type="button"
                            onClick={() => setMixLeg1Currency('usd')}
                            className={`rounded-md px-2 py-0.5 ${
                              mixLeg1Currency === 'usd'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-500'
                            }`}
                          >
                            {currency}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={mixLeg1Method}
                        onChange={(e) => {
                          const m = e.target.value as CanonicalPaymentMethod;
                          setMixLeg1Method(m);
                          if (isBolivaresMethod(m) && mixRate > 0) setMixLeg1Currency('local');
                          else setMixLeg1Currency('usd');
                        }}
                        className="input-field py-2 text-xs font-bold"
                      >
                        <option value="biopago">BiopagoBDV</option>
                        <option value="cashea">Cashea</option>
                        <option value="pago_movil">Pago Móvil</option>
                        <option value="punto_venta">Punto de Venta / Débito</option>
                        <option value="efectivo_usd">Efectivo USD $</option>
                        <option value="efectivo_bs">Efectivo Bs.</option>
                        <option value="zelle">Zelle</option>
                        <option value="usdt">Binance / USDT</option>
                        <option value="credit">Crédito / Fiado</option>
                      </select>

                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={mixLeg1Amount}
                        onChange={(e) => setMixLeg1Amount(e.target.value)}
                        placeholder={
                          mixLeg1Currency === 'local'
                            ? `Monto en ${localSymbol}`
                            : `Monto en ${currency}`
                        }
                        className="input-field py-2 text-sm font-extrabold text-indigo-700"
                      />
                    </div>

                    {mixLeg1Usd > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          Equivale a: <strong>{formatCurrency(mixLeg1Usd, currency)}</strong>
                          {mixLeg1Ves !== null ? ` · ${formatCurrency(mixLeg1Ves, localSymbol)}` : ''}
                        </span>
                        {isBolivaresMethod(mixLeg1Method) && mixLeg1Ves && mixLeg1Ves > 0 && (
                          <button
                            type="button"
                            onClick={() => handleCopyPlainNumber(mixLeg1Ves, 'mix-leg1')}
                            className="inline-flex items-center gap-1 font-bold text-teal-700 hover:underline"
                          >
                            {copiedAmountKey === 'mix-leg1' ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            Copiar {mixLeg1Ves.toFixed(2)}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pago 2 (Saldo restante automático) */}
                  <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-emerald-700">
                        Pago 2 (Saldo Restante)
                      </span>
                      <div className="text-right">
                        <span className="text-sm font-extrabold text-emerald-700">
                          {formatCurrency(mixLeg2Usd, currency)}
                        </span>
                        {mixLeg2Ves !== null && (
                          <span className="ml-1.5 text-xs font-bold text-indigo-700">
                            ({formatCurrency(mixLeg2Ves, localSymbol)})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={mixLeg2Method}
                        onChange={(e) => setMixLeg2Method(e.target.value as CanonicalPaymentMethod)}
                        className="input-field py-2 text-xs font-bold flex-1"
                      >
                        <option value="efectivo_usd">Efectivo USD $</option>
                        <option value="efectivo_bs">Efectivo Bs.</option>
                        <option value="pago_movil">Pago Móvil</option>
                        <option value="biopago">BiopagoBDV</option>
                        <option value="punto_venta">Punto de Venta / Débito</option>
                        <option value="cashea">Cashea</option>
                        <option value="zelle">Zelle</option>
                        <option value="usdt">Binance / USDT</option>
                        <option value="credit">Crédito / Fiado</option>
                      </select>

                      {isBolivaresMethod(mixLeg2Method) && mixLeg2Ves && mixLeg2Ves > 0 && (
                        <button
                          type="button"
                          onClick={() => handleCopyPlainNumber(mixLeg2Ves, 'mix-leg2')}
                          className="btn-secondary py-2 px-2.5 text-[11px] text-teal-700 border-teal-200 bg-teal-50/70 shrink-0"
                        >
                          {copiedAmountKey === 'mix-leg2' ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {mixLeg2Ves.toFixed(2)}
                        </button>
                      )}
                    </div>
                  </div>

                  {rawLeg1 > 0 && !isMixedValid && (
                    <p className="text-[11px] font-semibold text-rose-600">
                      El Pago 1 debe ser mayor a 0 y menor al total ({formatCurrency(cartSummary.total, currency)}).
                    </p>
                  )}
                </div>
              )}

              {/* Cash Change Calculator (Efectivo USD o Efectivo Bs) */}
              {isCashMethod && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">
                        Monto recibido ({cashInputCurrency === 'local' ? localSymbol : currency})
                      </label>
                      {activeRate > 0 && (
                        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                          <button
                            type="button"
                            onClick={() => handleSwitchCashCurrency('usd')}
                            className={`rounded-md px-2 py-0.5 ${
                              cashInputCurrency === 'usd'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-500'
                            }`}
                          >
                            {currency}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSwitchCashCurrency('local')}
                            className={`rounded-md px-2 py-0.5 ${
                              cashInputCurrency === 'local'
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-500'
                            }`}
                          >
                            {localSymbol}
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      autoFocus
                      value={amountReceived}
                      onChange={(e) => setAmountReceived(e.target.value)}
                      className="input-field text-lg font-extrabold"
                    />
                  </div>

                  {/* Quick bill pills */}
                  {cashInputCurrency === 'usd' ? (
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        cartSummary.total,
                        Math.ceil(cartSummary.total / 5) * 5,
                        Math.ceil(cartSummary.total / 10) * 10,
                        Math.ceil(cartSummary.total / 20) * 20,
                        Math.ceil(cartSummary.total / 50) * 50,
                      ]
                        .filter((v, idx, arr) => v >= cartSummary.total && arr.indexOf(v) === idx)
                        .slice(0, 4)
                        .map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setAmountReceived(val.toFixed(2))}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                          >
                            {val === cartSummary.total ? 'Exacto' : formatCurrency(val, currency)}
                          </button>
                        ))}
                    </div>
                  ) : (
                    localTotalNum !== null && (
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          localTotalNum,
                          Math.ceil(localTotalNum / 50) * 50,
                          Math.ceil(localTotalNum / 100) * 100,
                          Math.ceil(localTotalNum / 500) * 500,
                        ]
                          .filter((v, idx, arr) => v >= localTotalNum && arr.indexOf(v) === idx)
                          .slice(0, 4)
                          .map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setAmountReceived(val.toFixed(2))}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                            >
                              {val === localTotalNum ? 'Exacto' : formatCurrency(val, localSymbol)}
                            </button>
                          ))}
                      </div>
                    )
                  )}

                  <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
                    <span className="text-xs font-semibold text-slate-600">Vuelto / Cambio:</span>
                    <div className="text-right">
                      <span
                        className={`text-base font-extrabold ${
                          !isCashSufficient ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {!isCashSufficient
                          ? cashInputCurrency === 'local' && localTotalNum !== null
                            ? `Faltan ${formatCurrency(roundMoney(localTotalNum - rawReceived), localSymbol)}`
                            : `Faltan ${formatCurrency(roundMoney(cartSummary.total - receivedUsd), currency)}`
                          : formatCurrency(changeAmountUsd, currency)}
                      </span>
                      {isCashSufficient && secondaryChange && changeAmountUsd > 0 && (
                        <p className="text-xs font-bold text-slate-600">
                          ≈ {secondaryChange}{' '}
                          <span className="text-[10px] font-medium text-slate-400">
                            ({RATE_TYPE_SHORT[effectiveRateType]})
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Credit / Fiado Customer Selector (applies to full credit OR mixed sale with credit leg) */}
              {involvesCredit && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-amber-900 mb-1.5">
                      Cliente Asociado al Fiado ({formatCurrency(mixedCreditUsd, currency)}) *
                    </label>
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => setSelectedCustomerId(e.target.value)}
                      className="input-field"
                    >
                      <option value="">-- Selecciona un cliente registrado --</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (Deuda actual: {formatCurrency(c.current_debt, currency)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedCustomer && (
                    <div className="rounded-lg bg-white border border-amber-200/80 p-3 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Saldo actual:</span>
                        <span className="font-semibold">
                          {formatCurrency(selectedCustomer.current_debt, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Nuevo saldo proyectado:</span>
                        <span className="font-extrabold text-amber-800">
                          {formatCurrency(creditProjectedDebt, currency)}
                        </span>
                      </div>
                      {selectedCustomer.credit_limit > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Límite de crédito:</span>
                          <span className="font-semibold">
                            {formatCurrency(selectedCustomer.credit_limit, currency)}
                          </span>
                        </div>
                      )}
                      {exceedsCreditLimit && (
                        <div className="mt-2 flex items-center gap-1.5 rounded-md bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          Atención: esta venta excede el límite de crédito configurado.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="btn-secondary"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  processingSale ||
                  (isCashMethod && !isCashSufficient) ||
                  (paymentMethod === 'mixed' && !isMixedValid) ||
                  (involvesCredit && !selectedCustomerId)
                }
                onClick={handleConfirmSale}
                className="btn-emerald px-6"
              >
                {processingSale ? 'Registrando Venta...' : 'Confirmar y Emitir Ticket'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barcode Camera Scanner */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          const matched = handleBarcodeMatch(code);
          if (!matched) {
            setSearch(code);
            toast.error(`No se encontró ningún producto con el código "${code}".`);
          }
        }}
      />

      {/* Digital / Thermal Receipt Modal */}
      <ReceiptModal
        sale={completedSale}
        store={store}
        customer={customers.find((c) => c.id === completedSaleCustomerId) || null}
        onClose={() => setCompletedSale(null)}
        actionLabel="Nueva Venta"
      />
    </div>
  );
}
