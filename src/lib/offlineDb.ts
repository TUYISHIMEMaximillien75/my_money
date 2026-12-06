import type { ExpenseDTO, PendingExpenseRecord } from '../shared/types.js';

const DB_NAME = 'my_money_offline_db';
const DB_VERSION = 1;
const STORE_PENDING = 'pending_expenses';
const STORE_CACHED = 'cached_expenses';
const STORE_META = 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PENDING)) {
        db.createObjectStore(STORE_PENDING, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CACHED)) {
        db.createObjectStore(STORE_CACHED, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });

  return dbPromise;
}

function promisifyRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function promisifyTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function addPendingExpense(record: PendingExpenseRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  tx.objectStore(STORE_PENDING).put(record);
  await promisifyTx(tx);
}

export async function updatePendingExpense(record: PendingExpenseRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  tx.objectStore(STORE_PENDING).put(record);
  await promisifyTx(tx);
}

export async function removePendingExpense(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readwrite');
  tx.objectStore(STORE_PENDING).delete(id);
  await promisifyTx(tx);
}

export async function getPendingExpenses(): Promise<PendingExpenseRecord[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_PENDING, 'readonly');
  const items = await promisifyRequest<PendingExpenseRecord[]>(
    tx.objectStore(STORE_PENDING).getAll()
  );
  return items.sort(
    (a, b) => new Date(b.createdAtLocal).getTime() - new Date(a.createdAtLocal).getTime()
  );
}

export async function mergeCachedExpenses(items: ExpenseDTO[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHED, 'readwrite');
  const store = tx.objectStore(STORE_CACHED);
  for (const item of items) {
    store.put(item);
  }
  await promisifyTx(tx);
}

export async function replaceCachedExpenses(items: ExpenseDTO[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHED, 'readwrite');
  const store = tx.objectStore(STORE_CACHED);
  store.clear();
  for (const item of items) {
    store.put(item);
  }
  await promisifyTx(tx);
}

export async function removeCachedExpense(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHED, 'readwrite');
  tx.objectStore(STORE_CACHED).delete(id);
  await promisifyTx(tx);
}

export async function getCachedExpenses(): Promise<ExpenseDTO[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_CACHED, 'readonly');
  const items = await promisifyRequest<ExpenseDTO[]>(
    tx.objectStore(STORE_CACHED).getAll()
  );
  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function setOfflineUnlockHint(expiresAtIso: string | null): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  const store = tx.objectStore(STORE_META);
  if (expiresAtIso) {
    store.put({ key: 'unlock_hint', expiresAt: expiresAtIso });
  } else {
    store.delete('unlock_hint');
  }
  await promisifyTx(tx);
}

export async function hasValidOfflineUnlockHint(): Promise<boolean> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_META, 'readonly');
    const row = await promisifyRequest<{ key: string; expiresAt: string } | undefined>(
      tx.objectStore(STORE_META).get('unlock_hint')
    );
    if (!row?.expiresAt) return false;
    return new Date(row.expiresAt).getTime() > Date.now();
  } catch {
    return false;
  }
}

export async function clearAllOfflineData(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_CACHED, STORE_META], 'readwrite');
  tx.objectStore(STORE_CACHED).clear();
  tx.objectStore(STORE_META).clear();
  await promisifyTx(tx);
}
