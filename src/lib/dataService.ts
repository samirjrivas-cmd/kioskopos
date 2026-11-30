import { supabase } from '@/lib/supabase';
import {
  AdminPaymentRecord,
  AdminSellerReportItem,
  AdminStoreSummary,
  AppUser,
  Category,
  Customer,
  CustomerPayment,
  InventoryMovement,
  MovementType,
  PaymentMethod,
  PaymentSplitLeg,
  Product,
  RateType,
  ReferralValidationResult,
  Sale,
  SaleItem,
  Seller,
  SellerCommission,
  SellerReferredStore,
  Store,
  SubscriptionPayment,
  SubscriptionPaymentMethod,
  SubscriptionPaymentStatus,
  SubscriptionPaymentType,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@/types/database';
import {
  DEFAULT_CATEGORIES,
  DEMO_CUSTOMERS_SEED,
  DEMO_PRODUCTS_SEED,
} from '@/data/demoCatalog';
import { generateSaleNumber, getSaleCreditUsdAmount, roundMoney } from '@/utils/format';

// ============================================================================
// LOCAL DEMO STORAGE ENGINE (used when Supabase env vars are not set or in Demo Mode)
// ============================================================================

const LOCAL_DB_KEY = 'kioskopos_local_db_v1';
const LOCAL_SESSION_KEY = 'kioskopos_local_session_v1';

interface LocalDb {
  users: Array<{ id: string; email: string; password: string; full_name?: string }>;
  stores: Store[];
  categories: Category[];
  products: Product[];
  inventory_movements: InventoryMovement[];
  customers: Customer[];
  customer_payments: CustomerPayment[];
  sales: Sale[];
  subscription_payments: SubscriptionPayment[];
  sellers: Seller[];
  seller_commissions: SellerCommission[];
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readLocalDb(): LocalDb {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDb>;
      return {
        users: parsed.users || [],
        stores: parsed.stores || [],
        categories: parsed.categories || [],
        products: parsed.products || [],
        inventory_movements: parsed.inventory_movements || [],
        customers: parsed.customers || [],
        customer_payments: parsed.customer_payments || [],
        sales: parsed.sales || [],
        subscription_payments: parsed.subscription_payments || [],
        sellers: parsed.sellers || [],
        seller_commissions: parsed.seller_commissions || [],
      };
    }
  } catch {
    // ignore corrupted storage
  }
  return {
    users: [],
    stores: [],
    categories: [],
    products: [],
    inventory_movements: [],
    customers: [],
    customer_payments: [],
    sales: [],
    subscription_payments: [],
    sellers: [],
    seller_commissions: [],
  };
}

function writeLocalDb(db: LocalDb): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
}

export function getLocalSession(): AppUser | null {
  try {
    const raw = localStorage.getItem(LOCAL_SESSION_KEY);
    return raw ? (JSON.parse(raw) as AppUser) : null;
  } catch {
    return null;
  }
}

export function setLocalSession(user: AppUser | null): void {
  if (user) {
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(LOCAL_SESSION_KEY);
  }
}

// ============================================================================
// AUTH OPERATIONS
// ============================================================================

export async function signUpUser(
  email: string,
  password: string,
  fullName: string,
  demoMode: boolean
): Promise<{ user: AppUser; needsEmailConfirmation?: boolean }> {
  const cleanEmail = email.trim().toLowerCase();

  if (demoMode || !supabase) {
    const db = readLocalDb();
    if (db.users.some((u) => u.email === cleanEmail)) {
      throw new Error('Ya existe una cuenta registrada con este correo electrónico.');
    }
    const newUser = {
      id: createId(),
      email: cleanEmail,
      password,
      full_name: fullName.trim() || cleanEmail.split('@')[0],
    };
    db.users.push(newUser);
    writeLocalDb(db);
    const appUser: AppUser = { id: newUser.id, email: newUser.email, full_name: newUser.full_name };
    setLocalSession(appUser);
    return { user: appUser };
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { full_name: fullName.trim() },
    },
  });

  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('No se pudo crear el usuario.');

  return {
    user: {
      id: data.user.id,
      email: data.user.email || cleanEmail,
      full_name: (data.user.user_metadata?.full_name as string) || fullName,
    },
    needsEmailConfirmation: !data.session,
  };
}

export async function signInUser(
  email: string,
  password: string,
  demoMode: boolean
): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const found = db.users.find((u) => u.email === cleanEmail && u.password === password);
    if (!found) {
      throw new Error('Credenciales incorrectas. Verifica tu correo y contraseña.');
    }
    const appUser: AppUser = { id: found.id, email: found.email, full_name: found.full_name };
    setLocalSession(appUser);
    return appUser;
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) {
    if (error.message.toLowerCase().includes('invalid login')) {
      throw new Error('Correo o contraseña incorrectos.');
    }
    throw new Error(error.message);
  }
  if (!data.user) throw new Error('No se pudo iniciar sesión.');

  return {
    id: data.user.id,
    email: data.user.email || cleanEmail,
    full_name: data.user.user_metadata?.full_name as string | undefined,
  };
}

export async function signOutUser(demoMode: boolean): Promise<void> {
  setLocalSession(null);
  if (!demoMode && supabase) {
    await supabase.auth.signOut();
  }
}

export async function enterInstantDemoAccount(): Promise<AppUser> {
  const db = readLocalDb();
  const demoEmail = 'demo@kioskopos.app';
  let user = db.users.find((u) => u.email === demoEmail);
  if (!user) {
    user = {
      id: createId(),
      email: demoEmail,
      password: 'demo1234',
      full_name: 'Administrador Demo',
    };
    db.users.push(user);
    writeLocalDb(db);
  }
  const appUser: AppUser = { id: user.id, email: user.email, full_name: user.full_name };
  setLocalSession(appUser);
  return appUser;
}

// ============================================================================
// STORE OPERATIONS
// ============================================================================

export async function fetchStoreByOwner(ownerId: string, demoMode: boolean): Promise<Store | null> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const found = db.stores.find((s) => s.owner_id === ownerId);
    return found ? normalizeStore(found as unknown as Record<string, unknown>) : null;
  }

  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return normalizeStore(data);
}

export async function createStoreRecord(
  ownerId: string,
  payload: Omit<Store, 'id' | 'owner_id' | 'created_at'>,
  demoMode: boolean
): Promise<Store> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const store: Store = {
      ...payload,
      id: createId(),
      owner_id: ownerId,
      created_at: new Date().toISOString(),
    };
    db.stores.push(store);
    // Create default categories
    for (const cat of DEFAULT_CATEGORIES) {
      db.categories.push({
        id: createId(),
        store_id: store.id,
        name: cat.name,
        color: cat.color,
        created_at: new Date().toISOString(),
      });
    }
    writeLocalDb(db);
    return store;
  }

  const { data, error } = await supabase
    .from('stores')
    .insert({ ...payload, owner_id: ownerId })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  const store = normalizeStore(data);

  // Seed default categories
  const catRows = DEFAULT_CATEGORIES.map((c) => ({
    store_id: store.id,
    name: c.name,
    color: c.color,
  }));
  await supabase.from('categories').insert(catRows);

  return store;
}

export async function updateStoreRecord(
  storeId: string,
  payload: Partial<Omit<Store, 'id' | 'owner_id' | 'created_at'>>,
  demoMode: boolean
): Promise<Store> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.stores.findIndex((s) => s.id === storeId);
    if (idx === -1) throw new Error('Comercio no encontrado.');
    db.stores[idx] = { ...db.stores[idx], ...payload };
    writeLocalDb(db);
    return db.stores[idx];
  }

  const { data, error } = await supabase
    .from('stores')
    .update(payload)
    .eq('id', storeId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return normalizeStore(data);
}

// ============================================================================
// STORE DATA LOAD (ALL TENANT ENTITIES)
// ============================================================================

