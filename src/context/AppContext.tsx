import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { isSuperAdminEmail, isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  ExchangeRateSyncResult,
  syncStoreExchangeRates,
} from '@/services/exchangeRateService';
import {
  adjustInventoryRecord,
  completeSaleRecord,
  CompleteSaleInput,
  createCategoryRecord,
  createCustomerRecord,
  createProductRecord,
  createStoreRecord,
  CustomerInput,
  deleteCategoryRecord,
  deleteCustomerRecord,
  deleteProductRecord,
  enterInstantDemoAccount,
  fetchAllStoreData,
  fetchStoreByOwner,
  getLocalSession,
  ProductInput,
  recordCustomerPaymentRecord,
  seedDemoCatalogForStore,
  signInUser,
  signOutUser,
  signUpUser,
  submitSubscriptionPaymentRecord,
  SubmitSubscriptionPaymentInput,
  TenantDataBundle,
  updateCustomerRecord,
  updateProductRecord,
  updateStoreRecord,
} from '@/lib/dataService';
import {
  clearOfflineAuthSnapshot,
  enqueueSyncOperation,
  generateLocalId,
  generateOfflineSaleNumber,
  getPendingSyncOperations,
  isLikelyNetworkError,
  loadOfflineAuthSnapshot,
  loadOfflineStoreSnapshotByOwner,
  removeSyncOperation,
  saveOfflineAuthSnapshot,
  saveOfflineStoreSnapshot,
  SyncQueueItem,
  updateSyncOperationError,
} from '@/lib/offlineSync';
import {
  AppUser,
  Category,
  Customer,
  CustomerPayment,
  InventoryMovement,
  MovementType,
  Product,
  Sale,
  SaleItem,
  Store,
  SubscriptionPayment,
} from '@/types/database';
import { getSaleCreditUsdAmount, roundMoney } from '@/utils/format';

const DEMO_MODE_PREF_KEY = 'kioskopos_demo_mode_pref';
const SYNC_INTERVAL_MS = 20000;

interface AppContextValue {
  user: AppUser | null;
  store: Store | null;
  categories: Category[];
  products: Product[];
  movements: InventoryMovement[];
  customers: Customer[];
  customerPayments: CustomerPayment[];
  sales: Sale[];
  subscriptionPayments: SubscriptionPayment[];
  authLoading: boolean;
  dataLoading: boolean;
  isDemoMode: boolean;
  isSuperAdmin: boolean;
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncingQueue: boolean;
  syncingRates: boolean;
  rateSyncWarning: string | null;
  syncExchangeRates: (options?: { silent?: boolean }) => Promise<ExchangeRateSyncResult | null>;
  syncPendingOperations: (options?: { manual?: boolean }) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsEmailConfirmation?: boolean }>;
  enterDemoMode: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshData: () => Promise<void>;
  createStore: (payload: Omit<Store, 'id' | 'owner_id' | 'created_at'>, loadDemoData?: boolean) => Promise<Store>;
  updateStore: (payload: Partial<Omit<Store, 'id' | 'owner_id' | 'created_at'>>) => Promise<Store>;
  addCategory: (name: string, color: string) => Promise<Category>;
  removeCategory: (categoryId: string) => Promise<void>;
  addProduct: (input: ProductInput) => Promise<Product>;
  editProduct: (productId: string, input: Partial<ProductInput>) => Promise<Product>;
  removeProduct: (productId: string) => Promise<void>;
  adjustInventory: (
    product: Product,
    type: Exclude<MovementType, 'sale'>,
    quantity: number,
    reason: string
  ) => Promise<void>;
  addCustomer: (input: CustomerInput) => Promise<Customer>;
  editCustomer: (customerId: string, input: Partial<CustomerInput>) => Promise<Customer>;
  removeCustomer: (customerId: string) => Promise<void>;
  recordCustomerPayment: (
    customer: Customer,
    amount: number,
    paymentMethod: 'cash' | 'transfer' | 'card',
    notes: string
  ) => Promise<void>;
  completeSale: (input: Omit<CompleteSaleInput, 'storeId' | 'existingSalesCount'>) => Promise<Sale>;
  submitSubscriptionPayment: (
    input: Omit<SubmitSubscriptionPaymentInput, 'store' | 'userId'>
  ) => Promise<{ payment: SubscriptionPayment; store: Store; autoActivatedTrial: boolean }>;
  loadDemoCatalog: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

/**
 * Superpone operaciones pendientes de la cola offline sobre un bundle recién cargado
 * para que stock, fiados y ventas no retrocedan mientras se vacía la cola.
 */
