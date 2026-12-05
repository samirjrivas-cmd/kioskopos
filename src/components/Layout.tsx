import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  CloudUpload,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store as StoreIcon,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ExchangeRateBar } from '@/components/ExchangeRateBar';
import {
  formatRateNumber,
  getLocalCurrencySymbol,
  getStoreRate,
  RATE_TYPE_SHORT,
} from '@/utils/format';
import { getSubscriptionState } from '@/utils/subscription';

const BASE_NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/pos', label: 'Punto de Venta', icon: ShoppingCart },
  { to: '/catalogo', label: 'Catálogo e Inventario', icon: Package },
  { to: '/ventas', label: 'Historial de Ventas', icon: Receipt },
  { to: '/clientes', label: 'Clientes y Fiados', icon: Users },
  { to: '/suscripcion', label: 'Suscripción', icon: CreditCard },
  { to: '/vendedores', label: 'Portal Vendedor', icon: Award },
  { to: '/configuracion', label: 'Configuración', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    store,
    user,
    products,
    isDemoMode,
    isSuperAdmin,
    isOnline,
    pendingSyncCount,
    isSyncingQueue,
    syncPendingOperations,
    signOut,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const renderConnectionBadge = (compact = false) => {
    if (pendingSyncCount > 0) {
      if (isSyncingQueue) {
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 whitespace-nowrap">
            <RefreshCw className="h-3 w-3 animate-spin shrink-0" />
            Sincronizando {pendingSyncCount} {pendingSyncCount === 1 ? 'venta' : 'ventas'}...
          </span>
        );
      }

      if (isOnline) {
        return (
          <button
            type="button"
            onClick={() => void syncPendingOperations({ manual: true })}
            title="Haz clic para sincronizar ahora con Supabase"
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 transition whitespace-nowrap"
          >
            <CloudUpload className="h-3.5 w-3.5 shrink-0 text-amber-600" />
            <span>
              {pendingSyncCount} pendiente{pendingSyncCount === 1 ? '' : 's'} · Sincronizar
            </span>
          </button>
        );
      }

      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 whitespace-nowrap">
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          Modo Offline · {pendingSyncCount} pendiente{pendingSyncCount === 1 ? '' : 's'}
        </span>
      );
    }

    if (!isOnline) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 whitespace-nowrap">
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          {compact ? 'Modo Offline' : 'Modo Offline · Ventas guardadas localmente'}
        </span>
      );
    }

    return (
      <span
        title="Conectado a internet y sincronizado"
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 whitespace-nowrap"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        En línea
      </span>
    );
  };

  const navItems = isSuperAdmin
    ? [
        ...BASE_NAV_ITEMS,
        { to: '/admin/suscripciones', label: 'Admin SaaS', icon: ShieldCheck },
      ]
    : BASE_NAV_ITEMS;

  const subState = getSubscriptionState(store);

  const lowStockCount = products.filter(
    (p) => p.is_active && p.current_stock <= p.min_stock
  ).length;

  const isPosPage = location.pathname === '/pos';

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  const subToneStyles: Record<typeof subState.badgeTone, string> = {
    amber: 'bg-amber-50 border-amber-200 text-amber-800',
    indigo: 'bg-indigo-50 border-indigo-200 text-indigo-700',
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-700',
    rose: 'bg-rose-50 border-rose-200 text-rose-700',
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Official Kiosco VPOS Brand + Active Store Header */}
      <div className="border-b border-slate-100 px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/brand/logo.png"
              alt="Kiosco VPOS"
              className="h-9 w-9 rounded-xl object-contain bg-white p-0.5 border border-slate-200/80 shadow-xs shrink-0"
            />
            <div className="min-w-0">
              <span className="block truncate text-base font-extrabold tracking-tight text-slate-900">
                Kiosco <span className="text-teal-600">VPOS</span>
              </span>
              <span className="block truncate text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Sistema POS Comercial
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {store && (
          <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-2">
            {store.logo_url ? (
              <img
                src={store.logo_url}
                alt={store.name}
                className="h-8 w-8 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-500">
                <StoreIcon className="h-4 w-4" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xs font-bold text-slate-800">{store.name}</h1>
              {store.tax_id && (
                <p className="truncate text-[10px] text-slate-500">{store.tax_id}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Discreet Subscription Status Pill */}
      <div className="px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            navigate('/suscripcion');
          }}
          className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition hover:opacity-90 ${
            subToneStyles[subState.badgeTone]
          }`}
        >
          <span className="truncate">{subState.badgeLabel}</span>
          <span className="shrink-0 underline opacity-80">Ver</span>
        </button>
      </div>

      {/* Dual currency summary badge in sidebar */}
      {(getStoreRate(store, 'bcv') > 0 || getStoreRate(store, 'usdt') > 0) && (
        <div className="mx-3 mt-2 rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-2 text-[11px] space-y-1">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1 font-semibold text-indigo-700">
              <ArrowLeftRight className="h-3 w-3" />
              Caja por defecto
            </span>
            <span className="rounded-md bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              {RATE_TYPE_SHORT[store?.default_pos_rate_type || 'bcv']}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-700 font-semibold">
            <span>
              BCV: {getLocalCurrencySymbol(store)} {formatRateNumber(getStoreRate(store, 'bcv'))}
            </span>
            <span className="text-emerald-700">
              USDT: {getLocalCurrencySymbol(store)} {formatRateNumber(getStoreRate(store, 'usdt'))}
            </span>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isAdminLink = item.to === '/admin/suscripciones';
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? isAdminLink
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-indigo-600 text-white shadow-sm'
                    : isAdminLink
                    ? 'text-indigo-700 bg-indigo-50/60 hover:bg-indigo-100/70'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-[18px] w-[18px] ${
                        isActive
                          ? 'text-white'
                          : isAdminLink
                          ? 'text-indigo-600'
                          : 'text-slate-400 group-hover:text-slate-600'
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.to === '/catalogo' && lowStockCount > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {lowStockCount}
                    </span>
                  )}
                  {item.to === '/suscripcion' &&
                    (subState.effectiveStatus === 'trial_pending' || subState.isExpired) && (
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isActive
                            ? 'bg-white'
                            : subState.isExpired
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                        }`}
                      />
                    )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer user + mode badge */}
      <div className="border-t border-slate-100 p-3 space-y-2">
        {isDemoMode && (
          <div className="rounded-lg bg-amber-50 border border-amber-200/80 px-3 py-1.5 text-[11px] font-medium text-amber-800">
            Modo Demostración Local
          </div>
        )}
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-800">
              {user?.full_name || user?.email?.split('@')[0] || 'Usuario'}
            </p>
            <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            title="Cerrar sesión"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-72 max-w-[85vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Desktop Top Header / Navbar with Active Store Logo + Connection Status + Dual Exchange Rate Bar */}
        <header className="hidden lg:flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-2.5 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {store && (
              <div className="flex items-center gap-2 pr-2.5 border-r border-slate-200 min-w-0">
                {store.logo_url ? (
                  <img
                    src={store.logo_url}
                    alt={store.name}
                    className="h-7 w-7 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                  />
                ) : (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 border border-slate-200 text-slate-500">
                    <StoreIcon className="h-3.5 w-3.5" />
                  </div>
                )}
                <span className="truncate text-xs font-bold text-slate-800 max-w-[160px]">
                  {store.name}
                </span>
              </div>
            )}
            <span className="text-xs font-semibold text-slate-500 truncate">
              {navItems.find((item) =>
                item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
              )?.label || 'Kiosco VPOS'}
            </span>
            {renderConnectionBadge(false)}
          </div>
          <ExchangeRateBar />
        </header>

        {/* Mobile Header */}
        <header className="border-b border-slate-200 bg-white lg:hidden shrink-0">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <Menu className="h-5 w-5" />
              </button>
              {store?.logo_url ? (
                <img
                  src={store.logo_url}
                  alt={store.name}
                  className="h-8 w-8 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 border border-slate-200 text-slate-500">
                  <StoreIcon className="h-4 w-4" />
                </div>
              )}
              <span className="truncate text-sm font-extrabold text-slate-900">
                {store?.name || 'Mi Comercio'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {renderConnectionBadge(true)}
              {!isPosPage && (
                <button
                  type="button"
                  onClick={() => navigate('/pos')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  Caja
                </button>
              )}
            </div>
          </div>

          {/* Mobile Compact Dual Rate Strip */}
          <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5">
            <ExchangeRateBar compact />
          </div>
        </header>

        {/* Soft Expiration / Suspension Banner */}
        {(subState.isExpired || subState.effectiveStatus === 'suspended') &&
          location.pathname !== '/suscripcion' && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2 text-xs font-semibold shrink-0 border-b ${
                subState.isPosBlocked
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-amber-100 text-amber-900 border-amber-200'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {subState.effectiveStatus === 'suspended'
                  ? 'Tu suscripción está suspendida y el registro de ventas en Caja fue bloqueado.'
                  : subState.isPosBlocked
                  ? 'Tu suscripción lleva más de 3 días vencida. Reporta tu pago para reactivar las ventas en Caja.'
                  : `Tu suscripción venció hace ${subState.daysOverdue} ${
                      subState.daysOverdue === 1 ? 'día' : 'días'
                    }. Renueva pronto para evitar interrupciones en Caja.`}
              </span>
              <button
                type="button"
                onClick={() => navigate('/suscripcion')}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  subState.isPosBlocked
                    ? 'bg-white text-rose-700 hover:bg-rose-50'
                    : 'bg-amber-800 text-white hover:bg-amber-900'
                }`}
              >
                Renovar / Reportar Pago
              </button>
            </div>
          )}

        {/* Page Container */}
        <main
          className={`flex-1 overflow-y-auto ${
            isPosPage ? 'p-3 sm:p-4' : 'p-4 sm:p-6 lg:p-8'
          }`}
        >
          <div className={isPosPage ? 'h-full' : 'mx-auto max-w-7xl'}>{children}</div>
        </main>
      </div>
    </div>
  );
}
