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
  updateCustomerRecord,
  updateProductRecord,
  updateStoreRecord,
} from '@/lib/dataService';
import {
  AppUser,
  Category,
  Customer,
  CustomerPayment,
  InventoryMovement,
  MovementType,
  Product,
  Sale,
  Store,
  SubscriptionPayment,
} from '@/types/database';

const DEMO_MODE_PREF_KEY = 'kioskopos_demo_mode_pref';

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
  syncingRates: boolean;
  rateSyncWarning: string | null;
  syncExchangeRates: (options?: { silent?: boolean }) => Promise<ExchangeRateSyncResult | null>;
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

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => {
    if (!isSupabaseConfigured) return true;
    return localStorage.getItem(DEMO_MODE_PREF_KEY) === 'true';
  });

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

  const isSuperAdmin = isSuperAdminEmail(user?.email);

  const loadStoreAndData = useCallback(async (ownerId: string, demo: boolean) => {
    setDataLoading(true);
    try {
      const foundStore = await fetchStoreByOwner(ownerId, demo);
      setStore(foundStore);
      if (foundStore) {
        const bundle = await fetchAllStoreData(foundStore.id, demo);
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
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error cargando datos del comercio');
    } finally {
      setDataLoading(false);
    }
  }, []);

  // Initialize authentication session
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
              await loadStoreAndData(localUser.id, true);
            }
          }
        } else {
          const { data } = await supabase.auth.getSession();
          const sessionUser = data.session?.user;
          if (active) {
            if (sessionUser) {
              const appUser: AppUser = {
                id: sessionUser.id,
                email: sessionUser.email || '',
                full_name: sessionUser.user_metadata?.full_name as string | undefined,
              };
              setUser(appUser);
              await loadStoreAndData(appUser.id, false);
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
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        if (session?.user) {
          const appUser: AppUser = {
            id: session.user.id,
            email: session.user.email || '',
            full_name: session.user.user_metadata?.full_name as string | undefined,
          };
          setUser(appUser);
          loadStoreAndData(appUser.id, false);
        } else {
          setUser(null);
          setStore(null);
          setCategories([]);
          setProducts([]);
          setMovements([]);
          setCustomers([]);
          setCustomerPayments([]);
          setSales([]);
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
  }, [isDemoMode, loadStoreAndData]);

  const refreshData = useCallback(async () => {
    if (!user) return;
    await loadStoreAndData(user.id, isDemoMode);
  }, [user, isDemoMode, loadStoreAndData]);

  const syncExchangeRates = useCallback(
    async (options?: { silent?: boolean }): Promise<ExchangeRateSyncResult | null> => {
      if (!store) return null;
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

  // Sincronización automática discreta si faltan tasas o pasaron más de 15 minutos
  useEffect(() => {
    if (!store) {
      autoSyncedStoreRef.current = null;
      return;
    }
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
    setUser(loggedUser);
    await loadStoreAndData(loggedUser.id, isDemoMode);
  };

  const signUp = async (email: string, password: string, fullName: string) => {
    const res = await signUpUser(email, password, fullName, isDemoMode);
    if (!res.needsEmailConfirmation) {
      setUser(res.user);
      await loadStoreAndData(res.user.id, isDemoMode);
    }
    return { needsEmailConfirmation: res.needsEmailConfirmation };
  };

  const enterDemoMode = async () => {
    localStorage.setItem(DEMO_MODE_PREF_KEY, 'true');
    setIsDemoMode(true);
    const demoUser = await enterInstantDemoAccount();
    setUser(demoUser);
    await loadStoreAndData(demoUser.id, true);
  };

  const signOut = async () => {
    await signOutUser(isDemoMode);
    if (isSupabaseConfigured) {
      localStorage.removeItem(DEMO_MODE_PREF_KEY);
      setIsDemoMode(false);
    }
    setUser(null);
    setStore(null);
    setRateSyncWarning(null);
    autoSyncedStoreRef.current = null;
    setCategories([]);
    setProducts([]);
    setMovements([]);
    setCustomers([]);
    setCustomerPayments([]);
    setSales([]);
    setSubscriptionPayments([]);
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
    await loadStoreAndData(user.id, isDemoMode);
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
  };

  const completeSale = async (input: Omit<CompleteSaleInput, 'storeId' | 'existingSalesCount'>) => {
    if (!store) throw new Error('Comercio no configurado.');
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
        syncingRates,
        rateSyncWarning,
        syncExchangeRates,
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
