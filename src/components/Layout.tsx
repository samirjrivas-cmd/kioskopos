import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Store as StoreIcon,
  Users,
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

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/pos', label: 'Punto de Venta', icon: ShoppingCart },
  { to: '/catalogo', label: 'Catálogo e Inventario', icon: Package },
  { to: '/ventas', label: 'Historial de Ventas', icon: Receipt },
  { to: '/clientes', label: 'Clientes y Fiados', icon: Users },
  { to: '/configuracion', label: 'Configuración', icon: Settings },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { store, user, products, isDemoMode, signOut } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const lowStockCount = products.filter(
    (p) => p.is_active && p.current_stock <= p.min_stock
  ).length;

  const isPosPage = location.pathname === '/pos';

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      {/* Dynamic Store Brand Header */}
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-4">
        {store?.logo_url ? (
          <img
            src={store.logo_url}
            alt={store.name}
            className="h-10 w-10 rounded-xl object-cover border border-slate-200 shrink-0"
          />
        ) : (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <StoreIcon className="h-5 w-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold text-slate-900">
            {store?.name || 'KioskoPOS'}
          </h1>
          <p className="truncate text-[11px] text-slate-500">
            {store?.tax_id || 'Sistema POS Comercial'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Dual currency summary badge in sidebar */}
      {(getStoreRate(store, 'bcv') > 0 || getStoreRate(store, 'usdt') > 0) && (
        <div className="mx-3 mt-3 rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-2 text-[11px] space-y-1">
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
            <span>BCV: {getLocalCurrencySymbol(store)} {formatRateNumber(getStoreRate(store, 'bcv'))}</span>
            <span className="text-emerald-700">
              USDT: {getLocalCurrencySymbol(store)} {formatRateNumber(getStoreRate(store, 'usdt'))}
            </span>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-3">
                    <Icon
                      className={`h-[18px] w-[18px] ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-600'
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
        {/* Desktop Top Header / Navbar with Dual Exchange Rate Bar */}
        <header className="hidden lg:flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-slate-500 truncate">
              {NAV_ITEMS.find((item) =>
                item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
              )?.label || 'KioskoPOS'}
            </span>
          </div>
          <ExchangeRateBar />
        </header>

        {/* Mobile Header */}
        <header className="border-b border-slate-200 bg-white lg:hidden shrink-0">
          <div className="flex items-center justify-between px-4 py-2.5">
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
                  className="h-8 w-8 rounded-lg object-cover border border-slate-200"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <StoreIcon className="h-4 w-4" />
                </div>
              )}
              <span className="truncate text-sm font-bold text-slate-900">
                {store?.name || 'KioskoPOS'}
              </span>
            </div>

            {!isPosPage && (
              <button
                type="button"
                onClick={() => navigate('/pos')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Caja POS
              </button>
            )}
          </div>

          {/* Mobile Compact Dual Rate Strip */}
          <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-1.5">
            <ExchangeRateBar compact />
          </div>
        </header>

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
