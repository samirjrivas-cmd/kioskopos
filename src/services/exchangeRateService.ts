import { updateStoreRecord } from '@/lib/dataService';
import { Store } from '@/types/database';

const BCV_DIRECT_TIMEOUT_MS = 6000;
const FALLBACK_TIMEOUT_MS = 5000;

interface BcvDirectResponse {
  bcv?: number | string | null;
  fechaValor?: string;
  source?: string;
}

interface DolarApiEntry {
  fuente?: string;
  nombre?: string;
  compra?: number | string | null;
  venta?: number | string | null;
  promedio?: number | string | null;
  precio?: number | string | null;
  fechaActualizacion?: string;
}

export interface LiveExchangeRates {
  bcvRate: number | null;
  usdtRate: number | null;
  bcvFechaValor: string | null;
  fetchedAt: string;
  sources: {
    bcv: string | null;
    usdt: string | null;
  };
}

export interface ExchangeRateSyncResult {
  store: Store;
  bcvRate: number;
  usdtRate: number;
  bcvFechaValor?: string | null;
  ratesUpdatedAt: string | null;
  bcvUpdated: boolean;
  usdtUpdated: boolean;
  usedFallbackBcv: boolean;
  usedFallbackUsdt: boolean;
  status: 'success' | 'partial' | 'fallback';
  message: string;
}

function parsePositiveRate(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  let num: number;
  if (typeof value === 'number') {
    num = value;
  } else {
    const cleaned = String(value).trim().replace(/\s+/g, '');
    const normalized = cleaned.includes(',')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned;
    num = Number(normalized);
  }
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 10000) / 10000;
}

function extractEntryRate(entry: DolarApiEntry | null | undefined): number | null {
  if (!entry || typeof entry !== 'object') return null;
  return (
    parsePositiveRate(entry.promedio) ??
    parsePositiveRate(entry.venta) ??
    parsePositiveRate(entry.precio) ??
    parsePositiveRate(entry.compra)
  );
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = FALLBACK_TIMEOUT_MS): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!response.ok) return null;

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('json')) {
      return null;
    }

    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchBcvRate(): Promise<{
  rate: number | null;
  source: string | null;
  fechaValor: string | null;
}> {
  // 1. Fuente primaria: Serverless Function en Vercel directo a bcv.org.ve (sin caché)
  const direct = await fetchJsonWithTimeout<BcvDirectResponse>(
    `/api/bcv-rate?t=${Date.now()}`,
    BCV_DIRECT_TIMEOUT_MS
  );
  const directRate = parsePositiveRate(direct?.bcv);
  if (directRate !== null) {
    return {
      rate: directRate,
      source: direct?.source || 'bcv-direct',
      fechaValor: direct?.fechaValor?.trim() || null,
    };
  }

  // 2. Respaldo para desarrollo local o caída temporal de bcv.org.ve
  const oficial = await fetchJsonWithTimeout<DolarApiEntry>(
    `https://ve.dolarapi.com/v1/dolares/oficial?t=${Date.now()}`,
    FALLBACK_TIMEOUT_MS
  );
  const fallbackRate = extractEntryRate(oficial);
  if (fallbackRate !== null) {
    return {
      rate: fallbackRate,
      source: 'DolarApi Oficial',
      fechaValor: null,
    };
  }

  return { rate: null, source: null, fechaValor: null };
}

async function fetchUsdtRate(): Promise<{ rate: number | null; source: string | null }> {
  // 1. Fuente primaria USDT / paralelo
  const paralelo = await fetchJsonWithTimeout<DolarApiEntry>(
    `https://ve.dolarapi.com/v1/dolares/paralelo?t=${Date.now()}`,
    FALLBACK_TIMEOUT_MS
  );
  const parsedParalelo = extractEntryRate(paralelo);
  if (parsedParalelo !== null) {
    return { rate: parsedParalelo, source: 'DolarApi Paralelo' };
  }

  // 2. Respaldo sin CORS para tasa de mercado / USDT: Yadio
  const yadio = await fetchJsonWithTimeout<{ USD?: { VES?: number | string } }>(
    `https://api.yadio.io/exrates/USD?t=${Date.now()}`,
    FALLBACK_TIMEOUT_MS
  );
  const parsedYadio = parsePositiveRate(yadio?.USD?.VES);
  if (parsedYadio !== null) {
    return { rate: parsedYadio, source: 'Yadio (Mercado/USDT)' };
  }

  return { rate: null, source: null };
}

/**
 * Obtiene BCV (primario directo desde bcv.org.ve vía /api/bcv-rate con fallback a DolarApi)
 * y USDT (DolarApi paralelo con fallback a Yadio) en paralelo.
 * Nunca devuelve 0 ni NaN: cualquier valor inválido o fallido retorna null.
 */
