export type UnitType = 'unit' | 'box' | 'kg' | 'liter';
export type MovementType = 'purchase' | 'sale' | 'loss' | 'adjustment';
export type PaymentMethod = 'cash' | 'transfer' | 'card' | 'credit';
export type SaleStatus = 'completed' | 'voided';
export type RateType = 'bcv' | 'usdt';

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
