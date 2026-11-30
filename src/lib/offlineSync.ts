import {
  AppUser,
  Category,
  Customer,
  CustomerPayment,
  InventoryMovement,
  PaymentMethod,
  PaymentSplitLeg,
  Product,
  RateType,
  Sale,
  Store,
  SubscriptionPayment,
} from '@/types/database';

// ============================================================================
// TYPES
// ============================================================================

export interface OfflineStoreSnapshot {
  storeId: string;
  ownerId: string;
  store: Store;
  categories: Category[];
  products: Product[];
  movements: InventoryMovement[];
  customers: Customer[];
  customerPayments: CustomerPayment[];
  sales: Sale[];
  subscriptionPayments: SubscriptionPayment[];
  updatedAt: string;
}

export interface SyncQueueSalePayload {
  saleNumber: string;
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
  amountReceived: number | null;
  changeAmount: number | null;
  appliedRateType: RateType | null;
  appliedExchangeRate: number | null;
  localCurrencySymbol: string | null;
  localTotal: number | null;
}

export interface SyncQueueCustomerPaymentPayload {
  customerId: string;
  customerName: string;
  amount: number;
  paymentMethod: 'cash' | 'transfer' | 'card';
  notes: string;
  previousDebt: number;
  newDebt: number;
}

export type SyncQueueOpType = 'sale' | 'customer_payment';

export interface SyncQueueItem {
  local_id: string;
  store_id: string;
  type: SyncQueueOpType;
  created_at: string;
  attempts: number;
  last_error: string | null;
  salePayload?: SyncQueueSalePayload;
  customerPaymentPayload?: SyncQueueCustomerPaymentPayload;
}

export interface PosCartDraft {
  items: Array<{ productId: string; quantity: number }>;
  selectedCustomerId: string;
  discountType: 'fixed' | 'percent';
  discountInput: string;
  paymentMethod: PaymentMethod;
  selectedRateType: RateType;
  updatedAt: string;
}

export interface OfflineAuthSnapshot {
  user: AppUser;
  storeId: string | null;
  updatedAt: string;
}

// ============================================================================
// CONSTANTS & UTILITIES
// ============================================================================

const IDB_NAME = 'kioskopos_offline_db_v1';
const IDB_VERSION = 1;
const SNAPSHOTS_STORE = 'store_snapshots';
const SYNC_QUEUE_STORE = 'sync_queue';

const LAST_AUTH_KEY = 'kioskopos_offline_auth_v1';
const FALLBACK_SNAPSHOT_PREFIX = 'kioskopos_snapshot_fb_';
const FALLBACK_QUEUE_KEY = 'kioskopos_sync_queue_fb_v1';