export async function fetchLiveExchangeRates(): Promise<LiveExchangeRates> {
  const [bcvRes, usdtRes] = await Promise.all([fetchBcvRate(), fetchUsdtRate()]);

  return {
    bcvRate: bcvRes.rate,
    usdtRate: usdtRes.rate,
    bcvFechaValor: bcvRes.fechaValor,
    fetchedAt: new Date().toISOString(),
    sources: {
      bcv: bcvRes.source,
      usdt: usdtRes.source,
    },
  };
}

/**
 * Sincroniza las tasas del comercio activo con protección anti-cero:
 * - Si una fuente falla, excede el timeout o retorna 0/null, NO sobrescribe con cero;
 *   conserva el último valor válido guardado en Supabase.
 * - Solo persiste en Supabase si al menos una tasa válida (> 0) fue obtenida.
 */
export async function syncStoreExchangeRates(
  store: Store,
  isDemoMode: boolean
): Promise<ExchangeRateSyncResult> {
  const savedBcv =
    store.bcv_rate > 0
      ? store.bcv_rate
      : store.exchange_rate && store.exchange_rate > 0
      ? store.exchange_rate
      : 0;
  const savedUsdt = store.usdt_rate > 0 ? store.usdt_rate : 0;

  const live = await fetchLiveExchangeRates();

  const bcvUpdated = live.bcvRate !== null && live.bcvRate > 0;
  const usdtUpdated = live.usdtRate !== null && live.usdtRate > 0;

  const nextBcv = bcvUpdated && live.bcvRate !== null ? live.bcvRate : savedBcv;
  const nextUsdt = usdtUpdated && live.usdtRate !== null ? live.usdtRate : savedUsdt;

  // Si ninguna fuente respondió con un valor válido, conservar exactamente lo guardado en Supabase
  if (!bcvUpdated && !usdtUpdated) {
    return {
      store,
      bcvRate: savedBcv,
      usdtRate: savedUsdt,
      bcvFechaValor: null,
      ratesUpdatedAt: store.rates_updated_at,
      bcvUpdated: false,
      usdtUpdated: false,
      usedFallbackBcv: true,
      usedFallbackUsdt: true,
      status: 'fallback',
      message:
        savedBcv > 0 || savedUsdt > 0
          ? 'No se pudo conectar con las fuentes de tasas. Se mantiene la última tasa guardada.'
          : 'No se pudo obtener las tasas automáticamente. Puedes ingresarlas manualmente en Configuración.',
    };
  }

  const nowIso = live.fetchedAt;
  const preferredType = store.default_pos_rate_type || 'bcv';
  const legacyRate =
    preferredType === 'usdt'
      ? nextUsdt > 0
        ? nextUsdt
        : nextBcv > 0
        ? nextBcv
        : null
      : nextBcv > 0
      ? nextBcv
      : nextUsdt > 0
      ? nextUsdt
      : null;

  const updatedStore = await updateStoreRecord(
    store.id,
    {
      bcv_rate: nextBcv,
      usdt_rate: nextUsdt,
      rates_updated_at: nowIso,
      secondary_currency_symbol: store.secondary_currency_symbol?.trim() || 'Bs',
      exchange_rate: legacyRate,
    },
    isDemoMode
  );

  if (bcvUpdated && usdtUpdated) {
    const fechaSuffix = live.bcvFechaValor ? ` (BCV Fecha Valor: ${live.bcvFechaValor})` : '';
    return {
      store: updatedStore,
      bcvRate: nextBcv,
      usdtRate: nextUsdt,
      bcvFechaValor: live.bcvFechaValor,
      ratesUpdatedAt: nowIso,
      bcvUpdated: true,
      usdtUpdated: true,
      usedFallbackBcv: false,
      usedFallbackUsdt: false,
      status: 'success',
      message: `Tasas BCV y USDT sincronizadas correctamente${fechaSuffix}.`,
    };
  }

  const missingLabel = !bcvUpdated ? 'BCV' : 'USDT';
  const updatedLabel = bcvUpdated ? 'BCV' : 'USDT';

  return {
    store: updatedStore,
    bcvRate: nextBcv,
    usdtRate: nextUsdt,
    bcvFechaValor: live.bcvFechaValor,
    ratesUpdatedAt: nowIso,
    bcvUpdated,
    usdtUpdated,
    usedFallbackBcv: !bcvUpdated,
    usedFallbackUsdt: !usdtUpdated,
    status: 'partial',
    message: `Tasa ${updatedLabel} actualizada. Para ${missingLabel} se conserva la última tasa guardada.`,
  };
}