export interface TenantDataBundle {
  categories: Category[];
  products: Product[];
  movements: InventoryMovement[];
  customers: Customer[];
  customerPayments: CustomerPayment[];
  sales: Sale[];
  subscriptionPayments: SubscriptionPayment[];
}

export async function fetchAllStoreData(storeId: string, demoMode: boolean): Promise<TenantDataBundle> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    return {
      categories: db.categories
        .filter((c) => c.store_id === storeId)
        .sort((a, b) => a.name.localeCompare(b.name)),
      products: db.products
        .filter((p) => p.store_id === storeId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      movements: db.inventory_movements
        .filter((m) => m.store_id === storeId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      customers: db.customers
        .filter((c) => c.store_id === storeId)
        .sort((a, b) => a.name.localeCompare(b.name)),
      customerPayments: db.customer_payments
        .filter((cp) => cp.store_id === storeId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      sales: db.sales
        .filter((s) => s.store_id === storeId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
      subscriptionPayments: db.subscription_payments
        .filter((sp) => sp.store_id === storeId)
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    };
  }

  const [catRes, prodRes, movRes, custRes, payRes, salesRes, subPayRes] = await Promise.all([
    supabase.from('categories').select('*').eq('store_id', storeId).order('name'),
    supabase.from('products').select('*').eq('store_id', storeId).order('created_at', { ascending: false }),
    supabase
      .from('inventory_movements')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase.from('customers').select('*').eq('store_id', storeId).order('name'),
    supabase
      .from('customer_payments')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('sales')
      .select('*, sale_items(*)')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('subscription_payments')
      .select('*')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (catRes.error) throw new Error(catRes.error.message);
  if (prodRes.error) throw new Error(prodRes.error.message);
  if (movRes.error) throw new Error(movRes.error.message);
  if (custRes.error) throw new Error(custRes.error.message);
  if (salesRes.error) throw new Error(salesRes.error.message);

  // customer_payments & subscription_payments are handled gracefully if migration hasn't run yet
  const customerPayments = payRes.error ? [] : (payRes.data || []).map(normalizeCustomerPayment);
  const subscriptionPayments = subPayRes.error
    ? []
    : (subPayRes.data || []).map(normalizeSubscriptionPayment);

  return {
    categories: (catRes.data || []) as Category[],
    products: (prodRes.data || []).map(normalizeProduct),
    movements: (movRes.data || []).map(normalizeMovement),
    customers: (custRes.data || []).map(normalizeCustomer),
    customerPayments,
    sales: (salesRes.data || []).map(normalizeSale),
    subscriptionPayments,
  };
}

// ============================================================================
// CATEGORIES CRUD
// ============================================================================

export async function createCategoryRecord(
  storeId: string,
  name: string,
  color: string,
  demoMode: boolean
): Promise<Category> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('El nombre de la categoría es obligatorio.');

  if (demoMode || !supabase) {
    const db = readLocalDb();
    if (db.categories.some((c) => c.store_id === storeId && c.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new Error('Ya existe una categoría con ese nombre.');
    }
    const cat: Category = {
      id: createId(),
      store_id: storeId,
      name: trimmed,
      color,
      created_at: new Date().toISOString(),
    };
    db.categories.push(cat);
    writeLocalDb(db);
    return cat;
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({ store_id: storeId, name: trimmed, color })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Category;
}

export async function deleteCategoryRecord(categoryId: string, demoMode: boolean): Promise<void> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    db.categories = db.categories.filter((c) => c.id !== categoryId);
    db.products = db.products.map((p) => (p.category_id === categoryId ? { ...p, category_id: null } : p));
    writeLocalDb(db);
    return;
  }

  const { error } = await supabase.from('categories').delete().eq('id', categoryId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// PRODUCTS CRUD & KARDEX INVENTORY ADJUSTMENT
// ============================================================================

export type ProductInput = Omit<Product, 'id' | 'store_id' | 'created_at'>;

export async function createProductRecord(
  storeId: string,
  input: ProductInput,
  demoMode: boolean
): Promise<{ product: Product; movement?: InventoryMovement }> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const now = new Date().toISOString();
    const product: Product = {
      ...input,
      id: createId(),
      store_id: storeId,
      created_at: now,
    };
    db.products.unshift(product);

    let movement: InventoryMovement | undefined;
    if (product.current_stock > 0) {
      movement = {
        id: createId(),
        store_id: storeId,
        product_id: product.id,
        type: 'purchase',
        quantity: product.current_stock,
        previous_stock: 0,
        new_stock: product.current_stock,
        reason: 'Stock inicial al crear producto',
        created_at: now,
      };
      db.inventory_movements.unshift(movement);
    }
    writeLocalDb(db);
    return { product, movement };
  }

  const { data, error } = await supabase
    .from('products')
    .insert({ ...input, store_id: storeId })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  const product = normalizeProduct(data);

  let movement: InventoryMovement | undefined;
  if (product.current_stock > 0) {
    const { data: movData } = await supabase
      .from('inventory_movements')
      .insert({
        store_id: storeId,
        product_id: product.id,
        type: 'purchase',
        quantity: product.current_stock,
        previous_stock: 0,
        new_stock: product.current_stock,
        reason: 'Stock inicial al crear producto',
      })
      .select('*')
      .single();
    if (movData) movement = normalizeMovement(movData);
  }

  return { product, movement };
}

export async function updateProductRecord(
  productId: string,
  input: Partial<ProductInput>,
  demoMode: boolean
): Promise<Product> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.products.findIndex((p) => p.id === productId);
    if (idx === -1) throw new Error('Producto no encontrado.');
    db.products[idx] = { ...db.products[idx], ...input };
    writeLocalDb(db);
    return db.products[idx];
  }

  const { data, error } = await supabase
    .from('products')
    .update(input)
    .eq('id', productId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return normalizeProduct(data);
}

export async function deleteProductRecord(productId: string, demoMode: boolean): Promise<void> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    db.products = db.products.filter((p) => p.id !== productId);
    writeLocalDb(db);
    return;
  }

  const { error } = await supabase.from('products').delete().eq('id', productId);
  if (error) throw new Error(error.message);
}

export async function adjustInventoryRecord(
  storeId: string,
  product: Product,
  type: Exclude<MovementType, 'sale'>,
  quantityInput: number,
  reason: string,
  demoMode: boolean
): Promise<{ product: Product; movement: InventoryMovement }> {
  const prevStock = Number(product.current_stock);
  let newStock = prevStock;
  let signedQty = quantityInput;

  if (type === 'purchase') {
    newStock = Math.max(0, Number((prevStock + Math.abs(quantityInput)).toFixed(3)));
    signedQty = Math.abs(quantityInput);
  } else if (type === 'loss') {
    newStock = Math.max(0, Number((prevStock - Math.abs(quantityInput)).toFixed(3)));
    signedQty = -Math.abs(quantityInput);
  } else {
    // adjustment sets exact new stock level
    newStock = Math.max(0, Number(quantityInput.toFixed(3)));
    signedQty = Number((newStock - prevStock).toFixed(3));
  }

  const finalReason =
    reason.trim() ||
    (type === 'purchase'
      ? 'Reposición / Entrada de mercancía'
      : type === 'loss'
      ? 'Salida por merma / daño'
      : 'Ajuste manual de inventario');

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.products.findIndex((p) => p.id === product.id);
    if (idx === -1) throw new Error('Producto no encontrado.');
    db.products[idx] = { ...db.products[idx], current_stock: newStock };

    const movement: InventoryMovement = {
      id: createId(),
      store_id: storeId,
      product_id: product.id,
      type,
      quantity: signedQty,
      previous_stock: prevStock,
      new_stock: newStock,
      reason: finalReason,
      created_at: new Date().toISOString(),
    };
    db.inventory_movements.unshift(movement);
    writeLocalDb(db);
    return { product: db.products[idx], movement };
  }

  const { data: updatedProd, error: prodErr } = await supabase
    .from('products')
    .update({ current_stock: newStock })
    .eq('id', product.id)
    .select('*')
    .single();

  if (prodErr) throw new Error(prodErr.message);

  const { data: movData, error: movErr } = await supabase
    .from('inventory_movements')
    .insert({
      store_id: storeId,
      product_id: product.id,
      type,
      quantity: signedQty,
      previous_stock: prevStock,
      new_stock: newStock,
      reason: finalReason,
    })
    .select('*')
    .single();

  if (movErr) throw new Error(movErr.message);

  return {
    product: normalizeProduct(updatedProd),
    movement: normalizeMovement(movData),
  };
}

