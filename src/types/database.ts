export type UnitType = 'unit' | 'box' | 'kg' | 'liter';
export type MovementType = 'purchase' | 'sale' | 'loss' | 'adjustment';
export type CanonicalPaymentMethod =
  | 'efectivo_usd'
  | 'efectivo_bs'
  | 'pago_movil'
  | 'biopago'
  | 'punto_venta'
  | 'cashea'
  | 'zelle'
  | 'usdt'
  | 'credit';

export type LegacyPaymentMethod = 'cash' | 'cash_ves' | 'transfer' | 'card' | 'zelle_usdt';

export type PaymentMethod = CanonicalPaymentMethod | LegacyPaymentMethod | 'mixed';
export type SinglePaymentMethod = Exclude<PaymentMethod, 'mixed'>;
export type SaleStatus = 'completed' | 'voided';

export interface PaymentSplitLeg {
  method: SinglePaymentMethod;
  amount_usd: number;
  amount_ves: number | null;
  input_currency: 'usd' | 'local';
  rate_type?: RateType | null;
  rate?: number | null;
  cashea_downpayment_usd?: number | null;
  cashea_financed_usd?: number | null;
}
export type RateType = 'bcv' | 'usdt';
export type SubscriptionStatus =
  | 'trial_pending'
  | 'trial_active'
  | 'active'
  | 'expired'
  | 'suspended';
export type SubscriptionPlan = 'trial' | 'mensual';
export type SubscriptionPaymentType = 'trial_1bs' | 'monthly_renewal';
export type SubscriptionPaymentMethod = 'pago_movil' | 'transferencia' | 'usdt';
export type SubscriptionPaymentStatus = 'pending' | 'approved' | 'rejected';

export interface AppUser {
  id: string;
  email: string;
  full_name?: string;
}

export interface Store {
  id: string;
  owner_id: string;
  name: string;
  logo_url: string | null;
  tax_id: string;
  phone: string;
  address: string;
  currency_symbol: string;
  secondary_currency_symbol: string | null;
  exchange_rate: number | null;
  bcv_rate: number;
  usdt_rate: number;
  rates_updated_at: string | null;
  default_pos_rate_type: RateType;
  subscription_status: SubscriptionStatus;
  subscription_plan: SubscriptionPlan;
  trial_starts_at: string | null;
  subscription_expires_at: string | null;
  monthly_price_usd: number;
  seller_id?: string | null;
  referral_code_used?: string | null;
  receipt_footer: string;
  created_at: string;
}

export interface Category {
  id: string;
  store_id: string;
  name: string;
  color: string;
  created_at?: string;
}

export interface Product {
  id: string;
  store_id: string;
  category_id: string | null;
  name: string;
  barcode: string;
  unit_type: UnitType;
  image_url: string | null;
  cost_price: number;
  profit_margin: number;
  sale_price: number;
  wholesale_price: number | null;
  wholesale_min_qty: number | null;
  current_stock: number;
  min_stock: number;
  is_active: boolean;
  created_at: string;
}

export interface InventoryMovement {
  id: string;
  store_id: string;
  product_id: string;
  type: MovementType;
  quantity: number;
  previous_stock: number;
  new_stock: number;
  reason: string;
  created_at: string;
}

export interface Customer {
  id: string;
  store_id: string;
  name: string;
  phone: string;
  tax_id: string;
  credit_limit: number;
  current_debt: number;
  created_at: string;
}

export interface CustomerPayment {
  id: string;
  store_id: string;
  customer_id: string;
  amount: number;
  payment_method: 'cash' | 'transfer' | 'card';
  notes: string;
  previous_debt: number;
  new_debt: number;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  subtotal: number;
}

export interface Sale {
  id: string;
  store_id: string;
  customer_id: string | null;
  sale_number: string;
  subtotal: number;
  discount: number;
  total: number;
  payment_method: PaymentMethod;
  payment_details?: PaymentSplitLeg[] | null;
  amount_received?: number | null;
  change_amount?: number | null;
  applied_rate_type?: RateType | null;
  applied_exchange_rate?: number | null;
  local_currency_symbol?: string | null;
  local_total?: number | null;
  status: SaleStatus;
  created_at: string;
  items?: SaleItem[];
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface SubscriptionPayment {
  id: string;
  store_id: string;
  user_id: string;
  payment_type: SubscriptionPaymentType;
  payment_method: SubscriptionPaymentMethod;
  amount_ves: number;
  amount_usd: number;
  reference_number: string;
  receipt_url: string;
  status: SubscriptionPaymentStatus;
  admin_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface AdminStoreSummary {
  id: string;
  owner_id: string;
  owner_email: string;
  name: string;
  phone: string;
  tax_id: string;
  subscription_status: SubscriptionStatus;
  subscription_plan: SubscriptionPlan;
  trial_starts_at: string | null;
  subscription_expires_at: string | null;
  monthly_price_usd: number;
  created_at: string;
}

export interface AdminPaymentRecord extends SubscriptionPayment {
  store_name: string;
  owner_email: string;
  store_subscription_status: SubscriptionStatus;
  store_subscription_expires_at: string | null;
}

export type SellerCommissionStatus = 'pending' | 'paid';

export interface Seller {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  cedula_rif: string;
  bank_code: string;
  referral_code: string;
  commission_rate: number;
  is_active: boolean;
  created_at: string;
}

export interface SellerReferredStore {
  id: string;
  name: string;
  subscription_status: SubscriptionStatus;
  subscription_plan: SubscriptionPlan;
  subscription_expires_at: string | null;
  created_at: string;
}

export interface SellerCommission {
  id: string;
  seller_id: string;
  store_id: string;
  store_name: string;
  payment_id: string;
  gross_amount_usd: number;
  commission_rate: number;
  commission_amount_usd: number;
  status: SellerCommissionStatus;
  payout_reference: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface ReferralValidationResult {
  valid: boolean;
  seller_id: string | null;
  seller_name: string | null;
  referral_code: string | null;
}

export interface AdminSellerReportItem {
  id: string;
  user_id: string;
  email: string;
  full_name: string;
  phone: string;
  cedula_rif: string;
  bank_code: string;
  referral_code: string;
  commission_rate: number;
  is_active: boolean;
  created_at: string;
  referred_stores_count: number;
  active_stores_count: number;
  total_gross_usd: number;
  pending_commission_usd: number;
  paid_commission_usd: number;
  pending_commissions_count: number;
}
