export type UnitType = 'unit' | 'box' | 'kg' | 'liter';
export type MovementType = 'purchase' | 'sale' | 'loss' | 'adjustment';
export type PaymentMethod = 'cash' | 'transfer' | 'card' | 'credit';
export type SaleStatus = 'completed' | 'voided';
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
