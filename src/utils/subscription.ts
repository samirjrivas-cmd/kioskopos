import {
  Store,
  SubscriptionPaymentMethod,
  SubscriptionPaymentStatus,
  SubscriptionPaymentType,
  SubscriptionStatus,
} from '@/types/database';

export const DEFAULT_MONTHLY_PRICE_USD = 4;
export const REFERRAL_CODE_STORAGE_KEY = 'kioskopos_ref_code';
export const POST_AUTH_REDIRECT_KEY = 'kioskopos_post_auth_redirect';

export const VENEZUELA_BANKS = [
  { code: '0102', name: 'Banco de Venezuela' },
  { code: '0105', name: 'Banco Mercantil' },
  { code: '0108', name: 'BBVA Provincial' },
  { code: '0134', name: 'Banesco' },
  { code: '0172', name: 'Bancamiga' },
  { code: '0191', name: 'BNC (Banco Nacional de Crédito)' },
  { code: '0114', name: 'Bancaribe' },
  { code: '0115', name: 'Banco Exterior' },
  { code: '0128', name: 'Banco Caroní' },
  { code: '0138', name: 'Banco Plaza' },
  { code: '0151', name: 'BFC Banco Fondo Común' },
  { code: '0163', name: 'Banco del Tesoro' },
  { code: '0168', name: 'Bancrecer' },
  { code: '0169', name: 'R4 / Mi Banco' },
  { code: '0174', name: 'Banplus' },
  { code: '0175', name: 'Banco Bicentenario' },
  { code: '0177', name: 'BANFANB' },
] as const;

export function getBankLabel(code: string | null | undefined): string {
  const clean = (code || '').trim();
  const found = VENEZUELA_BANKS.find((b) => b.code === clean);
  return found ? `${found.name} (${found.code})` : clean || '0102';
}

export function normalizeReferralCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 20);
}

export const OFFICIAL_PAGO_MOVIL = {
  bankName: 'Banco de Venezuela',
  bankCode: '0102',
  idFormatted: 'V-16.486.647',
  idRaw: '16486647',
  phoneFormatted: '0424-8027700',
  phoneRaw: '04248027700',
  copyString: '0102 16486647 04248027700',
} as const;

export const SUBSCRIPTION_PAYMENT_TYPE_LABELS: Record<SubscriptionPaymentType, string> = {
  trial_1bs: 'Activación Prueba (1 Bs)',
  monthly_renewal: 'Renovación Mensual',
};

export const SUBSCRIPTION_PAYMENT_METHOD_LABELS: Record<SubscriptionPaymentMethod, string> = {
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia Bancaria',
  usdt: 'USDT / Binance',
};

export const SUBSCRIPTION_PAYMENT_STATUS_LABELS: Record<SubscriptionPaymentStatus, string> = {
  pending: 'En revisión',
  approved: 'Aprobado',
  rejected: 'Rechazado',
};

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  trial_pending: 'Prueba pendiente',
  trial_active: 'Prueba activa',
  active: 'Plan Activo',
  expired: 'Suscripción vencida',
  suspended: 'Cuenta suspendida',
};

export interface ComputedSubscriptionState {
  effectiveStatus: SubscriptionStatus;
  daysRemaining: number | null;
  daysOverdue: number;
  isExpired: boolean;
  isGracePeriod: boolean;
  isPosBlocked: boolean;
  badgeLabel: string;
  badgeTone: 'amber' | 'indigo' | 'emerald' | 'rose';
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const GRACE_DAYS = 3;

export function getSubscriptionState(store: Store | null): ComputedSubscriptionState {
  if (!store) {
    return {
      effectiveStatus: 'trial_pending',
      daysRemaining: null,
      daysOverdue: 0,
      isExpired: false,
      isGracePeriod: false,
      isPosBlocked: false,
      badgeLabel: 'Prueba pendiente',
      badgeTone: 'amber',
    };
  }

  const rawStatus = store.subscription_status || 'trial_pending';

  if (rawStatus === 'suspended') {
    return {
      effectiveStatus: 'suspended',
      daysRemaining: 0,
      daysOverdue: 99,
      isExpired: true,
      isGracePeriod: false,
      isPosBlocked: true,
      badgeLabel: 'Cuenta suspendida',
      badgeTone: 'rose',
    };
  }

  if (rawStatus === 'trial_pending') {
    return {
      effectiveStatus: 'trial_pending',
      daysRemaining: null,
      daysOverdue: 0,
      isExpired: false,
      isGracePeriod: false,
      isPosBlocked: false,
      badgeLabel: 'Prueba pendiente (1 Bs)',
      badgeTone: 'amber',
    };
  }

  const expiresMs = store.subscription_expires_at
    ? new Date(store.subscription_expires_at).getTime()
    : NaN;
  const nowMs = Date.now();

  if (!Number.isNaN(expiresMs)) {
    const diffMs = expiresMs - nowMs;
    if (diffMs < 0) {
      const daysOverdue = Math.ceil(Math.abs(diffMs) / MS_PER_DAY);
      const isPosBlocked = daysOverdue > GRACE_DAYS;
      return {
        effectiveStatus: 'expired',
        daysRemaining: 0,
        daysOverdue,
        isExpired: true,
        isGracePeriod: !isPosBlocked,
        isPosBlocked,
        badgeLabel: isPosBlocked
          ? 'Suscripción vencida'
          : `Vencida (${daysOverdue}d de gracia)`,
        badgeTone: 'rose',
      };
    }

    const daysRemaining = Math.max(1, Math.ceil(diffMs / MS_PER_DAY));
    if (rawStatus === 'trial_active') {
      return {
        effectiveStatus: 'trial_active',
        daysRemaining,
        daysOverdue: 0,
        isExpired: false,
        isGracePeriod: false,
        isPosBlocked: false,
        badgeLabel: `Prueba: ${daysRemaining} ${daysRemaining === 1 ? 'día' : 'días'}`,
        badgeTone: daysRemaining <= 3 ? 'amber' : 'indigo',
      };
    }

    return {
      effectiveStatus: 'active',
      daysRemaining,
      daysOverdue: 0,
      isExpired: false,
      isGracePeriod: false,
      isPosBlocked: false,
      badgeLabel: `Plan Activo (${daysRemaining}d)`,
      badgeTone: daysRemaining <= 3 ? 'amber' : 'emerald',
    };
  }

  if (rawStatus === 'expired') {
    return {
      effectiveStatus: 'expired',
      daysRemaining: 0,
      daysOverdue: GRACE_DAYS + 1,
      isExpired: true,
      isGracePeriod: false,
      isPosBlocked: true,
      badgeLabel: 'Suscripción vencida',
      badgeTone: 'rose',
    };
  }

  return {
    effectiveStatus: rawStatus,
    daysRemaining: null,
    daysOverdue: 0,
    isExpired: false,
    isGracePeriod: false,
    isPosBlocked: false,
    badgeLabel: SUBSCRIPTION_STATUS_LABELS[rawStatus],
    badgeTone: rawStatus === 'active' ? 'emerald' : 'indigo',
  };
}
