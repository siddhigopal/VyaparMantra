export type DateRangeFilter = '7D' | '30D' | '3M' | '1Y';

export type OwnerNavSection =
  | 'dashboard'
  | 'inventory'
  | 'sales'
  | 'purchases'
  | 'expenses'
  | 'customers'
  | 'udhaar'
  | 'reports'
  | 'ai'
  | 'settings';

export type AccountantNavSection =
  | 'dashboard'
  | 'clients'
  | 'invoices'
  | 'verification'
  | 'bookkeeping'
  | 'reports'
  | 'ai'
  | 'settings';

export interface OwnerTransaction {
  id: string;
  ownerId: string;
  type: 'sale' | 'expense' | 'purchase' | 'udhaar';
  title: string;
  partyName: string;
  category: string;
  amount: number;
  status: 'paid' | 'pending' | 'overdue';
  date: string;
}

export interface OwnerInventoryItem {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  quantity: number;
  reorderLevel: number;
  unitPrice: number;
  unitsSold: number;
  growthPct: number;
  imageKey: string;
}

export interface AccountantClient {
  id: string;
  accountantId: string;
  businessName: string;
  contactName: string;
  gstin: string;
  status: 'active' | 'pending' | 'inactive';
  monthlyRevenue: number;
  monthlyExpenses: number;
}

export interface AccountantInvoice {
  id: string;
  accountantId: string;
  invoiceNumber: string;
  clientName: string;
  amount: number;
  verificationStatus: 'pending' | 'verified' | 'flagged';
  gstComplete: boolean;
  date: string;
}

export interface DashboardNotification {
  id: string;
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
  timeLabel: string;
  read: boolean;
}