export function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function generateOfflineSaleNumber(localId: string): string {
  const shortCode = localId.replace(/-/g, '').slice(0, 8).toUpperCase();
  return `V-OFF-${shortCode}`;
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!err) return false;
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`.toLowerCase()
      : String(err).toLowerCase();

  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('offline')
  );
}

// ============================================================================
// INDEXEDDB ENGINE (NATIVE, ZERO DEPENDENCIES, WITH LOCALSTORAGE FALLBACK)
// ============================================================================

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
          const snapStore = db.createObjectStore(SNAPSHOTS_STORE, { keyPath: 'storeId' });
          snapStore.createIndex('by_owner_id', 'ownerId', { unique: false });
        }
        if (!db.objectStoreNames.contains(SYNC_QUEUE_STORE)) {
          const queueStore = db.createObjectStore(SYNC_QUEUE_STORE, { keyPath: 'local_id' });
          queueStore.createIndex('by_store_id', 'store_id', { unique: false });
          queueStore.createIndex('by_created_at', 'created_at', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// ============================================================================
// AUTH SNAPSHOT (PRESERVES SESSION OFFLINE)
// ============================================================================

export function saveOfflineAuthSnapshot(user: AppUser, storeId: string | null): void {
  try {
    const payload: OfflineAuthSnapshot = {
      user,
      storeId,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(LAST_AUTH_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function loadOfflineAuthSnapshot(): OfflineAuthSnapshot | null {
  try {
    const raw = localStorage.getItem(LAST_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineAuthSnapshot;
    if (!parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearOfflineAuthSnapshot(): void {
  try {
    localStorage.removeItem(LAST_AUTH_KEY);
  } catch {
    // ignore
  }
}

// ============================================================================
// STORE SNAPSHOT CACHE (ISOLATED BY store_id)
// ============================================================================

export async function saveOfflineStoreSnapshot(snapshot: OfflineStoreSnapshot): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readwrite');
      tx.objectStore(SNAPSHOTS_STORE).put(snapshot);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through to localStorage fallback
    }
  }

  try {
    localStorage.setItem(
      `${FALLBACK_SNAPSHOT_PREFIX}${snapshot.ownerId}`,
      JSON.stringify(snapshot)
    );
  } catch {
    // ignore quota errors
  }
}

export async function loadOfflineStoreSnapshotByOwner(
  ownerId: string
): Promise<OfflineStoreSnapshot | null> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const index = tx.objectStore(SNAPSHOTS_STORE).index('by_owner_id');
      const matches = await idbReq<OfflineStoreSnapshot[]>(index.getAll(ownerId));
      if (matches && matches.length > 0) {
        matches.sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        return matches[0];
      }
    } catch {
      // fall through
    }
  }

  try {
    const raw = localStorage.getItem(`${FALLBACK_SNAPSHOT_PREFIX}${ownerId}`);
    return raw ? (JSON.parse(raw) as OfflineStoreSnapshot) : null;
  } catch {
    return null;
  }
}

export async function loadOfflineStoreSnapshotByStoreId(
  storeId: string
): Promise<OfflineStoreSnapshot | null> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const tx = db.transaction(SNAPSHOTS_STORE, 'readonly');
      const snap = await idbReq<OfflineStoreSnapshot | undefined>(
        tx.objectStore(SNAPSHOTS_STORE).get(storeId)
      );
      if (snap) return snap;
    } catch {
      // fall through
    }
  }
  return null;
}

// ============================================================================
// SYNC QUEUE (FIFO, ISOLATED BY store_id)
// ============================================================================

function readFallbackQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(FALLBACK_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as SyncQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackQueue(items: SyncQueueItem[]): void {
  try {
    localStorage.setItem(FALLBACK_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export async function enqueueSyncOperation(item: SyncQueueItem): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
      tx.objectStore(SYNC_QUEUE_STORE).put(item);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through
    }
  }

  const list = readFallbackQueue().filter((x) => x.local_id !== item.local_id);
  list.push(item);
  writeFallbackQueue(list);
}

export async function getPendingSyncOperations(storeId: string): Promise<SyncQueueItem[]> {
  const db = await openOfflineDb();
  let items: SyncQueueItem[] = [];

  if (db) {
    try {
      const tx = db.transaction(SYNC_QUEUE_STORE, 'readonly');
      const index = tx.objectStore(SYNC_QUEUE_STORE).index('by_store_id');
      items = await idbReq<SyncQueueItem[]>(index.getAll(storeId));
    } catch {
      items = readFallbackQueue().filter((x) => x.store_id === storeId);
    }
  } else {
    items = readFallbackQueue().filter((x) => x.store_id === storeId);
  }

  // Orden cronológico estricto (FIFO)
  return items.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

export async function removeSyncOperation(localId: string): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
      tx.objectStore(SYNC_QUEUE_STORE).delete(localId);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through
    }
  }

  writeFallbackQueue(readFallbackQueue().filter((x) => x.local_id !== localId));
}

export async function updateSyncOperationError(
  localId: string,
  errorMessage: string
): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    try {
      const tx = db.transaction(SYNC_QUEUE_STORE, 'readwrite');
      const store = tx.objectStore(SYNC_QUEUE_STORE);
      const existing = await idbReq<SyncQueueItem | undefined>(store.get(localId));
      if (existing) {
        existing.attempts = (existing.attempts || 0) + 1;
        existing.last_error = errorMessage;
        store.put(existing);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through
    }
  }

  const list = readFallbackQueue().map((item) =>
    item.local_id === localId
      ? { ...item, attempts: (item.attempts || 0) + 1, last_error: errorMessage }
      : item
  );
  writeFallbackQueue(list);
}

// ============================================================================
// POS CART DRAFT PERSISTENCE (ANTI-APAGÓN, ISOLATED BY store_id)
// ============================================================================

function getPosDraftKey(storeId: string): string {
  return `kioskopos_pos_draft_${storeId}`;
}

export function savePosCartDraft(storeId: string, draft: PosCartDraft): void {
  try {
    localStorage.setItem(getPosDraftKey(storeId), JSON.stringify(draft));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPosCartDraft(storeId: string): PosCartDraft | null {
  try {
    const raw = localStorage.getItem(getPosDraftKey(storeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PosCartDraft;
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPosCartDraft(storeId: string): void {
  try {
    localStorage.removeItem(getPosDraftKey(storeId));
  } catch {
    // ignore
  }
}