// ============================================================================
// CUSTOMERS & FIADOS (ACCOUNTS RECEIVABLE)
// ============================================================================

export type CustomerInput = Omit<Customer, 'id' | 'store_id' | 'created_at'>;

export async function createCustomerRecord(
  storeId: string,
  input: CustomerInput,
  demoMode: boolean
): Promise<Customer> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const customer: Customer = {
      ...input,
      id: createId(),
      store_id: storeId,
      created_at: new Date().toISOString(),
    };
    db.customers.push(customer);
    writeLocalDb(db);
    return customer;
  }

  const { data, error } = await supabase
    .from('customers')
    .insert({ ...input, store_id: storeId })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return normalizeCustomer(data);
}

export async function updateCustomerRecord(
  customerId: string,
  input: Partial<CustomerInput>,
  demoMode: boolean
): Promise<Customer> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.customers.findIndex((c) => c.id === customerId);
    if (idx === -1) throw new Error('Cliente no encontrado.');
    db.customers[idx] = { ...db.customers[idx], ...input };
    writeLocalDb(db);
    return db.customers[idx];
  }

  const { data, error } = await supabase
    .from('customers')
    .update(input)
    .eq('id', customerId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return normalizeCustomer(data);
}

export async function deleteCustomerRecord(customerId: string, demoMode: boolean): Promise<void> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    db.customers = db.customers.filter((c) => c.id !== customerId);
    writeLocalDb(db);
    return;
  }

  const { error } = await supabase.from('customers').delete().eq('id', customerId);
  if (error) throw new Error(error.message);
}

export async function recordCustomerPaymentRecord(
  storeId: string,
  customer: Customer,
  amount: number,
  paymentMethod: 'cash' | 'transfer' | 'card',
  notes: string,
  demoMode: boolean,
  options?: { createdAtOverride?: string }
): Promise<{ customer: Customer; payment: CustomerPayment }> {
  const safeAmount = roundMoney(Math.min(amount, Math.max(amount, customer.current_debt)));
  if (safeAmount <= 0) throw new Error('El monto del abono debe ser mayor a 0.');

  const prevDebt = roundMoney(customer.current_debt);
  const newDebt = roundMoney(Math.max(0, prevDebt - safeAmount));
  const createdAt = options?.createdAtOverride || new Date().toISOString();

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.customers.findIndex((c) => c.id === customer.id);
    if (idx === -1) throw new Error('Cliente no encontrado.');
    db.customers[idx] = { ...db.customers[idx], current_debt: newDebt };

    const payment: CustomerPayment = {
      id: createId(),
      store_id: storeId,
      customer_id: customer.id,
      amount: safeAmount,
      payment_method: paymentMethod,
      notes: notes.trim() || 'Abono a cuenta pendiente',
      previous_debt: prevDebt,
      new_debt: newDebt,
      created_at: createdAt,
    };
    db.customer_payments.unshift(payment);
    writeLocalDb(db);
    return { customer: db.customers[idx], payment };
  }

  // Idempotencia para pagos sincronizados desde cola offline
  if (options?.createdAtOverride) {
    const { data: existingPay } = await supabase
      .from('customer_payments')
      .select('*')
      .eq('store_id', storeId)
      .eq('customer_id', customer.id)
      .eq('created_at', options.createdAtOverride)
      .maybeSingle();

    if (existingPay) {
      const { data: freshCust } = await supabase
        .from('customers')
        .select('*')
        .eq('id', customer.id)
        .single();
      return {
        customer: freshCust ? normalizeCustomer(freshCust) : customer,
        payment: normalizeCustomerPayment(existingPay),
      };
    }
  }

  // Leer deuda real actual en servidor para evitar desfaces al sincronizar offline
  const { data: latestCust } = await supabase
    .from('customers')
    .select('current_debt')
    .eq('id', customer.id)
    .single();
  const serverPrevDebt =
    latestCust !== null && latestCust !== undefined
      ? roundMoney(Number(latestCust.current_debt || 0))
      : prevDebt;
  const serverNewDebt = roundMoney(Math.max(0, serverPrevDebt - safeAmount));

  const { data: custData, error: custErr } = await supabase
    .from('customers')
    .update({ current_debt: serverNewDebt })
    .eq('id', customer.id)
    .select('*')
    .single();

  if (custErr) throw new Error(custErr.message);

  const { data: payData, error: payErr } = await supabase
    .from('customer_payments')
    .insert({
      store_id: storeId,
      customer_id: customer.id,
      amount: safeAmount,
      payment_method: paymentMethod,
      notes: notes.trim() || 'Abono a cuenta pendiente',
      previous_debt: serverPrevDebt,
      new_debt: serverNewDebt,
      created_at: createdAt,
    })
    .select('*')
    .single();

  if (payErr) throw new Error(payErr.message);

  return {
    customer: normalizeCustomer(custData),
    payment: normalizeCustomerPayment(payData),
  };
}

// ============================================================================
// COMPLETE SALE (POS CHECKOUT)
// ============================================================================

export interface CompleteSaleInput {
  storeId: string;
  customerId: string | null;
  items: Array<{
    product: Product;
    quantity: number;
    unitPrice: number;
  }>;
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentDetails?: PaymentSplitLeg[] | null;
  amountReceived?: number | null;
  changeAmount?: number | null;
  appliedRateType?: RateType | null;
  appliedExchangeRate?: number | null;
  localCurrencySymbol?: string | null;
  localTotal?: number | null;
  existingSalesCount: number;
  saleNumberOverride?: string;
  createdAtOverride?: string;
}

