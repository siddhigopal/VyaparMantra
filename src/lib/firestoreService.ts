import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { UserRole } from '../types/auth';
import type {
  AccountantClient,
  AccountantInvoice,
  OwnerInventoryItem,
  OwnerTransaction,
} from '../types/dashboard';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function ensureFirestoreUserProfile(params: {
  uid: string;
  email: string;
  fullName: string;
  businessName: string;
  role: UserRole;
}): Promise<UserRole> {
  const path = `users/${params.uid}`;
  try {
    const ref = doc(db, 'users', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as { role?: UserRole };
      return data.role || params.role;
    }

    const safeRole: UserRole =
      params.role === 'admin' && params.email.toLowerCase() !== 'siddhigopal53@gmail.com'
        ? 'owner'
        : params.role;

    await setDoc(ref, {
      uid: params.uid,
      fullName: params.fullName.slice(0, 80),
      businessName: params.businessName.slice(0, 120),
      email: params.email.slice(0, 120),
      role: safeRole,
      createdAt: serverTimestamp(),
    });
    return safeRole;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchOwnerFirestoreData(ownerId: string): Promise<{
  transactions: OwnerTransaction[];
  inventory: OwnerInventoryItem[];
}> {
  const txPath = `businesses/${ownerId}/transactions`;
  const invPath = `businesses/${ownerId}/inventory`;

  let transactions: OwnerTransaction[] = [];
  let inventory: OwnerInventoryItem[] = [];

  try {
    const txQuery = query(
      collection(db, txPath),
      where('ownerId', '==', ownerId),
      limit(100),
    );
    const txSnap = await getDocs(txQuery);
    transactions = txSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OwnerTransaction, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, txPath);
  }

  try {
    const invQuery = query(
      collection(db, invPath),
      where('ownerId', '==', ownerId),
      limit(100),
    );
    const invSnap = await getDocs(invQuery);
    inventory = invSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OwnerInventoryItem, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, invPath);
  }

  return { transactions, inventory };
}

export async function createOwnerFirestoreTransaction(
  ownerId: string,
  tx: Omit<OwnerTransaction, 'id' | 'ownerId'>,
): Promise<OwnerTransaction> {
  const id = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `businesses/${ownerId}/transactions/${id}`;
  try {
    await setDoc(doc(db, 'businesses', ownerId, 'transactions', id), {
      ownerId,
      type: tx.type,
      title: tx.title.slice(0, 120),
      partyName: tx.partyName.slice(0, 100),
      category: tx.category.slice(0, 50),
      amount: tx.amount,
      status: tx.status,
      date: tx.date,
      createdAt: serverTimestamp(),
    });
    return { id, ownerId, ...tx };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createOwnerFirestoreInventory(
  ownerId: string,
  item: Omit<OwnerInventoryItem, 'id' | 'ownerId'>,
): Promise<OwnerInventoryItem> {
  const id = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `businesses/${ownerId}/inventory/${id}`;
  try {
    await setDoc(doc(db, 'businesses', ownerId, 'inventory', id), {
      ownerId,
      name: item.name.slice(0, 100),
      sku: item.sku.slice(0, 40),
      quantity: item.quantity,
      reorderLevel: item.reorderLevel,
      unitPrice: item.unitPrice,
      unitsSold: item.unitsSold,
      growthPct: item.growthPct,
      imageKey: item.imageKey.slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    return { id, ownerId, ...item };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAccountantFirestoreData(accountantId: string): Promise<{
  clients: AccountantClient[];
  invoices: AccountantInvoice[];
}> {
  const clientsPath = `accountants/${accountantId}/clients`;
  const invoicesPath = `accountants/${accountantId}/invoices`;

  let clients: AccountantClient[] = [];
  let invoices: AccountantInvoice[] = [];

  try {
    const cSnap = await getDocs(
      query(collection(db, clientsPath), where('accountantId', '==', accountantId), limit(100)),
    );
    clients = cSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AccountantClient, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, clientsPath);
  }

  try {
    const iSnap = await getDocs(
      query(collection(db, invoicesPath), where('accountantId', '==', accountantId), limit(100)),
    );
    invoices = iSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AccountantInvoice, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, invoicesPath);
  }

  return { clients, invoices };
}

export async function createAccountantFirestoreClient(
  accountantId: string,
  client: Omit<AccountantClient, 'id' | 'accountantId'>,
): Promise<AccountantClient> {
  const id = `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `accountants/${accountantId}/clients/${id}`;
  try {
    await setDoc(doc(db, 'accountants', accountantId, 'clients', id), {
      accountantId,
      businessName: client.businessName.slice(0, 120),
      contactName: client.contactName.slice(0, 80),
      gstin: client.gstin.slice(0, 15),
      status: client.status,
      monthlyRevenue: client.monthlyRevenue,
      monthlyExpenses: client.monthlyExpenses,
      createdAt: serverTimestamp(),
    });
    return { id, accountantId, ...client };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createAccountantFirestoreInvoice(
  accountantId: string,
  inv: Omit<AccountantInvoice, 'id' | 'accountantId'>,
): Promise<AccountantInvoice> {
  const id = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `accountants/${accountantId}/invoices/${id}`;
  try {
    await setDoc(doc(db, 'accountants', accountantId, 'invoices', id), {
      accountantId,
      invoiceNumber: inv.invoiceNumber.slice(0, 40),
      clientName: inv.clientName.slice(0, 120),
      amount: inv.amount,
      verificationStatus: inv.verificationStatus,
      gstComplete: inv.gstComplete,
      date: inv.date,
      createdAt: serverTimestamp(),
    });
    return { id, accountantId, ...inv };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccountantFirestoreInvoiceStatus(
  accountantId: string,
  invoiceId: string,
  verificationStatus: 'pending' | 'verified' | 'flagged',
): Promise<void> {
  const path = `accountants/${accountantId}/invoices/${invoiceId}`;
  try {
    await updateDoc(doc(db, 'accountants', accountantId, 'invoices', invoiceId), {
      verificationStatus,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
