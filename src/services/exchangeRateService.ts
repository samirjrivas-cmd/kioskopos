import { updateStoreRecord } from '@/lib/dataService';
import { Store } from '@/types/database';

const REQUEST_TIMEOUT_MS = 5000;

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
  const num = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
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

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T | null> {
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
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Consulta APIs públicas sin CORS (DolarApi Venezuela + respaldo Yadio) con timeout estricto de 5s.
 * Nunca devuelve 0 ni NaN: cualquier valor inválido o fallido retorna null.
 */
export async function fetchLiveExchangeRates(): Promise<LiveExchangeRates> {
  let bcvRate: number | null = null;
  let usdtRate: number | null = null;
  let bcvSource: string | null = null;
  let usdtSource: string | null = null;

  // 1. Fuente principal: ve.dolarapi.com/v1/dolares (incluye oficial BCV y paralelo/mercado)
  const primaryList = await fetchJsonWithTimeout<DolarApiEntry[]>(
    'https://ve.dolarapi.com/v1/dolares',
    REQUEST_TIMEOUT_MS
  );

  if (Array.isArray(primaryList)) {
    for (const item of primaryList) {
      const fuente = String(item.fuente || '').toLowerCase();
      const nombre = String(item.nombre || '').toLowerCase();
      const descriptor = `${fuente} ${nombre}`;

      if (bcvRate === null && (descriptor.includes('oficial') || descriptor.includes('bcv'))) {
        const parsed = extractEntryRate(item);
        if (parsed !== null) {
          bcvRate = parsed;
          bcvSource = 'DolarApi (BCV)';
        }
      }

      if (
        usdtRate === null &&
        (descriptor.includes('paralelo') ||
          descriptor.includes('usdt') ||
          descriptor.includes('binance') ||
          descriptor.includes('yadio') ||
          descriptor.includes('cripto') ||
          descriptor.includes('mercado'))
      ) {
        const parsed = extractEntryRate(item);
        if (parsed !== null) {
          usdtRate = parsed;
          usdtSource = 'DolarApi (Paralelo/USDT)';
        }
      }
    }
  }

  // 2. Respaldos puntuales en paralelo solo para la tasa que faltó (cada uno con timeout de 5s)
  const fallbackTasks: Array<Promise<void>> = [];

  if (bcvRate === null) {
    fallbackTasks.push(
      (async () => {
        const oficial = await fetchJsonWithTimeout<DolarApiEntry>(
          'https://ve.dolarapi.com/v1/dolares/oficial',
          REQUEST_TIMEOUT_MS
        );
        const parsed = extractEntryRate(oficial);
        if (parsed !== null) {
          bcvRate = parsed;
          bcvSource = 'DolarApi Oficial';
        }
      })()
    );
  }

  if (usdtRate === null) {
    fallbackTasks.push(
      (async () => {
        const paralelo = await fetchJsonWithTimeout<DolarApiEntry>(
          'https://ve.dolarapi.com/v1/dolares/paralelo',
          REQUEST_TIMEOUT_MS
        );
        const parsedParalelo = extractEntryRate(paralelo);
        if (parsedParalelo !== null) {
          usdtRate = parsedParalelo;
          usdtSource = 'DolarApi Paralelo';
          return;
        }

        // Segundo respaldo sin CORS para tasa de mercado / USDT: Yadio
        const yadio = await fetchJsonWithTimeout<{ USD?: { VES?: number | string } }>(
          'https://api.yadio.io/exrates/USD',
          REQUEST_TIMEOUT_MS
        );
        const parsedYadio = parsePositiveRate(yadio?.USD?.VES);
        if (parsedYadio !== null) {
          usdtRate = parsedYadio;
          usdtSource = 'Yadio (Mercado/USDT)';
        }
      })()
    );
  }

  if (fallbackTasks.length > 0) {
    await Promise.all(fallbackTasks);
  }

  return {
    bcvRate,
    usdtRate,
    fetchedAt: new Date().toISOString(),
    sources: {
      bcv: bcvSource,
      usdt: usdtSource,
    },
  };
}

/**
 * Sincroniza las tasas del comercio activo con protección anti-cero:
 * - Si una API falla, excede 5 segundos o retorna 0/null, NO sobrescribe con cero;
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

  // Si ninguna API respondió con un valor válido, conservar exactamente lo guardado en Supabase
  if (!bcvUpdated && !usdtUpdated) {
    return {
      store,
      bcvRate: savedBcv,
      usdtRate: savedUsdt,
      ratesUpdatedAt: store.rates_updated_at,
      bcvUpdated: false,
      usdtUpdated: false,
      usedFallbackBcv: true,
      usedFallbackUsdt: true,
      status: 'fallback',
      message:
        savedBcv > 0 || savedUsdt > 0
          ? 'No se pudo conectar con las APIs de tasas. Se mantiene la última tasa guardada.'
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
    return {
      store: updatedStore,
      bcvRate: nextBcv,
      usdtRate: nextUsdt,
      ratesUpdatedAt: nowIso,
      bcvUpdated: true,
      usdtUpdated: true,
      usedFallbackBcv: false,
      usedFallbackUsdt: false,
      status: 'success',
      message: 'Tasas BCV y USDT sincronizadas correctamente.',
    };
  }

  const missingLabel = !bcvUpdated ? 'BCV' : 'USDT';
  const updatedLabel = bcvUpdated ? 'BCV' : 'USDT';

  return {
    store: updatedStore,
    bcvRate: nextBcv,
    usdtRate: nextUsdt,
    ratesUpdatedAt: nowIso,
    bcvUpdated,
    usdtUpdated,
    usedFallbackBcv: !bcvUpdated,
    usedFallbackUsdt: !usdtUpdated,
    status: 'partial',
    message: `Tasa ${updatedLabel} actualizada. Para ${missingLabel} se conserva la última tasa guardada.`,
  };
}