export async function completeSaleRecord(
  input: CompleteSaleInput,
  demoMode: boolean
): Promise<Sale> {
  const saleNumber = input.saleNumberOverride || generateSaleNumber(input.existingSalesCount);
  const now = input.createdAtOverride || new Date().toISOString();

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const saleId = createId();

    const saleItems: SaleItem[] = input.items.map((item) => ({
      id: createId(),
      sale_id: saleId,
      product_id: item.product.id,
      product_name: item.product.name,
      quantity: item.quantity,
      unit_price: roundMoney(item.unitPrice),
      unit_cost: roundMoney(item.product.cost_price),
      subtotal: roundMoney(item.unitPrice * item.quantity),
    }));

    const sale: Sale = {
      id: saleId,
      store_id: input.storeId,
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
      local_total: input.localTotal !== undefined && input.localTotal !== null ? roundMoney(input.localTotal) : null,
      status: 'completed',
      created_at: now,
      items: saleItems,
    };

    db.sales.unshift(sale);

    // Deduct stock + log Kardex movement for each item
    for (const item of input.items) {
      const pIdx = db.products.findIndex((p) => p.id === item.product.id);
      if (pIdx !== -1) {
        const prevStock = Number(db.products[pIdx].current_stock);
        const newStock = Math.max(0, Number((prevStock - item.quantity).toFixed(3)));
        db.products[pIdx] = { ...db.products[pIdx], current_stock: newStock };

        db.inventory_movements.unshift({
          id: createId(),
          store_id: input.storeId,
          product_id: item.product.id,
          type: 'sale',
          quantity: -item.quantity,
          previous_stock: prevStock,
          new_stock: newStock,
          reason: `Venta ${saleNumber}`,
          created_at: now,
        });
      }
    }

    // Increase customer debt if credit sale (full or mixed credit leg)
    const demoCreditDelta = getSaleCreditUsdAmount(
      input.paymentMethod,
      input.total,
      input.paymentDetails
    );
    if (demoCreditDelta > 0 && input.customerId) {
      const cIdx = db.customers.findIndex((c) => c.id === input.customerId);
      if (cIdx !== -1) {
        db.customers[cIdx] = {
          ...db.customers[cIdx],
          current_debt: roundMoney(db.customers[cIdx].current_debt + demoCreditDelta),
        };
      }
    }

    writeLocalDb(db);
    return sale;
  }

  // Supabase persistence — idempotency guard for offline-queued sales
  if (input.saleNumberOverride) {
    const { data: existingSale } = await supabase
      .from('sales')
      .select('*, sale_items(*)')
      .eq('store_id', input.storeId)
      .eq('sale_number', saleNumber)
      .maybeSingle();

    if (existingSale) {
      return normalizeSale(existingSale);
    }
  }

  const { data: saleRow, error: saleErr } = await supabase
    .from('sales')
    .insert({
      store_id: input.storeId,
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
      local_total: input.localTotal !== undefined && input.localTotal !== null ? roundMoney(input.localTotal) : null,
      status: 'completed',
      created_at: now,
    })
    .select('*')
    .single();

  if (saleErr) throw new Error(saleErr.message);

  const saleItemRows = input.items.map((item) => ({
    sale_id: saleRow.id,
    product_id: item.product.id,
    product_name: item.product.name,
    quantity: item.quantity,
    unit_price: roundMoney(item.unitPrice),
    unit_cost: roundMoney(item.product.cost_price),
    subtotal: roundMoney(item.unitPrice * item.quantity),
  }));

  const { data: insertedItems, error: itemsErr } = await supabase
    .from('sale_items')
    .insert(saleItemRows)
    .select('*');

  if (itemsErr) throw new Error(itemsErr.message);

  // Update product stock + insert inventory movements (read latest stock when syncing offline)
  for (const item of input.items) {
    let prevStock = Number(item.product.current_stock);
    if (input.saleNumberOverride) {
      const { data: liveProd } = await supabase
        .from('products')
        .select('current_stock')
        .eq('id', item.product.id)
        .maybeSingle();
      if (liveProd && liveProd.current_stock !== null && liveProd.current_stock !== undefined) {
        prevStock = Number(liveProd.current_stock);
      }
    }
    const newStock = Math.max(0, Number((prevStock - item.quantity).toFixed(3)));
    await supabase
      .from('products')
      .update({ current_stock: newStock })
      .eq('id', item.product.id);

    await supabase.from('inventory_movements').insert({
      store_id: input.storeId,
      product_id: item.product.id,
      type: 'sale',
      quantity: -item.quantity,
      previous_stock: prevStock,
      new_stock: newStock,
      reason: `Venta ${saleNumber}`,
      created_at: now,
    });
  }

  // Update customer debt if credit (full or mixed credit leg)
  const creditDelta = getSaleCreditUsdAmount(
    input.paymentMethod,
    input.total,
    input.paymentDetails
  );
  if (creditDelta > 0 && input.customerId) {
    const { data: custRow } = await supabase
      .from('customers')
      .select('current_debt')
      .eq('id', input.customerId)
      .single();
    if (custRow) {
      const nextDebt = roundMoney(Number(custRow.current_debt || 0) + creditDelta);
      await supabase
        .from('customers')
        .update({ current_debt: nextDebt })
        .eq('id', input.customerId);
    }
  }

  return normalizeSale({ ...saleRow, sale_items: insertedItems || [] });
}

// ============================================================================
// SEED DEMO CATALOG (BODEGA / LICORERÍA)
// ============================================================================

export async function seedDemoCatalogForStore(
  storeId: string,
  existingCategories: Category[],
  demoMode: boolean
): Promise<void> {
  // Ensure default categories exist
  const categoryMap = new Map<string, string>();
  for (const cat of existingCategories) {
    categoryMap.set(cat.name.toLowerCase(), cat.id);
  }

  for (const def of DEFAULT_CATEGORIES) {
    if (!categoryMap.has(def.name.toLowerCase())) {
      const created = await createCategoryRecord(storeId, def.name, def.color, demoMode);
      categoryMap.set(created.name.toLowerCase(), created.id);
    }
  }

  // Insert demo products
  const createdProducts: Product[] = [];
  for (const seed of DEMO_PRODUCTS_SEED) {
    const catId = categoryMap.get(seed.categoryName.toLowerCase()) || null;
    const { product } = await createProductRecord(
      storeId,
      {
        category_id: catId,
        name: seed.name,
        barcode: seed.barcode,
        unit_type: seed.unit_type,
        image_url: seed.image_url,
        cost_price: seed.cost_price,
        profit_margin: seed.profit_margin,
        sale_price: seed.sale_price,
        wholesale_price: seed.wholesale_price,
        wholesale_min_qty: seed.wholesale_min_qty,
        current_stock: seed.current_stock,
        min_stock: seed.min_stock,
        is_active: true,
      },
      demoMode
    );
    createdProducts.push(product);
  }

  // Insert demo customers
  const createdCustomers: Customer[] = [];
  for (const cust of DEMO_CUSTOMERS_SEED) {
    const created = await createCustomerRecord(storeId, cust, demoMode);
    createdCustomers.push(created);
  }

  // Generate 7 days of realistic sales so Dashboard charts look immediately populated
  if (createdProducts.length >= 6) {
    const methods: PaymentMethod[] = ['cash', 'transfer', 'card', 'cash', 'transfer'];
    const sampleDays = [6, 5, 4, 3, 2, 1, 0, 0, 0];
    let counter = 1;

    for (const daysAgo of sampleDays) {
      const saleDate = new Date();
      saleDate.setDate(saleDate.getDate() - daysAgo);
      saleDate.setHours(10 + (counter % 9), (counter * 17) % 58, 0, 0);

      const picks = [
        createdProducts[counter % createdProducts.length],
        createdProducts[(counter + 3) % createdProducts.length],
        createdProducts[(counter + 7) % createdProducts.length],
      ];

      const items = picks.map((p, idx) => {
        const qty = p.unit_type === 'kg' ? 1.5 : idx === 0 ? 4 : 2;
        return {
          product_id: p.id,
          product_name: p.name,
          quantity: qty,
          unit_price: p.sale_price,
          unit_cost: p.cost_price,
          subtotal: roundMoney(p.sale_price * qty),
        };
      });

      const subtotal = roundMoney(items.reduce((acc, it) => acc + it.subtotal, 0));
      const discount = counter % 4 === 0 ? 1.0 : 0;
      const total = roundMoney(Math.max(0, subtotal - discount));
      const paymentMethod = methods[counter % methods.length];
      const saleNumber = `V-DEMO-${String(counter).padStart(4, '0')}`;

      if (demoMode || !supabase) {
        const db = readLocalDb();
        const saleId = createId();
        db.sales.push({
          id: saleId,
          store_id: storeId,
          customer_id: counter % 3 === 0 ? createdCustomers[0]?.id || null : null,
          sale_number: saleNumber,
          subtotal,
          discount,
          total,
          payment_method: paymentMethod,
          amount_received: paymentMethod === 'cash' ? Math.ceil(total) : null,
          change_amount: paymentMethod === 'cash' ? roundMoney(Math.ceil(total) - total) : null,
          status: 'completed',
          created_at: saleDate.toISOString(),
          items: items.map((it) => ({ ...it, id: createId(), sale_id: saleId })),
        });
        writeLocalDb(db);
      } else {
        const { data: saleRow } = await supabase
          .from('sales')
          .insert({
            store_id: storeId,
            customer_id: counter % 3 === 0 ? createdCustomers[0]?.id || null : null,
            sale_number: saleNumber,
            subtotal,
            discount,
            total,
            payment_method: paymentMethod,
            amount_received: paymentMethod === 'cash' ? Math.ceil(total) : null,
            change_amount: paymentMethod === 'cash' ? roundMoney(Math.ceil(total) - total) : null,
            status: 'completed',
            created_at: saleDate.toISOString(),
          })
          .select('*')
          .single();

        if (saleRow) {
          await supabase.from('sale_items').insert(
            items.map((it) => ({ ...it, sale_id: saleRow.id }))
          );
        }
      }
      counter++;
    }
  }
}

