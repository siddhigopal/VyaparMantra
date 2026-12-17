import crypto from 'node:crypto';
import {
  acctClientStore,
  acctInvoiceStore,
  ownerInvStore,
  ownerTxStore,
  persistStore,
  type PersistedAccountantClient,
  type PersistedAccountantInvoice,
  type PersistedOwnerInventory,
  type PersistedOwnerTransaction,
} from './store.ts';

export type OwnerTransactionRecord = PersistedOwnerTransaction;
export type OwnerInventoryRecord = PersistedOwnerInventory;
export type AccountantClientRecord = PersistedAccountantClient;
export type AccountantInvoiceRecord = PersistedAccountantInvoice;

export function getOwnerData(ownerId: string) {
  return {
    transactions: ownerTxStore.get(ownerId) || [],
    inventory: ownerInvStore.get(ownerId) || [],
  };
}

export async function addOwnerTransaction(
  ownerId: string,
  input: Omit<OwnerTransactionRecord, 'id' | 'ownerId'>,
): Promise<OwnerTransactionRecord> {
  const list = ownerTxStore.get(ownerId) || [];
  const item: OwnerTransactionRecord = {
    ...input,
    id: crypto.randomUUID(),
    ownerId,
  };
  ownerTxStore.set(ownerId, [item, ...list].slice(0, 500));
  await persistStore();
  return item;
}

export async function updateOwnerTransactionStatus(
  ownerId: string,
  txId: string,
  status: 'paid' | 'pending' | 'overdue',
): Promise<OwnerTransactionRecord | null> {
  const list = ownerTxStore.get(ownerId) || [];
  const target = list.find((t) => t.id === txId);
  if (!target) return null;
  target.status = status;
  await persistStore();
  return target;
}

export async function addOwnerInventory(
  ownerId: string,
  input: Omit<OwnerInventoryRecord, 'id' | 'ownerId'>,
): Promise<OwnerInventoryRecord> {
  const list = ownerInvStore.get(ownerId) || [];
  const item: OwnerInventoryRecord = {
    ...input,
    id: crypto.randomUUID(),
    ownerId,
  };
  ownerInvStore.set(ownerId, [item, ...list].slice(0, 500));
  await persistStore();
  return item;
}

export function getAccountantData(accountantId: string) {
  return {
    clients: acctClientStore.get(accountantId) || [],
    invoices: acctInvoiceStore.get(accountantId) || [],
  };
}

export async function addAccountantClient(
  accountantId: string,
  input: Omit<AccountantClientRecord, 'id' | 'accountantId'>,
): Promise<AccountantClientRecord> {
  const list = acctClientStore.get(accountantId) || [];
  const client: AccountantClientRecord = {
    ...input,
    id: crypto.randomUUID(),
    accountantId,
  };
  acctClientStore.set(accountantId, [client, ...list].slice(0, 500));
  await persistStore();
  return client;
}

export async function addAccountantInvoice(
  accountantId: string,
  input: Omit<AccountantInvoiceRecord, 'id' | 'accountantId'>,
): Promise<AccountantInvoiceRecord> {
  const list = acctInvoiceStore.get(accountantId) || [];
  const invoice: AccountantInvoiceRecord = {
    ...input,
    id: crypto.randomUUID(),
    accountantId,
  };
  acctInvoiceStore.set(accountantId, [invoice, ...list].slice(0, 500));
  await persistStore();
  return invoice;
}

export async function updateAccountantInvoiceStatus(
  accountantId: string,
  invoiceId: string,
  verificationStatus: 'pending' | 'verified' | 'flagged',
): Promise<AccountantInvoiceRecord | null> {
  const list = acctInvoiceStore.get(accountantId) || [];
  const target = list.find((inv) => inv.id === invoiceId);
  if (!target) return null;
  target.verificationStatus = verificationStatus;
  await persistStore();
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