function applyPendingQueueOverlay(
  bundle: TenantDataBundle,
  pending: SyncQueueItem[]
): TenantDataBundle {
  if (pending.length === 0) return bundle;

  const products = bundle.products.map((p) => ({ ...p }));
  const customers = bundle.customers.map((c) => ({ ...c }));
  const sales = [...bundle.sales];
  const movements = [...bundle.movements];
  const customerPayments = [...bundle.customerPayments];

  const existingSaleNumbers = new Set(sales.map((s) => s.sale_number));

  for (const op of pending) {
    if (op.type === 'sale' && op.salePayload) {
      const sp = op.salePayload;
      if (existingSaleNumbers.has(sp.saleNumber)) continue;

      const saleItems: SaleItem[] = sp.items.map((it, idx) => ({
        id: `${op.local_id}-item-${idx}`,
        sale_id: op.local_id,
        product_id: it.product.id,
        product_name: it.product.name,
        quantity: it.quantity,
        unit_price: roundMoney(it.unitPrice),
        unit_cost: roundMoney(it.product.cost_price),
        subtotal: roundMoney(it.unitPrice * it.quantity),
      }));

      sales.unshift({
        id: op.local_id,
        store_id: op.store_id,
        customer_id: sp.customerId,
        sale_number: sp.saleNumber,
        subtotal: roundMoney(sp.subtotal),
        discount: roundMoney(sp.discount),
        total: roundMoney(sp.total),
        payment_method: sp.paymentMethod,
        payment_details: sp.paymentDetails ?? null,
        amount_received: sp.amountReceived,
        change_amount: sp.changeAmount,
        applied_rate_type: sp.appliedRateType,
        applied_exchange_rate: sp.appliedExchangeRate,
        local_currency_symbol: sp.localCurrencySymbol,
        local_total: sp.localTotal,
        status: 'completed',
        created_at: op.created_at,
        items: saleItems,
      });

      for (const it of sp.items) {
        const pIdx = products.findIndex((p) => p.id === it.product.id);
        if (pIdx !== -1) {
          const prevStock = Number(products[pIdx].current_stock);
          const nextStock = Math.max(0, Number((prevStock - it.quantity).toFixed(3)));
          products[pIdx] = { ...products[pIdx], current_stock: nextStock };
          movements.unshift({
            id: `${op.local_id}-mov-${it.product.id}`,
            store_id: op.store_id,
            product_id: it.product.id,
            type: 'sale',
            quantity: -it.quantity,
            previous_stock: prevStock,
            new_stock: nextStock,
            reason: `Venta ${sp.saleNumber} (pendiente sync)`,
            created_at: op.created_at,
          });
        }
      }

      const creditDelta = getSaleCreditUsdAmount(sp.paymentMethod, sp.total, sp.paymentDetails);
      if (creditDelta > 0 && sp.customerId) {
        const cIdx = customers.findIndex((c) => c.id === sp.customerId);
        if (cIdx !== -1) {
          customers[cIdx] = {
            ...customers[cIdx],
            current_debt: roundMoney(customers[cIdx].current_debt + creditDelta),
          };
        }
      }
    } else if (op.type === 'customer_payment' && op.customerPaymentPayload) {
      const cp = op.customerPaymentPayload;
      const alreadyExists = customerPayments.some(
        (existing) =>
          existing.customer_id === cp.customerId && existing.created_at === op.created_at
      );
      if (alreadyExists) continue;

      const cIdx = customers.findIndex((c) => c.id === cp.customerId);
      if (cIdx !== -1) {
        customers[cIdx] = {
          ...customers[cIdx],
          current_debt: roundMoney(Math.max(0, customers[cIdx].current_debt - cp.amount)),
        };
      }
      customerPayments.unshift({
        id: op.local_id,
        store_id: op.store_id,
        customer_id: cp.customerId,
        amount: cp.amount,
        payment_method: cp.paymentMethod,
        notes: cp.notes,
        previous_debt: cp.previousDebt,
        new_debt: cp.newDebt,
        created_at: op.created_at,
      });
    }
  }

  return {
    ...bundle,
    products,
    customers,
    sales,
    movements,
    customerPayments,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    if (!isSupabaseConfigured) return true;
    return localStorage.getItem(DEMO_MODE_PREF_KEY) === 'true';
  });

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);

  const [user, setUser] = useState<AppUser | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerPayments, setCustomerPayments] = useState<CustomerPayment[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [subscriptionPayments, setSubscriptionPayments] = useState<SubscriptionPayment[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncingRates, setSyncingRates] = useState(false);
  const [rateSyncWarning, setRateSyncWarning] = useState<string | null>(null);

  const autoSyncedStoreRef = useRef<string | null>(null);
  const syncingQueueRef = useRef(false);
  const manualSignOutRef = useRef(false);

  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const applyLoadedBundle = useCallback(
    (foundStore: Store | null, bundle: TenantDataBundle | null) => {
      setStore(foundStore);
      if (foundStore && bundle) {
        setCategories(bundle.categories);
        setProducts(bundle.products);
        setMovements(bundle.movements);
        setCustomers(bundle.customers);
        setCustomerPayments(bundle.customerPayments);
        setSales(bundle.sales);
        setSubscriptionPayments(bundle.subscriptionPayments);
      } else {
        setCategories([]);
        setProducts([]);
        setMovements([]);
        setCustomers([]);
        setCustomerPayments([]);
        setSales([]);
        setSubscriptionPayments([]);
      }
    },
    []
  );

  const loadStoreAndData = useCallback(
    async (ownerId: string, demo: boolean, knownUser?: AppUser | null) => {
      setDataLoading(true);
      try {
        // En modo offline (no demo), restaurar instantáneamente desde IndexedDB sin fallar
        if (!demo && typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = await loadOfflineStoreSnapshotByOwner(ownerId);
          if (cached) {
            const pending = await getPendingSyncOperations(cached.storeId);
            setPendingSyncCount(pending.length);
            applyLoadedBundle(cached.store, {
              categories: cached.categories,
              products: cached.products,
              movements: cached.movements,
              customers: cached.customers,
              customerPayments: cached.customerPayments,
              sales: cached.sales,
              subscriptionPayments: cached.subscriptionPayments,
            });
            return;
          }
        }

        const foundStore = await fetchStoreByOwner(ownerId, demo);
        if (foundStore) {
          const rawBundle = await fetchAllStoreData(foundStore.id, demo);
          const pending = demo ? [] : await getPendingSyncOperations(foundStore.id);
          setPendingSyncCount(pending.length);

          const effectiveBundle = applyPendingQueueOverlay(rawBundle, pending);
          applyLoadedBundle(foundStore, effectiveBundle);

          if (!demo) {
            if (knownUser) {
              saveOfflineAuthSnapshot(knownUser, foundStore.id);
            }
            void saveOfflineStoreSnapshot({
              storeId: foundStore.id,
              ownerId,
              store: foundStore,
              categories: effectiveBundle.categories,
              products: effectiveBundle.products,
              movements: effectiveBundle.movements,
              customers: effectiveBundle.customers,
              customerPayments: effectiveBundle.customerPayments,
              sales: effectiveBundle.sales,
              subscriptionPayments: effectiveBundle.subscriptionPayments,
              updatedAt: new Date().toISOString(),
            });
          }
        } else {
          setPendingSyncCount(0);
          applyLoadedBundle(null, null);
        }
      } catch (err) {
        // Respaldo automático a IndexedDB si la red falló
        if (!demo && isLikelyNetworkError(err)) {
          const cached = await loadOfflineStoreSnapshotByOwner(ownerId);
          if (cached) {
            const pending = await getPendingSyncOperations(cached.storeId);
            setPendingSyncCount(pending.length);
            applyLoadedBundle(cached.store, {
              categories: cached.categories,
              products: cached.products,
              movements: cached.movements,
              customers: cached.customers,
              customerPayments: cached.customerPayments,
              sales: cached.sales,
              subscriptionPayments: cached.subscriptionPayments,
            });
            toast.warning('Sin conexión estable. Trabajando con caché local guardada.');
            return;
          }
        }
        toast.error(err instanceof Error ? err.message : 'Error cargando datos del comercio');
      } finally {
        setDataLoading(false);
      }
    },
    [applyLoadedBundle]
  );

  // Initialize authentication session (offline-resilient)
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      setAuthLoading(true);
      try {
        if (isDemoMode || !supabase) {
          const localUser = getLocalSession();
          if (active) {
            setUser(localUser);
            if (localUser) {
              await loadStoreAndData(localUser.id, true, localUser);
            }
          }
        } else {
          let sessionUser = null;
          try {
            const { data } = await supabase.auth.getSession();
            sessionUser = data.session?.user || null;
          } catch {
            sessionUser = null;
          }

          if (active) {
            if (sessionUser) {
              const appUser: AppUser = {
                id: sessionUser.id,
                email: sessionUser.email || '',
                full_name: sessionUser.user_metadata?.full_name as string | undefined,
              };
              saveOfflineAuthSnapshot(appUser, null);
              setUser(appUser);
              await loadStoreAndData(appUser.id, false, appUser);
            } else if (typeof navigator !== 'undefined' && !navigator.onLine) {
              // Si estamos offline y Supabase no pudo refrescar el token, restaurar sesión guardada
              const offlineAuth = loadOfflineAuthSnapshot();
              if (offlineAuth?.user) {
                setUser(offlineAuth.user);
                await loadStoreAndData(offlineAuth.user.id, false, offlineAuth.user);
              } else {
                setUser(null);
              }
            } else {
              setUser(null);
            }
          }
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    }

    bootstrap();

    if (!isDemoMode && supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (session?.user) {
          const appUser: AppUser = {
            id: session.user.id,
            email: session.user.email || '',
            full_name: session.user.user_metadata?.full_name as string | undefined,
          };
          saveOfflineAuthSnapshot(appUser, null);
          setUser(appUser);
          if (event === 'SIGNED_IN') {
            void loadStoreAndData(appUser.id, false, appUser);
          }
        } else {
          // Nunca cerrar la sesión por un error de red/refresh cuando no hay internet
          const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
          if (!manualSignOutRef.current && offlineNow) {
            return;
          }
          if (event === 'SIGNED_OUT') {
            setUser(null);
            applyLoadedBundle(null, null);
          }
        }
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, [isDemoMode, loadStoreAndData, applyLoadedBundle]);

  const refreshData = useCallback(async () => {
    if (!user) return;
    await loadStoreAndData(user.id, isDemoMode, user);
  }, [user, isDemoMode, loadStoreAndData]);

  // Persist IndexedDB snapshot whenever key store data changes online/offline
  useEffect(() => {
    if (isDemoMode || !store || !user) return;
    saveOfflineAuthSnapshot(user, store.id);
    void saveOfflineStoreSnapshot({
      storeId: store.id,
      ownerId: user.id,
      store,
      categories,
      products,
      movements,
      customers,
      customerPayments,
      sales,
      subscriptionPayments,
      updatedAt: new Date().toISOString(),
    });
  }, [
    isDemoMode,
    store,
    user,
    categories,
    products,
    movements,
    customers,
    customerPayments,
    sales,
    subscriptionPayments,
  ]);

  // ============================================================================
  // FIFO OFFLINE SYNC QUEUE PROCESSOR
  // ============================================================================
  const syncPendingOperations = useCallback(
    async (options?: { manual?: boolean }) => {
      if (isDemoMode || !store || !user) return;
      if (syncingQueueRef.current) return;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (options?.manual) {
          toast.warning('Aún no hay conexión a internet. Tus ventas siguen seguras en el equipo.');
        }
        return;
      }

      const pending = await getPendingSyncOperations(store.id);
      setPendingSyncCount(pending.length);
      if (pending.length === 0) {
        if (options?.manual) {
          toast.success('Todo está sincronizado con la nube.');
        }
        return;
      }

      syncingQueueRef.current = true;
      setIsSyncingQueue(true);
      let syncedCount = 0;

      try {
        for (const item of pending) {
          try {
            if (item.type === 'sale' && item.salePayload) {
              const sp = item.salePayload;
              await completeSaleRecord(
                {
                  storeId: item.store_id,
                  customerId: sp.customerId,
                  items: sp.items,
                  subtotal: sp.subtotal,
                  discount: sp.discount,
                  total: sp.total,
                  paymentMethod: sp.paymentMethod,
                  paymentDetails: sp.paymentDetails ?? null,
                  amountReceived: sp.amountReceived,
                  changeAmount: sp.changeAmount,
                  appliedRateType: sp.appliedRateType,
                  appliedExchangeRate: sp.appliedExchangeRate,
                  localCurrencySymbol: sp.localCurrencySymbol,
                  localTotal: sp.localTotal,
                  existingSalesCount: 0,
                  saleNumberOverride: sp.saleNumber,
                  createdAtOverride: item.created_at,
                },
                false
              );
              await removeSyncOperation(item.local_id);
              syncedCount++;
            } else if (item.type === 'customer_payment' && item.customerPaymentPayload) {
              const cp = item.customerPaymentPayload;
              const targetCustomer = customers.find((c) => c.id === cp.customerId) || {
                id: cp.customerId,
                store_id: item.store_id,
                name: cp.customerName,
                phone: '',
                tax_id: '',
                credit_limit: 0,
                current_debt: cp.previousDebt,
                created_at: item.created_at,
              };
              await recordCustomerPaymentRecord(
                item.store_id,
                targetCustomer,
                cp.amount,
                cp.paymentMethod,
                cp.notes,
                false,
                { createdAtOverride: item.created_at }
              );
              await removeSyncOperation(item.local_id);
              syncedCount++;
            }
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : 'Error de sincronización';
            await updateSyncOperationError(item.local_id, errMsg);
            if (isLikelyNetworkError(err)) {
              // Cortar barrido preservando el orden cronológico FIFO hasta que vuelva la señal
              break;
            }
          }
        }

        const remaining = await getPendingSyncOperations(store.id);
        setPendingSyncCount(remaining.length);

        if (syncedCount > 0) {
          await loadStoreAndData(user.id, false, user);
          toast.success(
            syncedCount === 1
              ? '1 operación offline sincronizada con Supabase.'
              : `${syncedCount} operaciones offline sincronizadas con Supabase.`
          );
        } else if (options?.manual && remaining.length > 0) {
          toast.warning(
            'No se pudieron subir las operaciones pendientes todavía. Se reintentará automáticamente.'
          );
        }
      } finally {
        syncingQueueRef.current = false;
        setIsSyncingQueue(false);
      }
    },
    [isDemoMode, store, user, customers, loadStoreAndData]
  );

  // Listen for browser online/offline events + 20s periodic sweep
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncPendingOperations({ manual: false });
    };
    const handleOffline = () => {
      setIsOnline(false);
      toast.warning('Sin conexión a internet. Kiosco VPOS continúa operando en Modo Offline.', {
        duration: 4500,
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const timer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        void syncPendingOperations({ manual: false });
      }
    }, SYNC_INTERVAL_MS);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(timer);
    };
  }, [syncPendingOperations]);

  // Trigger an immediate sync pass once store loads online if there are pending items
  useEffect(() => {
    if (!isDemoMode && store && isOnline && pendingSyncCount > 0) {
      void syncPendingOperations({ manual: false });
    }
  }, [isDemoMode, store, isOnline, pendingSyncCount, syncPendingOperations]);

  const syncExchangeRates = useCallback(
    async (options?: { silent?: boolean }): Promise<ExchangeRateSyncResult | null> => {
      if (!store) return null;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const msg = 'Sin internet. Usando la última tasa guardada.';
        setRateSyncWarning(msg);
        if (!options?.silent) {
          toast.warning(msg);
        }
        return null;
      }

      setSyncingRates(true);
      try {
        const result = await syncStoreExchangeRates(store, isDemoMode);
        if (result.status !== 'fallback') {
          setStore(result.store);
        }
        if (result.status === 'success') {
          setRateSyncWarning(null);
          if (!options?.silent) {
            toast.success(result.message);
          }
        } else {
          setRateSyncWarning(result.message);
          toast.warning(result.message, { duration: 4500 });
        }
        return result;
      } catch (err) {
        const fallbackMsg =
          store.bcv_rate > 0 || store.usdt_rate > 0
            ? 'No se pudo actualizar las tasas. Se mantiene la última tasa guardada.'
            : err instanceof Error
            ? err.message
            : 'No se pudo sincronizar las tasas.';
        setRateSyncWarning(fallbackMsg);
        toast.warning(fallbackMsg, { duration: 4500 });
        return null;
      } finally {
        setSyncingRates(false);
      }
    },
    [store, isDemoMode]
  );

  // Sincronización automática discreta de tasas si faltan o pasaron > 15 min (solo online)
  useEffect(() => {
    if (!store) {
      autoSyncedStoreRef.current = null;
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (autoSyncedStoreRef.current === store.id) return;
    autoSyncedStoreRef.current = store.id;

    const STALE_MS = 15 * 60 * 1000;
    const lastSyncMs = store.rates_updated_at ? new Date(store.rates_updated_at).getTime() : 0;
    const isStale = !lastSyncMs || Number.isNaN(lastSyncMs) || Date.now() - lastSyncMs > STALE_MS;

    if (store.bcv_rate <= 0 || store.usdt_rate <= 0 || isStale) {
      void syncExchangeRates({ silent: true });
    }
  }, [store, syncExchangeRates]);

  const signIn = async (email: string, password: string) => {
    const loggedUser = await signInUser(email, password, isDemoMode);
    if (!isDemoMode) saveOfflineAuthSnapshot(loggedUser, null);
    setUser(loggedUser);
    await loadStoreAndData(loggedUser.id, isDemoMode, loggedUser);
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const res = await signUpUser(email, password, fullName, isDemoMode);
    if (!res.needsEmailConfirmation) {
      if (!isDemoMode) saveOfflineAuthSnapshot(res.user, null);
      setUser(res.user);
      await loadStoreAndData(res.user.id, isDemoMode, res.user);
    }
    return { needsEmailConfirmation: res.needsEmailConfirmation };
  };

  const enterDemoMode = async () => {
    localStorage.setItem(DEMO_MODE_PREF_KEY, 'true');
    setIsDemoMode(true);
    const demoUser = await enterInstantDemoAccount();
    setUser(demoUser);
    await loadStoreAndData(demoUser.id, true, demoUser);
  };

  const signOut = async () => {
    manualSignOutRef.current = true;
    try {
      clearOfflineAuthSnapshot();
      await signOutUser(isDemoMode);
      if (isSupabaseConfigured) {
        localStorage.removeItem(DEMO_MODE_PREF_KEY);
        setIsDemoMode(false);
      }
      setUser(null);
      setPendingSyncCount(0);
      setRateSyncWarning(null);
      autoSyncedStoreRef.current = null;
      applyLoadedBundle(null, null);
    } finally {
      window.setTimeout(() => {
        manualSignOutRef.current = false;
      }, 500);
    }
  };

  const createStore = async (
    payload: Omit<Store, 'id' | 'owner_id' | 'created_at'>,
    loadDemoData = false
  ) => {
    if (!user) throw new Error('Sesión no iniciada.');
    const created = await createStoreRecord(user.id, payload, isDemoMode);
    setStore(created);
    const initialBundle = await fetchAllStoreData(created.id, isDemoMode);
    if (loadDemoData) {
      await seedDemoCatalogForStore(created.id, initialBundle.categories, isDemoMode);
    }
    await loadStoreAndData(user.id, isDemoMode, user);
    return created;
  };

  const updateStore = async (payload: Partial<Omit<Store, 'id' | 'owner_id' | 'created_at'>>) => {
    if (!store) throw new Error('Comercio no encontrado.');
    const updated = await updateStoreRecord(store.id, payload, isDemoMode);
    setStore(updated);
    if (payload.bcv_rate !== undefined || payload.usdt_rate !== undefined) {
      setRateSyncWarning(null);
    }
    return updated;
  };

  const addCategory = async (name: string, color: string) => {
    if (!store) throw new Error('Comercio no configurado.');
    const created = await createCategoryRecord(store.id, name, color, isDemoMode);
    setCategories((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    return created;
  };

  const removeCategory = async (categoryId: string) => {
    await deleteCategoryRecord(categoryId, isDemoMode);
    setCategories((prev) => prev.filter((c) => c.id !== categoryId));
    setProducts((prev) => prev.map((p) => (p.category_id === categoryId ? { ...p, category_id: null } : p)));
  };

  const addProduct = async (input: ProductInput) => {
    if (!store) throw new Error('Comercio no configurado.');
    const { product, movement } = await createProductRecord(store.id, input, isDemoMode);
    setProducts((prev) => [product, ...prev]);
    if (movement) {
      setMovements((prev) => [movement, ...prev]);
    }
    return product;
  };

  const editProduct = async (productId: string, input: Partial<ProductInput>) => {
    const updated = await updateProductRecord(productId, input, isDemoMode);
    setProducts((prev) => prev.map((p) => (p.id === productId ? updated : p)));
    return updated;
  };

  const removeProduct = async (productId: string) => {
    await deleteProductRecord(productId, isDemoMode);
    setProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  const adjustInventory = async (
    product: Product,
    type: Exclude<MovementType, 'sale'>,
    quantity: number,
    reason: string
  ) => {
    if (!store) throw new Error('Comercio no configurado.');
    const { product: updated, movement } = await adjustInventoryRecord(
      store.id,
      product,
      type,
      quantity,
      reason,
      isDemoMode
    );
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setMovements((prev) => [movement, ...prev]);
  };

  const addCustomer = async (input: CustomerInput) => {
    if (!store) throw new Error('Comercio no configurado.');
    const created = await createCustomerRecord(store.id, input, isDemoMode);
    setCustomers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    return created;
  };

  const editCustomer = async (customerId: string, input: Partial<CustomerInput>) => {
    const updated = await updateCustomerRecord(customerId, input, isDemoMode);
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId ? updated : c)).sort((a, b) => a.name.localeCompare(b.name))
    );
    return updated;
  };

  const removeCustomer = async (customerId: string) => {
    await deleteCustomerRecord(customerId, isDemoMode);
    setCustomers((prev) => prev.filter((c) => c.id !== customerId));
  };

  const recordCustomerPayment = async (
    customer: Customer,
    amount: number,
    paymentMethod: 'cash' | 'transfer' | 'card',
    notes: string
  ) => {
    if (!store) throw new Error('Comercio no configurado.');

    const enqueueOfflineCustomerPayment = async () => {
      const localId = generateLocalId();
      const createdAt = new Date().toISOString();
      const safeAmount = roundMoney(Math.min(amount, customer.current_debt));
      if (safeAmount <= 0) throw new Error('El monto del abono debe ser mayor a 0.');
      const prevDebt = roundMoney(customer.current_debt);
      const newDebt = roundMoney(Math.max(0, prevDebt - safeAmount));

      await enqueueSyncOperation({
        local_id: localId,
        store_id: store.id,
        type: 'customer_payment',
        created_at: createdAt,
        attempts: 0,
        last_error: null,
        customerPaymentPayload: {
          customerId: customer.id,
          customerName: customer.name,
          amount: safeAmount,
          paymentMethod,
          notes: notes.trim() || 'Abono a cuenta pendiente',
          previousDebt: prevDebt,
          newDebt,
        },
      });

      const localPayment: CustomerPayment = {
        id: localId,
        store_id: store.id,
        customer_id: customer.id,
        amount: safeAmount,
        payment_method: paymentMethod,
        notes: notes.trim() || 'Abono a cuenta pendiente',
        previous_debt: prevDebt,
        new_debt: newDebt,
        created_at: createdAt,
      };

      setCustomers((prev) =>
        prev.map((c) => (c.id === customer.id ? { ...c, current_debt: newDebt } : c))
      );
      setCustomerPayments((prev) => [localPayment, ...prev]);
      const pending = await getPendingSyncOperations(store.id);
      setPendingSyncCount(pending.length);
      toast.info('Abono guardado localmente (Modo Offline). Se subirá al volver internet.');
    };

    if (!isDemoMode && typeof navigator !== 'undefined' && !navigator.onLine) {
      await enqueueOfflineCustomerPayment();
      return;
    }

    try {
      const { customer: updated, payment } = await recordCustomerPaymentRecord(
        store.id,
        customer,
        amount,
        paymentMethod,
        notes,
        isDemoMode
      );
      setCustomers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setCustomerPayments((prev) => [payment, ...prev]);
    } catch (err) {
      if (!isDemoMode && isLikelyNetworkError(err)) {
        setIsOnline(false);
        await enqueueOfflineCustomerPayment();
        return;
      }
      throw err;
    }
  };

  const completeSale = async (input: Omit<CompleteSaleInput, 'storeId' | 'existingSalesCount'>) => {
    if (!store) throw new Error('Comercio no configurado.');

    const enqueueOfflineSale = async (): Promise<Sale> => {
      const localId = generateLocalId();
      const saleNumber = generateOfflineSaleNumber(localId);
      const createdAt = new Date().toISOString();

      await enqueueSyncOperation({
        local_id: localId,
        store_id: store.id,
        type: 'sale',
        created_at: createdAt,
        attempts: 0,
        last_error: null,
        salePayload: {
          saleNumber,
          customerId: input.customerId,
          items: input.items,
          subtotal: roundMoney(input.subtotal),
          discount: roundMoney(input.discount),
          total: roundMoney(input.total),
          paymentMethod: input.paymentMethod,
          paymentDetails: input.paymentDetails ?? null,
          amountReceived: input.amountReceived ?? null,
          changeAmount: input.changeAmount ?? null,
          appliedRateType: input.appliedRateType ?? null,
          appliedExchangeRate: input.appliedExchangeRate ?? null,
          localCurrencySymbol: input.localCurrencySymbol ?? null,
          localTotal:
            input.localTotal !== undefined && input.localTotal !== null
              ? roundMoney(input.localTotal)
              : null,
        },
      });

      const localSaleItems: SaleItem[] = input.items.map((item, idx) => ({
        id: `${localId}-item-${idx}`,
        sale_id: localId,
        product_id: item.product.id,
        product_name: item.product.name,
        quantity: item.quantity,
        unit_price: roundMoney(item.unitPrice),
        unit_cost: roundMoney(item.product.cost_price),
        subtotal: roundMoney(item.unitPrice * item.quantity),
      }));

      const localSale: Sale = {
        id: localId,
        store_id: store.id,
        customer_id: input.customerId,
        sale_number: saleNumber,
        subtotal: roundMoney(input.subtotal),
        discount: roundMoney(input.discount),
        total: roundMoney(input.total),
        payment_method: input.paymentMethod,
        payment_details: input.paymentDetails ?? null,
        amount_received: input.amountReceived ?? null,
        change_amount: input.changeAmount ?? null,
        applied_rate_type: input.appliedRateType ?? null,
        applied_exchange_rate: input.appliedExchangeRate ?? null,
        local_currency_symbol: input.localCurrencySymbol ?? null,
        local_total:
          input.localTotal !== undefined && input.localTotal !== null
            ? roundMoney(input.localTotal)
            : null,
        status: 'completed',
        created_at: createdAt,
        items: localSaleItems,
      };

      // Descontar stock inmediatamente en pantalla y registrar movimientos locales
      const newMovements: InventoryMovement[] = [];
      setProducts((prev) =>
        prev.map((prod) => {
          const soldItem = input.items.find((it) => it.product.id === prod.id);
          if (!soldItem) return prod;
          const prevStock = Number(prod.current_stock);
          const nextStock = Math.max(0, Number((prevStock - soldItem.quantity).toFixed(3)));
          newMovements.push({
            id: `${localId}-mov-${prod.id}`,
            store_id: store.id,
            product_id: prod.id,
            type: 'sale',
            quantity: -soldItem.quantity,
            previous_stock: prevStock,
            new_stock: nextStock,
            reason: `Venta ${saleNumber} (Offline)`,
            created_at: createdAt,
          });
          return { ...prod, current_stock: nextStock };
        })
      );

      if (newMovements.length > 0) {
        setMovements((prev) => [...newMovements, ...prev]);
      }

      const offlineCreditDelta = getSaleCreditUsdAmount(
        input.paymentMethod,
        input.total,
        input.paymentDetails
      );
      if (offlineCreditDelta > 0 && input.customerId) {
        setCustomers((prev) =>
          prev.map((c) =>
            c.id === input.customerId
              ? { ...c, current_debt: roundMoney(c.current_debt + offlineCreditDelta) }
              : c
          )
        );
      }

      setSales((prev) => [localSale, ...prev]);
      const pending = await getPendingSyncOperations(store.id);
      setPendingSyncCount(pending.length);

      toast.info(
        `Venta ${saleNumber} guardada en Modo Offline. Se sincronizará al recuperar internet.`,
        { duration: 5000 }
      );
      return localSale;
    };

    if (!isDemoMode && typeof navigator !== 'undefined' && !navigator.onLine) {
      return await enqueueOfflineSale();
    }

    try {
      const sale = await completeSaleRecord(
        {
          ...input,
          storeId: store.id,
          existingSalesCount: sales.length,
        },
        isDemoMode
      );
      await refreshData();
      return sale;
    } catch (err) {
      if (!isDemoMode && isLikelyNetworkError(err)) {
        setIsOnline(false);
        return await enqueueOfflineSale();
      }
      throw err;
    }
  };

  const submitSubscriptionPayment = async (
    input: Omit<SubmitSubscriptionPaymentInput, 'store' | 'userId'>
  ) => {
    if (!store || !user) throw new Error('Sesión o comercio no configurado.');
    const result = await submitSubscriptionPaymentRecord(
      {
        ...input,
        store,
        userId: user.id,
      },
      isDemoMode
    );
    setStore(result.store);
    setSubscriptionPayments((prev) => [result.payment, ...prev]);
    return result;
  };

  const loadDemoCatalog = async () => {
    if (!store) throw new Error('Comercio no configurado.');
    await seedDemoCatalogForStore(store.id, categories, isDemoMode);
    await refreshData();
  };

  return (
    <AppContext.Provider
      value={{
        user,
        store,
        categories,
        products,
        movements,
        customers,
        customerPayments,
        sales,
        subscriptionPayments,
        authLoading,
        dataLoading,
        isDemoMode,
        isSuperAdmin,
        isOnline,
        pendingSyncCount,
        isSyncingQueue,
        syncingRates,
        rateSyncWarning,
        syncExchangeRates,
        syncPendingOperations,
        signIn,
        signUp,
        enterDemoMode,
        signOut,
        refreshData,
        createStore,
        updateStore,
        addCategory,
        removeCategory,
        addProduct,
        editProduct,
        removeProduct,
        adjustInventory,
        addCustomer,
        editCustomer,
        removeCustomer,
        recordCustomerPayment,
        completeSale,
        submitSubscriptionPayment,
        loadDemoCatalog,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp debe utilizarse dentro de AppProvider');
  return ctx;
}