// ============================================================================
// SUBSCRIPTIONS & SAAS ADMIN OPERATIONS
// ============================================================================

export interface SubmitSubscriptionPaymentInput {
  store: Store;
  userId: string;
  paymentType: SubscriptionPaymentType;
  paymentMethod: SubscriptionPaymentMethod;
  amountVes: number;
  amountUsd: number;
  referenceNumber: string;
  receiptUrl: string;
}

export async function submitSubscriptionPaymentRecord(
  input: SubmitSubscriptionPaymentInput,
  demoMode: boolean
): Promise<{ payment: SubscriptionPayment; store: Store; autoActivatedTrial: boolean }> {
  const now = new Date();
  const nowIso = now.toISOString();
  const shouldAutoActivateTrial =
    input.paymentType === 'trial_1bs' && input.store.subscription_status === 'trial_pending';
  const trialExpiresIso = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString();

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const payment: SubscriptionPayment = {
      id: createId(),
      store_id: input.store.id,
      user_id: input.userId,
      payment_type: input.paymentType,
      payment_method: input.paymentMethod,
      amount_ves: roundMoney(input.amountVes),
      amount_usd: roundMoney(input.amountUsd),
      reference_number: input.referenceNumber.trim(),
      receipt_url: input.receiptUrl,
      status: 'pending',
      admin_notes: null,
      created_at: nowIso,
      reviewed_at: null,
    };
    db.subscription_payments.unshift(payment);

    let updatedStore = input.store;
    if (shouldAutoActivateTrial) {
      const idx = db.stores.findIndex((s) => s.id === input.store.id);
      if (idx !== -1) {
        db.stores[idx] = {
          ...db.stores[idx],
          subscription_status: 'trial_active',
          subscription_plan: 'trial',
          trial_starts_at: nowIso,
          subscription_expires_at: trialExpiresIso,
        };
        updatedStore = normalizeStore(db.stores[idx] as unknown as Record<string, unknown>);
      }
    }

    writeLocalDb(db);
    return { payment, store: updatedStore, autoActivatedTrial: shouldAutoActivateTrial };
  }

  const { data: payRow, error: payErr } = await supabase
    .from('subscription_payments')
    .insert({
      store_id: input.store.id,
      user_id: input.userId,
      payment_type: input.paymentType,
      payment_method: input.paymentMethod,
      amount_ves: roundMoney(input.amountVes),
      amount_usd: roundMoney(input.amountUsd),
      reference_number: input.referenceNumber.trim(),
      receipt_url: input.receiptUrl,
      status: 'pending',
    })
    .select('*')
    .single();

  if (payErr) throw new Error(payErr.message);

  let updatedStore = input.store;
  if (shouldAutoActivateTrial) {
    const { data: storeRow, error: storeErr } = await supabase
      .from('stores')
      .update({
        subscription_status: 'trial_active',
        subscription_plan: 'trial',
        trial_starts_at: nowIso,
        subscription_expires_at: trialExpiresIso,
      })
      .eq('id', input.store.id)
      .select('*')
      .single();

    if (!storeErr && storeRow) {
      updatedStore = normalizeStore(storeRow);
    }
  }

  return {
    payment: normalizeSubscriptionPayment(payRow),
    store: updatedStore,
    autoActivatedTrial: shouldAutoActivateTrial,
  };
}

export async function fetchAdminSubscriptionsData(demoMode: boolean): Promise<{
  stores: AdminStoreSummary[];
  payments: AdminPaymentRecord[];
}> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const userMap = new Map(db.users.map((u) => [u.id, u.email]));
    const storeMap = new Map(
      db.stores.map((s) => [s.id, normalizeStore(s as unknown as Record<string, unknown>)])
    );

    const stores: AdminStoreSummary[] = Array.from(storeMap.values())
      .map((s) => ({
        id: s.id,
        owner_id: s.owner_id,
        owner_email: userMap.get(s.owner_id) || 'demo@kioskopos.app',
        name: s.name,
        phone: s.phone,
        tax_id: s.tax_id,
        subscription_status: s.subscription_status,
        subscription_plan: s.subscription_plan,
        trial_starts_at: s.trial_starts_at,
        subscription_expires_at: s.subscription_expires_at,
        monthly_price_usd: s.monthly_price_usd,
        created_at: s.created_at,
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const payments: AdminPaymentRecord[] = db.subscription_payments
      .map((p) => {
        const st = storeMap.get(p.store_id);
        return {
          ...p,
          store_name: st?.name || 'Comercio eliminado',
          owner_email: userMap.get(p.user_id) || 'demo@kioskopos.app',
          store_subscription_status: st?.subscription_status || 'trial_pending',
          store_subscription_expires_at: st?.subscription_expires_at || null,
        };
      })
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

    return { stores, payments };
  }

  const { data, error } = await supabase.rpc('admin_get_all_subscriptions');
  if (error) throw new Error(error.message);

  const payload = (data || {}) as {
    stores?: Array<Record<string, unknown>>;
    payments?: Array<Record<string, unknown>>;
  };

  const stores: AdminStoreSummary[] = (payload.stores || []).map((raw) => ({
    id: String(raw.id),
    owner_id: String(raw.owner_id),
    owner_email: String(raw.owner_email || ''),
    name: String(raw.name || ''),
    phone: String(raw.phone || ''),
    tax_id: String(raw.tax_id || ''),
    subscription_status: parseSubscriptionStatus(raw.subscription_status),
    subscription_plan: parseSubscriptionPlan(raw.subscription_plan),
    trial_starts_at: raw.trial_starts_at ? String(raw.trial_starts_at) : null,
    subscription_expires_at: raw.subscription_expires_at
      ? String(raw.subscription_expires_at)
      : null,
    monthly_price_usd: Number(raw.monthly_price_usd || 4),
    created_at: String(raw.created_at || new Date().toISOString()),
  }));

  const payments: AdminPaymentRecord[] = (payload.payments || []).map((raw) => ({
    ...normalizeSubscriptionPayment(raw),
    store_name: String(raw.store_name || 'Comercio'),
    owner_email: String(raw.owner_email || ''),
    store_subscription_status: parseSubscriptionStatus(raw.store_subscription_status),
    store_subscription_expires_at: raw.store_subscription_expires_at
      ? String(raw.store_subscription_expires_at)
      : null,
  }));

  return { stores, payments };
}

export async function reviewSubscriptionPaymentAdmin(
  params: {
    paymentId: string;
    newStatus: 'approved' | 'rejected';
    daysToAdd?: number;
    notes?: string;
    suspendStore?: boolean;
  },
  demoMode: boolean
): Promise<void> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const pIdx = db.subscription_payments.findIndex((p) => p.id === params.paymentId);
    if (pIdx === -1) throw new Error('Pago no encontrado.');
    const payment = db.subscription_payments[pIdx];
    const now = new Date();
    const nowIso = now.toISOString();

    db.subscription_payments[pIdx] = {
      ...payment,
      status: params.newStatus,
      admin_notes: params.notes?.trim() || null,
      reviewed_at: nowIso,
    };

    const sIdx = db.stores.findIndex((s) => s.id === payment.store_id);
    if (sIdx !== -1) {
      const store = normalizeStore(db.stores[sIdx] as unknown as Record<string, unknown>);
      if (params.newStatus === 'approved') {
        const days = params.daysToAdd || (payment.payment_type === 'trial_1bs' ? 60 : 30);
        const currentExpMs = store.subscription_expires_at
          ? new Date(store.subscription_expires_at).getTime()
          : 0;
        const baseMs = Math.max(currentExpMs, now.getTime());
        const nextExp = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
        db.stores[sIdx] = {
          ...store,
          subscription_status:
            payment.payment_type === 'monthly_renewal' ? 'active' : 'trial_active',
          subscription_plan: payment.payment_type === 'monthly_renewal' ? 'mensual' : 'trial',
          trial_starts_at:
            payment.payment_type === 'trial_1bs'
              ? store.trial_starts_at || nowIso
              : store.trial_starts_at,
          subscription_expires_at: nextExp,
        };

        // Generar comisión automática en modo Demo si el comercio tiene vendedor
        if (
          store.seller_id &&
          (payment.payment_type === 'monthly_renewal' || payment.amount_usd > 0)
        ) {
          const seller = db.sellers.find((sl) => sl.id === store.seller_id);
          const alreadyExists = db.seller_commissions.some((cm) => cm.payment_id === payment.id);
          if (seller && !alreadyExists) {
            const grossUsd =
              payment.amount_usd > 0 ? payment.amount_usd : store.monthly_price_usd || 4;
            const commissionUsd = roundMoney((grossUsd * seller.commission_rate) / 100);
            if (commissionUsd > 0) {
              db.seller_commissions.unshift({
                id: createId(),
                seller_id: seller.id,
                store_id: store.id,
                store_name: store.name,
                payment_id: payment.id,
                gross_amount_usd: roundMoney(grossUsd),
                commission_rate: seller.commission_rate,
                commission_amount_usd: commissionUsd,
                status: 'pending',
                payout_reference: null,
                created_at: nowIso,
                paid_at: null,
              });
            }
          }
        }
      } else if (params.suspendStore) {
        db.stores[sIdx] = { ...store, subscription_status: 'suspended' };
      } else if (
        payment.payment_type === 'trial_1bs' &&
        store.subscription_status === 'trial_active'
      ) {
        db.stores[sIdx] = {
          ...store,
          subscription_status: 'trial_pending',
          subscription_expires_at: null,
        };
      }
    }

    writeLocalDb(db);
    return;
  }

  const { error } = await supabase.rpc('admin_review_payment', {
    payment_id: params.paymentId,
    new_status: params.newStatus,
    days_to_add: params.daysToAdd ?? 30,
    notes: params.notes?.trim() || null,
    suspend_store: Boolean(params.suspendStore),
  });

  if (error) throw new Error(error.message);
}

