export interface StationSessionDto {
  customer: string;
  tier: string;
  mode: string;
  startedAt: string;
  purchased: number;
  elapsed: number;
  remaining: number | null;
  amount: number;
  paused: boolean;
}

export interface StationDto {
  id: number;
  name: string;
  stationType: 'PC' | 'Console' | string;
  ip: string;
  macAddress: string;
  online: boolean;
  status: 'Available' | 'Occupied' | 'Paused' | 'Offline' | string;
  activeApp: string | null;
  activeTitle: string | null;
  session: StationSessionDto | null;
}

export interface TicketDto {
  id: number;
  code: string;
  minutes: number;
  amountInr: number;
  paymentMethod: string;
  status: 'Unused' | 'Redeemed' | 'Expired' | string;
  createdAt: string;
  redeemedAt: string | null;
  voidedAt: string | null;
  redeemedByStationId: number | null;
  stationName: string | null;
}

export interface OrderDto {
  id: number;
  stationName: string;
  stationId: number | null;
  customer: string;
  itemsJson: string;
  total: number;
  paymentMethod: string;
  status: 'Pending' | 'Delivered' | 'Cancelled' | string;
  note: string;
  createdAt: string;
  updatedAt: string | null;
}

export interface PaymentBreakdown {
  cash: number;
  upi: number;
  wallet: number;
  total: number;
}

export interface VoidedTxnDto {
  kind: string;
  reference: string;
  customer: string;
  amount: number;
  paymentMethod: string;
  at: string;
}

export interface ShiftSummaryDto {
  from: string;
  to: string;
  topUps: PaymentBreakdown;
  ticketSales: PaymentBreakdown;
  posSales: PaymentBreakdown;
  deskOrders: PaymentBreakdown;
  totals: PaymentBreakdown;
  cashPlusUpiTotal: number;
  pendingOrdersCount: number;
  pendingOrdersTotal: number;
  voidedCount: number;
  voidedTotal: number;
  voidedBreakdown: PaymentBreakdown;
  voidedTransactions: VoidedTxnDto[];
}

export interface SummaryDto {
  totalTransactions: number;
  members: number;
  walkIn: number;
  memberSessions: number;
  rentalIncome: number;
  topUpTotal: number;
  salesRevenue: number;
  restockCost: number;
  inventoryItems: number;
  lowStock: number;
  series: { date: string; amount: number }[];
}

export interface ProductDto {
  id: number;
  name: string;
  category: string;
  price: number;
  stock: number;
  reorderLevel: number;
  active: boolean;
}

export interface SupplierDto {
  id: number;
  name: string;
  phone: string;
}

export interface UserDto {
  username: string;
  fullName: string;
  tier: string;
  wallet: number;
}

export interface PricingRuleDto {
  id: number;
  tier: string;
  minutes: number;
  price: number;
}

export interface BillingRow {
  id: number;
  pc: string;
  customer: string;
  tier: string;
  mode: string;
  active: boolean;
  minutes: number;
  amount: number;
  at: string;
}

export interface SaleRow {
  id: number;
  at: string;
  customer: string;
  payment: string;
  paymentMethod: string;
  total: number;
  items: string;
}

export interface ActivityRow {
  pc: string;
  customer: string;
  app: string;
  title: string;
  at: string | null;
}

export interface ChatMsgDto {
  id: number;
  pc: string;
  fromStaff: boolean;
  text: string;
  at: string;
}

export interface BackupSnapshotDto {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

export type PageId =
  | 'floormap'
  | 'dashboard'
  | 'orders'
  | 'tickets'
  | 'shift'
  | 'pricing'
  | 'billings'
  | 'users'
  | 'pos'
  | 'inventory'
  | 'suppliers'
  | 'sales'
  | 'activity'
  | 'chat'
  | 'remote'
  | 'wallpaper';
