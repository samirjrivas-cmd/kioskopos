import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  PackageCheck,
  Receipt,
  ScanBarcode,
  Sparkles,
  Tag,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useApp } from '@/context/AppContext';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  normalizeReferralCode,
  POST_AUTH_REDIRECT_KEY,
  REFERRAL_CODE_STORAGE_KEY,
} from '@/utils/subscription';

export function AuthPage() {
  const { signIn, signUp, enterDemoMode } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register'>(() =>
    searchParams.get('ref') ? 'register' : 'login'
  );
  const [referralCode, setReferralCode] = useState<string>(() => {
    const fromUrl = searchParams.get('ref');
    if (fromUrl) {
      return normalizeReferralCode(fromUrl);
    }
    return normalizeReferralCode(localStorage.getItem(REFERRAL_CODE_STORAGE_KEY) || '');
  });
  const [sellerPortalMode, setSellerPortalMode] = useState<boolean>(
    () => searchParams.get('portal') === 'vendedores'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    const urlRef = searchParams.get('ref');
    if (urlRef) {
      const normalized = normalizeReferralCode(urlRef);
      if (normalized) {
        localStorage.setItem(REFERRAL_CODE_STORAGE_KEY, normalized);
        setReferralCode(normalized);
        setMode('register');
      }
    }

    if (searchParams.get('portal') === 'vendedores') {
      sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, '/vendedores');
      setSellerPortalMode(true);
    }
  }, [searchParams]);

  const handleEnterSellerPortalAuth = () => {
    sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, '/vendedores');
    setSellerPortalMode(true);
    setSearchParams({ portal: 'vendedores' }, { replace: true });
    toast.info('Inicia sesión o crea tu cuenta para acceder al Portal de Vendedores.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Ingresa un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (mode === 'register') {
      if (!fullName.trim()) {
        setErrorMsg('Ingresa tu nombre completo.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Las contraseñas no coinciden.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
        toast.success('¡Bienvenido de nuevo a Kiosco VPOS!');
      } else {
        const res = await signUp(email, password, fullName);
        if (res.needsEmailConfirmation) {
          setInfoMsg(
            'Cuenta creada. Revisa tu bandeja de entrada para confirmar tu correo electrónico y luego inicia sesión.'
          );
          setMode('login');
        } else {
          toast.success('¡Cuenta creada! Configuremos tu comercio.');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ocurrió un error al autenticar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInstantDemo = async () => {
    setSubmitting(true);
    try {
      await enterDemoMode();
      toast.success('Sesión Demo iniciada correctamente.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al iniciar modo demo');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left Panel: Clean Form */}
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 xl:px-24">
        {/* Top brand */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/logo.png"
              alt="Kiosco VPOS"
              className="h-9 w-9 rounded-xl object-contain bg-white p-0.5 border border-slate-200 shadow-xs shrink-0"
            />
            <div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                Kiosco <span className="text-teal-600">VPOS</span>
              </span>
              <span className="ml-2 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-700 border border-teal-200">
                SaaS B2B
              </span>
            </div>
          </div>
        </div>

        {/* Center form */}
        <div className="mx-auto w-full max-w-md py-8">
          {/* Official Centered Brand Logo */}
          <div className="mb-6 flex flex-col items-center text-center">
            <img
              src="/brand/logo.png"
              alt="Kiosco VPOS"
              className="h-32 w-32 sm:h-36 sm:w-36 rounded-3xl object-contain bg-white p-2 border border-slate-100 shadow-md"
            />
          </div>
          {sellerPortalMode && (
            <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2.5 text-xs text-indigo-800">
              <span className="inline-flex items-center gap-2 font-bold">
                <Award className="h-4 w-4 text-indigo-600 shrink-0" />
                Acceso al Portal de Vendedores (25% de comisión)
              </span>
              <button
                type="button"
                onClick={() => {
                  sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
                  setSellerPortalMode(false);
                  setSearchParams({}, { replace: true });
                }}
                className="text-[11px] font-semibold underline hover:text-indigo-950"
              >
                Salir
              </button>
            </div>
          )}

          {referralCode && !sellerPortalMode && (
            <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
              <Tag className="h-3.5 w-3.5 text-emerald-600" />
              Invitado con código: <span className="font-mono">{referralCode}</span>
            </div>
          )}

          <div className="mb-7">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {sellerPortalMode
                ? mode === 'login'
                  ? 'Portal de Vendedores'
                  : 'Crea tu cuenta de Vendedor'
                : mode === 'login'
                ? 'Inicia sesión en tu caja'
                : 'Crea tu cuenta comercial'}
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              {sellerPortalMode
                ? 'Obtén tu código de referido y cobra comisiones recurrentes por cada comercio activo.'
                : mode === 'login'
                ? 'Accede a tu inventario, ventas en tiempo real y control de fiados.'
                : 'Configura tu bodega, abasto o licorería en menos de 2 minutos.'}
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Crear Cuenta
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nombre completo
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ej. Carlos Mendoza"
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Correo electrónico
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dueño@micomercio.com"
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Confirmar contraseña
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite tu contraseña"
                  className="input-field"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full py-3 text-sm mt-2"
            >
              {submitting ? (
                <span>Procesando...</span>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Entrar al Sistema' : 'Crear Cuenta Gratis'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Demo mode & Seller Portal link */}
          <div className="mt-6 pt-6 border-t border-slate-100 space-y-3">
            {!sellerPortalMode && (
              <button
                type="button"
                onClick={handleInstantDemo}
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100/80 transition"
              >
                <Sparkles className="h-4 w-4" />
                Probar ahora en Modo Demostración Instantáneo
              </button>
            )}

            {!sellerPortalMode && (
              <button
                type="button"
                onClick={handleEnterSellerPortalAuth}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100/70 transition"
              >
                <Award className="h-4 w-4 text-emerald-600" />
                ¿Quieres vender Kiosco VPOS? Entra al Portal de Vendedores
              </button>
            )}

            <p className="text-center text-[11px] text-slate-400">
              {isSupabaseConfigured
                ? 'Conectado a Supabase PostgreSQL con aislamiento Multi-Tenant (RLS).'
                : 'Sin variables VITE_SUPABASE_URL detectadas: los registros se guardan localmente en tu navegador.'}
            </p>
          </div>
        </div>

        {/* Footer */}
        <p className="text-xs text-slate-400">
          © {new Date().getFullYear()} Kiosco VPOS · Diseñado para bodegas, abastos, licorerías y minimarkets.
        </p>
      </div>

      {/* Right Panel: Visual SaaS Benefits Showcase */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-indigo-700 via-indigo-800 to-slate-900 p-12 xl:p-16 text-white relative overflow-hidden">
        {/* Decorative blur orbs */}
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-emerald-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-medium text-indigo-100 backdrop-blur-sm border border-white/15">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            Arquitectura Multi-Comercio Segura (RLS)
          </div>

          <h2 className="mt-6 text-3xl xl:text-4xl font-extrabold leading-tight tracking-tight">
            El punto de venta ágil que impulsa tu bodega o licorería.
          </h2>
          <p className="mt-4 text-base text-indigo-200 max-w-lg leading-relaxed">
            Controla tu stock en tiempo real, calcula márgenes automáticamente, vende en moneda dual y gestiona cuentas por cobrar sin hojas de cálculo.
          </p>
        </div>

        {/* Feature Cards Grid */}
        <div className="relative z-10 grid grid-cols-2 gap-4 my-8">
          <div className="rounded-2xl bg-white/10 p-4 backdrop-blur-md border border-white/10">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-400/20 text-emerald-300 mb-3">
              <ScanBarcode className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold">Caja Ultra-Rápida</h3>
            <p className="mt-1 text-xs text-indigo-200 leading-relaxed">
              Pistola lectora USB o cámara móvil, precios al mayor automáticos y cálculo de vuelto.
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 p-4 backdrop-blur-md border border-white/10">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-400/20 text-sky-300 mb-3">
              <PackageCheck className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold">Inventario & Kardex</h3>
            <p className="mt-1 text-xs text-indigo-200 leading-relaxed">
              Precios inteligentes bidireccionales, alertas de stock bajo y trazabilidad total.
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 p-4 backdrop-blur-md border border-white/10">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400/20 text-amber-300 mb-3">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold">Control de Fiados</h3>
            <p className="mt-1 text-xs text-indigo-200 leading-relaxed">
              Límites de crédito por cliente, registro de abonos e historial transparente.
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 p-4 backdrop-blur-md border border-white/10">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-400/20 text-purple-300 mb-3">
              <Receipt className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-bold">Tickets y WhatsApp</h3>
            <p className="mt-1 text-xs text-indigo-200 leading-relaxed">
              Recibos térmicos 80mm con tu logo y envío instantáneo por WhatsApp al cliente.
            </p>
          </div>
        </div>

        {/* Bottom mini stat bar */}
        <div className="relative z-10 flex items-center justify-between rounded-2xl bg-slate-950/40 px-5 py-4 border border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-indigo-200">Ganancia Neta Automática</p>
              <p className="text-sm font-bold text-white">Venta − Costo en cada ticket</p>
            </div>
          </div>
          <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-300">
            100% Tiempo Real
          </span>
        </div>
      </div>
    </div>
  );
}
