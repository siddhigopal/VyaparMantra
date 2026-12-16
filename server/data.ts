import crypto from 'node:crypto';

export interface OwnerTransactionRecord {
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

export interface OwnerInventoryRecord {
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

export interface AccountantClientRecord {
  id: string;
  accountantId: string;
  businessName: string;
  contactName: string;
  gstin: string;
  status: 'active' | 'pending' | 'inactive';
  monthlyRevenue: number;
  monthlyExpenses: number;
}

export interface AccountantInvoiceRecord {
  id: string;
  accountantId: string;
  invoiceNumber: string;
  clientName: string;
  amount: number;
  verificationStatus: 'pending' | 'verified' | 'flagged';
  gstComplete: boolean;
  date: string;
}

const globalData = globalThis as typeof globalThis & {
  __vmOwnerTx?: Map<string, OwnerTransactionRecord[]>;
  __vmOwnerInv?: Map<string, OwnerInventoryRecord[]>;
  __vmAcctClients?: Map<string, AccountantClientRecord[]>;
  __vmAcctInvoices?: Map<string, AccountantInvoiceRecord[]>;
};

const ownerTxStore: Map<string, OwnerTransactionRecord[]> = (globalData.__vmOwnerTx ??= new Map());
const ownerInvStore: Map<string, OwnerInventoryRecord[]> = (globalData.__vmOwnerInv ??= new Map());
const acctClientStore: Map<string, AccountantClientRecord[]> = (globalData.__vmAcctClients ??= new Map());
const acctInvoiceStore: Map<string, AccountantInvoiceRecord[]> = (globalData.__vmAcctInvoices ??= new Map());

export function getOwnerData(ownerId: string) {
  return {
    transactions: ownerTxStore.get(ownerId) || [],
    inventory: ownerInvStore.get(ownerId) || [],
  };
}

export function addOwnerTransaction(
  ownerId: string,
  input: Omit<OwnerTransactionRecord, 'id' | 'ownerId'>,
): OwnerTransactionRecord {
  const list = ownerTxStore.get(ownerId) || [];
  const item: OwnerTransactionRecord = {
    ...input,
    id: crypto.randomUUID(),
    ownerId,
  };
  ownerTxStore.set(ownerId, [item, ...list].slice(0, 500));
  return item;
}

export function updateOwnerTransactionStatus(
  ownerId: string,
  txId: string,
  status: 'paid' | 'pending' | 'overdue',
): OwnerTransactionRecord | null {
  const list = ownerTxStore.get(ownerId) || [];
  const target = list.find((t) => t.id === txId);
  if (!target) return null;
  target.status = status;
  return target;
}

export function addOwnerInventory(
  ownerId: string,
  input: Omit<OwnerInventoryRecord, 'id' | 'ownerId'>,
): OwnerInventoryRecord {
  const list = ownerInvStore.get(ownerId) || [];
  const item: OwnerInventoryRecord = {
    ...input,
    id: crypto.randomUUID(),
    ownerId,
  };
  ownerInvStore.set(ownerId, [item, ...list].slice(0, 500));
  return item;
}

export function getAccountantData(accountantId: string) {
  return {
    clients: acctClientStore.get(accountantId) || [],
    invoices: acctInvoiceStore.get(accountantId) || [],
  };
}

export function addAccountantClient(
  accountantId: string,
  input: Omit<AccountantClientRecord, 'id' | 'accountantId'>,
): AccountantClientRecord {
  const list = acctClientStore.get(accountantId) || [];
  const client: AccountantClientRecord = {
    ...input,
    id: crypto.randomUUID(),
    accountantId,
  };
  acctClientStore.set(accountantId, [client, ...list].slice(0, 500));
  return client;
}

export function addAccountantInvoice(
  accountantId: string,
  input: Omit<AccountantInvoiceRecord, 'id' | 'accountantId'>,
): AccountantInvoiceRecord {
  const list = acctInvoiceStore.get(accountantId) || [];
  const invoice: AccountantInvoiceRecord = {
    ...input,
    id: crypto.randomUUID(),
    accountantId,
  };
  acctInvoiceStore.set(accountantId, [invoice, ...list].slice(0, 500));
  return invoice;
}

export function updateAccountantInvoiceStatus(
  accountantId: string,
  invoiceId: string,
  verificationStatus: 'pending' | 'verified' | 'flagged',
): AccountantInvoiceRecord | null {
  const list = acctInvoiceStore.get(accountantId) || [];
  const target = list.find((inv) => inv.id === invoiceId);
  if (!target) return null;
  target.verificationStatus = verificationStatus;
  return target;
}

export function getAdminMetricsSummary() {
  let totalTransactions = 0;
  for (const list of ownerTxStore.values()) totalTransactions += list.length;
  let totalInventory = 0;
  for (const list of ownerInvStore.values()) totalInventory += list.length;
  let totalClients = 0;
  for (const list of acctClientStore.values()) totalClients += list.length;
  let totalInvoices = 0;
  for (const list of acctInvoiceStore.values()) totalInvoices += list.length;
  return {
    totalTransactions,
    totalInventory,
    totalClients,
    totalInvoices,
  };
}