// ============================================================================
// SELLERS, REFERRAL CODES & COMMISSIONS
// ============================================================================

export interface RegisterSellerInput {
  full_name: string;
  phone: string;
  cedula_rif: string;
  bank_code: string;
  referral_code: string;
}

export async function validateReferralCode(
  codeInput: string,
  demoMode: boolean
): Promise<ReferralValidationResult> {
  const clean = codeInput.trim().toUpperCase().replace(/\s+/g, '');
  if (clean.length < 3) {
    return { valid: false, seller_id: null, seller_name: null, referral_code: null };
  }

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const found = db.sellers.find(
      (s) => s.referral_code.toUpperCase() === clean && s.is_active
    );
    if (!found) {
      return { valid: false, seller_id: null, seller_name: null, referral_code: null };
    }
    return {
      valid: true,
      seller_id: found.id,
      seller_name: found.full_name,
      referral_code: found.referral_code,
    };
  }

  const { data, error } = await supabase.rpc('validate_referral_code', {
    code_input: clean,
  });

  if (error || !data) {
    return { valid: false, seller_id: null, seller_name: null, referral_code: null };
  }

  const raw = data as Record<string, unknown>;
  return {
    valid: Boolean(raw.valid),
    seller_id: raw.seller_id ? String(raw.seller_id) : null,
    seller_name: raw.seller_name ? String(raw.seller_name) : null,
    referral_code: raw.referral_code ? String(raw.referral_code) : null,
  };
}

export async function fetchMySellerDashboard(
  userId: string,
  demoMode: boolean
): Promise<{
  seller: Seller | null;
  referredStores: SellerReferredStore[];
  commissions: SellerCommission[];
}> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const seller = db.sellers.find((s) => s.user_id === userId) || null;
    if (!seller) {
      return { seller: null, referredStores: [], commissions: [] };
    }

    const referredStores: SellerReferredStore[] = db.stores
      .map((s) => normalizeStore(s as unknown as Record<string, unknown>))
      .filter((s) => s.seller_id === seller.id)
      .map((s) => ({
        id: s.id,
        name: s.name,
        subscription_status: s.subscription_status,
        subscription_plan: s.subscription_plan,
        subscription_expires_at: s.subscription_expires_at,
        created_at: s.created_at,
      }))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const commissions: SellerCommission[] = db.seller_commissions
      .filter((c) => c.seller_id === seller.id)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return { seller, referredStores, commissions };
  }

  const { data, error } = await supabase.rpc('get_my_seller_dashboard');
  if (error) throw new Error(error.message);

  const payload = (data || {}) as {
    seller?: Record<string, unknown> | null;
    referred_stores?: Array<Record<string, unknown>>;
    commissions?: Array<Record<string, unknown>>;
  };

  return {
    seller: payload.seller ? normalizeSeller(payload.seller) : null,
    referredStores: (payload.referred_stores || []).map((raw) => ({
      id: String(raw.id),
      name: String(raw.name || ''),
      subscription_status: parseSubscriptionStatus(raw.subscription_status),
      subscription_plan: parseSubscriptionPlan(raw.subscription_plan),
      subscription_expires_at: raw.subscription_expires_at
        ? String(raw.subscription_expires_at)
        : null,
      created_at: String(raw.created_at || new Date().toISOString()),
    })),
    commissions: (payload.commissions || []).map(normalizeSellerCommission),
  };
}

export async function registerSellerProfile(
  userId: string,
  input: RegisterSellerInput,
  demoMode: boolean
): Promise<Seller> {
  const cleanCode = input.referral_code.trim().toUpperCase().replace(/\s+/g, '');
  if (cleanCode.length < 3) {
    throw new Error('El código de referido debe tener al menos 3 caracteres.');
  }

  if (demoMode || !supabase) {
    const db = readLocalDb();
    if (db.sellers.some((s) => s.user_id === userId)) {
      throw new Error('Ya tienes un perfil de vendedor registrado.');
    }
    if (db.sellers.some((s) => s.referral_code.toUpperCase() === cleanCode)) {
      throw new Error(`El código "${cleanCode}" ya está en uso. Elige otro.`);
    }
    const seller: Seller = {
      id: createId(),
      user_id: userId,
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      cedula_rif: input.cedula_rif.trim(),
      bank_code: input.bank_code.trim() || '0102',
      referral_code: cleanCode,
      commission_rate: 25,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.sellers.push(seller);
    writeLocalDb(db);
    return seller;
  }

  const { data, error } = await supabase
    .from('sellers')
    .insert({
      user_id: userId,
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      cedula_rif: input.cedula_rif.trim(),
      bank_code: input.bank_code.trim() || '0102',
      referral_code: cleanCode,
    })
    .select('*')
    .single();

  if (error) {
    if (error.message.toLowerCase().includes('unique') || error.code === '23505') {
      throw new Error(`El código "${cleanCode}" ya está registrado. Intenta con otro código.`);
    }
    throw new Error(error.message);
  }

  return normalizeSeller(data);
}

export async function updateSellerProfile(
  sellerId: string,
  input: Pick<RegisterSellerInput, 'full_name' | 'phone' | 'cedula_rif' | 'bank_code'>,
  demoMode: boolean
): Promise<Seller> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.sellers.findIndex((s) => s.id === sellerId);
    if (idx === -1) throw new Error('Perfil de vendedor no encontrado.');
    db.sellers[idx] = {
      ...db.sellers[idx],
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      cedula_rif: input.cedula_rif.trim(),
      bank_code: input.bank_code.trim() || '0102',
    };
    writeLocalDb(db);
    return db.sellers[idx];
  }

  const { data, error } = await supabase
    .from('sellers')
    .update({
      full_name: input.full_name.trim(),
      phone: input.phone.trim(),
      cedula_rif: input.cedula_rif.trim(),
      bank_code: input.bank_code.trim() || '0102',
    })
    .eq('id', sellerId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return normalizeSeller(data);
}

