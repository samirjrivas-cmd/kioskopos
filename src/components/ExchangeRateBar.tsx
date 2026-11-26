import { AlertTriangle, Clock, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '@/context/AppContext';
import {
  formatRateNumber,
  formatRateUpdatedAt,
  getLocalCurrencySymbol,
  getStoreRate,
} from '@/utils/format';

interface ExchangeRateBarProps {
  compact?: boolean;
}

export function ExchangeRateBar({ compact = false }: ExchangeRateBarProps) {
  const { store, syncingRates, rateSyncWarning, syncExchangeRates } = useApp();
  const navigate = useNavigate();

  if (!store) return null;

  const localSymbol = getLocalCurrencySymbol(store);
  const bcvRate = getStoreRate(store, 'bcv');
  const usdtRate = getStoreRate(store, 'usdt');
  const defaultType = store.default_pos_rate_type || 'bcv';
  const updatedLabel = formatRateUpdatedAt(store.rates_updated_at);

  return (
    <div className={`flex flex-wrap items-center ${compact ? 'justify-between w-full' : 'justify-end'} gap-2`}>
      {/* Discreet fallback alert when API failed and saved rates are kept */}
      {rateSyncWarning && (
        <div
          title={rateSyncWarning}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span className="hidden xl:inline max-w-[260px] truncate">{rateSyncWarning}</span>
          <span className="xl:hidden">Última tasa guardada</span>
        </div>
      )}

      {/* Compact Dual Rate Pill */}
      <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/90 px-2.5 py-1.5 text-xs shadow-2xs">
        <button
          type="button"
          onClick={() => navigate('/configuracion')}
          title="Editar tasas manualmente en Configuración"
          className="flex items-center gap-2 hover:opacity-80 transition"
        >
          <span className="inline-flex items-center gap-1">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                defaultType === 'bcv'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              BCV
            </span>
            <span className="font-bold text-slate-800 whitespace-nowrap">
              {bcvRate > 0 ? `${localSymbol} ${formatRateNumber(bcvRate)}` : `${localSymbol} --,--`}
            </span>
          </span>

          <span className="text-slate-300 font-light select-none">|</span>

          <span className="inline-flex items-center gap-1">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                defaultType === 'usdt'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              USDT
            </span>
            <span className="font-bold text-slate-800 whitespace-nowrap">
              {usdtRate > 0 ? `${localSymbol} ${formatRateNumber(usdtRate)}` : `${localSymbol} --,--`}
            </span>
          </span>
        </button>

        {/* Last updated timestamp */}
        <span
          title={
            store.rates_updated_at
              ? `Última actualización: ${new Date(store.rates_updated_at).toLocaleString('es-VE')}`
              : 'Tasas aún no sincronizadas'
          }
          className="hidden sm:inline-flex items-center gap-1 border-l border-slate-200 pl-2 text-[11px] text-slate-500 whitespace-nowrap"
        >
          <Clock className="h-3 w-3 text-slate-400" />
          {updatedLabel}
        </span>

        {/* Instant Sync Button */}
        <button
          type="button"
          disabled={syncingRates}
          onClick={() => void syncExchangeRates()}
          title="Sincronizar tasas BCV y USDT ahora"
          className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingRates ? 'animate-spin' : ''}`} />
        </button>

        {/* Quick link to manual rate settings */}
        <button
          type="button"
          onClick={() => navigate('/configuracion')}
          title="Configurar tasas manualmente"
          className="hidden md:inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 transition"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