export async function fetchAdminSellersReport(
  demoMode: boolean
): Promise<AdminSellerReportItem[]> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const userMap = new Map(db.users.map((u) => [u.id, u.email]));
    const normalizedStores = db.stores.map((s) =>
      normalizeStore(s as unknown as Record<string, unknown>)
    );
    const nowMs = Date.now();

    return db.sellers
      .map((s) => {
        const refStores = normalizedStores.filter((st) => st.seller_id === s.id);
        const activeStores = refStores.filter(
          (st) =>
            st.subscription_status === 'active' &&
            (!st.subscription_expires_at ||
              new Date(st.subscription_expires_at).getTime() >= nowMs)
        );
        const comms = db.seller_commissions.filter((c) => c.seller_id === s.id);
        const pendingComms = comms.filter((c) => c.status === 'pending');
        const paidComms = comms.filter((c) => c.status === 'paid');

        return {
          ...s,
          email: userMap.get(s.user_id) || 'demo@kioskopos.app',
          referred_stores_count: refStores.length,
          active_stores_count: activeStores.length,
          total_gross_usd: roundMoney(comms.reduce((acc, c) => acc + c.gross_amount_usd, 0)),
          pending_commission_usd: roundMoney(
            pendingComms.reduce((acc, c) => acc + c.commission_amount_usd, 0)
          ),
          paid_commission_usd: roundMoney(
            paidComms.reduce((acc, c) => acc + c.commission_amount_usd, 0)
          ),
          pending_commissions_count: pendingComms.length,
        };
      })
      .sort((a, b) => b.pending_commission_usd - a.pending_commission_usd);
  }

  const { data, error } = await supabase.rpc('admin_get_sellers_report');
  if (error) throw new Error(error.message);

  const payload = (data || {}) as { sellers?: Array<Record<string, unknown>> };
  return (payload.sellers || []).map((raw) => ({
    id: String(raw.id),
    user_id: String(raw.user_id),
    email: String(raw.email || ''),
    full_name: String(raw.full_name || ''),
    phone: String(raw.phone || ''),
    cedula_rif: String(raw.cedula_rif || ''),
    bank_code: String(raw.bank_code || '0102'),
    referral_code: String(raw.referral_code || ''),
    commission_rate: Number(raw.commission_rate ?? 25),
    is_active: Boolean(raw.is_active ?? true),
    created_at: String(raw.created_at || new Date().toISOString()),
    referred_stores_count: Number(raw.referred_stores_count || 0),
    active_stores_count: Number(raw.active_stores_count || 0),
    total_gross_usd: Number(raw.total_gross_usd || 0),
    pending_commission_usd: Number(raw.pending_commission_usd || 0),
    paid_commission_usd: Number(raw.paid_commission_usd || 0),
    pending_commissions_count: Number(raw.pending_commissions_count || 0),
  }));
}

export async function markSellerCommissionsPaidAdmin(
  sellerId: string,
  payoutRef: string,
  demoMode: boolean
): Promise<{ updatedCount: number; totalPaidUsd: number }> {
  const cleanRef = payoutRef.trim();
  if (cleanRef.length < 3) {
    throw new Error('Ingresa una referencia de pago válida.');
  }

  if (demoMode || !supabase) {
    const db = readLocalDb();
    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    let totalPaidUsd = 0;
    db.seller_commissions = db.seller_commissions.map((c) => {
      if (c.seller_id === sellerId && c.status === 'pending') {
        updatedCount++;
        totalPaidUsd += c.commission_amount_usd;
        return { ...c, status: 'paid', payout_reference: cleanRef, paid_at: nowIso };
      }
      return c;
    });
    writeLocalDb(db);
    return { updatedCount, totalPaidUsd: roundMoney(totalPaidUsd) };
  }

  const { data, error } = await supabase.rpc('admin_mark_commissions_paid', {
    seller_id: sellerId,
    payout_ref: cleanRef,
  });
  if (error) throw new Error(error.message);

  const raw = (data || {}) as Record<string, unknown>;
  return {
    updatedCount: Number(raw.updated_count || 0),
    totalPaidUsd: Number(raw.total_paid_usd || 0),
  };
}

export async function updateSellerAdmin(
  sellerId: string,
  newRate: number,
  active: boolean,
  demoMode: boolean
): Promise<void> {
  if (demoMode || !supabase) {
    const db = readLocalDb();
    const idx = db.sellers.findIndex((s) => s.id === sellerId);
    if (idx === -1) throw new Error('Vendedor no encontrado.');
    db.sellers[idx] = {
      ...db.sellers[idx],
      commission_rate: roundMoney(newRate),
      is_active: active,
    };
    writeLocalDb(db);
    return;
  }

  const { error } = await supabase.rpc('admin_update_seller', {
    seller_id: sellerId,
    new_rate: roundMoney(newRate),
    active,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// NORMALIZERS (PostgreSQL numeric returns strings in JS sometimes)
// ============================================================================

function normalizeSeller(raw: Record<string, unknown>): Seller {
  return {
    id: String(raw.id),
    user_id: String(raw.user_id),
    full_name: String(raw.full_name || ''),
    phone: String(raw.phone || ''),
    cedula_rif: String(raw.cedula_rif || ''),
    bank_code: String(raw.bank_code || '0102'),
    referral_code: String(raw.referral_code || ''),
    commission_rate: Number(raw.commission_rate ?? 25),
    is_active: Boolean(raw.is_active ?? true),
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeSellerCommission(raw: Record<string, unknown>): SellerCommission {
  return {
    id: String(raw.id),
    seller_id: String(raw.seller_id),
    store_id: String(raw.store_id),
    store_name: String(raw.store_name || 'Comercio'),
    payment_id: String(raw.payment_id),
    gross_amount_usd: Number(raw.gross_amount_usd || 0),
    commission_rate: Number(raw.commission_rate || 0),
    commission_amount_usd: Number(raw.commission_amount_usd || 0),
    status: raw.status === 'paid' ? 'paid' : 'pending',
    payout_reference: raw.payout_reference ? String(raw.payout_reference) : null,
    created_at: String(raw.created_at || new Date().toISOString()),
    paid_at: raw.paid_at ? String(raw.paid_at) : null,
  };
}

function parseSubscriptionStatus(val: unknown): SubscriptionStatus {
  if (
    val === 'trial_pending' ||
    val === 'trial_active' ||
    val === 'active' ||
    val === 'expired' ||
    val === 'suspended'
  ) {
    return val;
  }
  return 'trial_pending';
}

function parseSubscriptionPlan(val: unknown): SubscriptionPlan {
  return val === 'mensual' ? 'mensual' : 'trial';
}

function normalizeSubscriptionPayment(raw: Record<string, unknown>): SubscriptionPayment {
  const rawType = raw.payment_type === 'monthly_renewal' ? 'monthly_renewal' : 'trial_1bs';
  const rawMethod: SubscriptionPaymentMethod =
    raw.payment_method === 'transferencia' || raw.payment_method === 'usdt'
      ? raw.payment_method
      : 'pago_movil';
  const rawStatus: SubscriptionPaymentStatus =
    raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending';

  return {
    id: String(raw.id),
    store_id: String(raw.store_id),
    user_id: String(raw.user_id),
    payment_type: rawType,
    payment_method: rawMethod,
    amount_ves: Number(raw.amount_ves || 0),
    amount_usd: Number(raw.amount_usd || 0),
    reference_number: String(raw.reference_number || ''),
    receipt_url: String(raw.receipt_url || ''),
    status: rawStatus,
    admin_notes: raw.admin_notes ? String(raw.admin_notes) : null,
    created_at: String(raw.created_at || new Date().toISOString()),
    reviewed_at: raw.reviewed_at ? String(raw.reviewed_at) : null,
  };
}

function normalizeStore(raw: Record<string, unknown>): Store {
  const legacyRate =
    raw.exchange_rate !== null && raw.exchange_rate !== undefined
      ? Number(raw.exchange_rate)
      : null;
  const rawBcv =
    raw.bcv_rate !== null && raw.bcv_rate !== undefined
      ? Number(raw.bcv_rate)
      : legacyRate && legacyRate > 0
      ? legacyRate
      : 0;
  const rawUsdt =
    raw.usdt_rate !== null && raw.usdt_rate !== undefined ? Number(raw.usdt_rate) : 0;
  const defaultRateType: RateType =
    raw.default_pos_rate_type === 'usdt' ? 'usdt' : 'bcv';
  const rawMonthlyPrice =
    raw.monthly_price_usd !== null && raw.monthly_price_usd !== undefined
      ? Number(raw.monthly_price_usd)
      : 4;

  return {
    id: String(raw.id),
    owner_id: String(raw.owner_id),
    name: String(raw.name || ''),
    logo_url: raw.logo_url ? String(raw.logo_url) : null,
    tax_id: String(raw.tax_id || ''),
    phone: String(raw.phone || ''),
    address: String(raw.address || ''),
    currency_symbol: String(raw.currency_symbol || '$'),
    secondary_currency_symbol: raw.secondary_currency_symbol
      ? String(raw.secondary_currency_symbol)
      : 'Bs',
    exchange_rate: legacyRate,
    bcv_rate: Number.isFinite(rawBcv) && rawBcv > 0 ? rawBcv : 0,
    usdt_rate: Number.isFinite(rawUsdt) && rawUsdt > 0 ? rawUsdt : 0,
    rates_updated_at: raw.rates_updated_at ? String(raw.rates_updated_at) : null,
    default_pos_rate_type: defaultRateType,
    subscription_status: parseSubscriptionStatus(raw.subscription_status),
    subscription_plan: parseSubscriptionPlan(raw.subscription_plan),
    trial_starts_at: raw.trial_starts_at ? String(raw.trial_starts_at) : null,
    subscription_expires_at: raw.subscription_expires_at
      ? String(raw.subscription_expires_at)
      : null,
    monthly_price_usd:
      Number.isFinite(rawMonthlyPrice) && rawMonthlyPrice > 0 ? rawMonthlyPrice : 4,
    seller_id: raw.seller_id ? String(raw.seller_id) : null,
    referral_code_used: raw.referral_code_used ? String(raw.referral_code_used) : null,
    receipt_footer: String(raw.receipt_footer || '¡Gracias por su compra!'),
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeProduct(raw: Record<string, unknown>): Product {
  return {
    id: String(raw.id),
    store_id: String(raw.store_id),
    category_id: raw.category_id ? String(raw.category_id) : null,
    name: String(raw.name || ''),
    barcode: String(raw.barcode || ''),
    unit_type: (raw.unit_type as Product['unit_type']) || 'unit',
    image_url: raw.image_url ? String(raw.image_url) : null,
    cost_price: Number(raw.cost_price || 0),
    profit_margin: Number(raw.profit_margin || 0),
    sale_price: Number(raw.sale_price || 0),
    wholesale_price:
      raw.wholesale_price !== null && raw.wholesale_price !== undefined
        ? Number(raw.wholesale_price)
        : null,
    wholesale_min_qty:
      raw.wholesale_min_qty !== null && raw.wholesale_min_qty !== undefined
        ? Number(raw.wholesale_min_qty)
        : null,
    current_stock: Number(raw.current_stock || 0),
    min_stock: Number(raw.min_stock || 0),
    is_active: Boolean(raw.is_active ?? true),
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeMovement(raw: Record<string, unknown>): InventoryMovement {
  return {
    id: String(raw.id),
    store_id: String(raw.store_id),
    product_id: String(raw.product_id),
    type: raw.type as MovementType,
    quantity: Number(raw.quantity || 0),
    previous_stock: Number(raw.previous_stock || 0),
    new_stock: Number(raw.new_stock || 0),
    reason: String(raw.reason || ''),
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeCustomer(raw: Record<string, unknown>): Customer {
  return {
    id: String(raw.id),
    store_id: String(raw.store_id),
    name: String(raw.name || ''),
    phone: String(raw.phone || ''),
    tax_id: String(raw.tax_id || ''),
    credit_limit: Number(raw.credit_limit || 0),
    current_debt: Number(raw.current_debt || 0),
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeCustomerPayment(raw: Record<string, unknown>): CustomerPayment {
  return {
    id: String(raw.id),
    store_id: String(raw.store_id),
    customer_id: String(raw.customer_id),
    amount: Number(raw.amount || 0),
    payment_method: (raw.payment_method as 'cash' | 'transfer' | 'card') || 'cash',
    notes: String(raw.notes || ''),
    previous_debt: Number(raw.previous_debt || 0),
    new_debt: Number(raw.new_debt || 0),
    created_at: String(raw.created_at || new Date().toISOString()),
  };
}

function normalizeSale(raw: Record<string, unknown>): Sale {
  const rawItems = (raw.sale_items as Array<Record<string, unknown>> | undefined) || [];
  return {
    id: String(raw.id),
    store_id: String(raw.store_id),
    customer_id: raw.customer_id ? String(raw.customer_id) : null,
    sale_number: String(raw.sale_number || ''),
    subtotal: Number(raw.subtotal || 0),
    discount: Number(raw.discount || 0),
    total: Number(raw.total || 0),
    payment_method: (raw.payment_method as PaymentMethod) || 'cash',
    payment_details: Array.isArray(raw.payment_details)
      ? (raw.payment_details as PaymentSplitLeg[])
      : null,
    amount_received:
      raw.amount_received !== null && raw.amount_received !== undefined
        ? Number(raw.amount_received)
        : null,
    change_amount:
      raw.change_amount !== null && raw.change_amount !== undefined
        ? Number(raw.change_amount)
        : null,
    applied_rate_type:
      raw.applied_rate_type === 'bcv' || raw.applied_rate_type === 'usdt'
        ? raw.applied_rate_type
        : null,
    applied_exchange_rate:
      raw.applied_exchange_rate !== null && raw.applied_exchange_rate !== undefined
        ? Number(raw.applied_exchange_rate)
        : null,
    local_currency_symbol: raw.local_currency_symbol
      ? String(raw.local_currency_symbol)
      : null,
    local_total:
      raw.local_total !== null && raw.local_total !== undefined
        ? Number(raw.local_total)
        : null,
    status: (raw.status as Sale['status']) || 'completed',
    created_at: String(raw.created_at || new Date().toISOString()),
    items: rawItems.map((it) => ({
      id: String(it.id),
      sale_id: String(it.sale_id),
      product_id: it.product_id ? String(it.product_id) : null,
      product_name: String(it.product_name || 'Producto'),
      quantity: Number(it.quantity || 0),
      unit_price: Number(it.unit_price || 0),
      unit_cost: Number(it.unit_cost || 0),
      subtotal: Number(it.subtotal || 0),
    })),
  };
}
