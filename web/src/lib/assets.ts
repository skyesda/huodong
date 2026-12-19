// 本地素材存储：IndexedDB（图片 dataURL）+ 内存兜底
import { DB_NAME, DB_STORE } from './constants';

const mem = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 写入失败'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中止'));
  });
}

export async function idbPutAsset(id: string, dataUrl: string): Promise<void> {
  mem.set(id, dataUrl);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(dataUrl, id);
    await txDone(tx);
  } catch {
    /* 退化为内存缓存，保证界面仍可用 */
  }
}

export async function idbGetAsset(id: string): Promise<string | null> {
  if (mem.has(id)) return mem.get(id)!;
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(DB_STORE, 'readonly');
    const store = tx.objectStore(DB_STORE);
    const req = store.get(id);
    const val = await new Promise<string | null>((resolve) => {
      req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    if (val) mem.set(id, val);
    return val;
  } catch {
    return null;
  }
}

export async function idbDeleteAsset(id: string): Promise<void> {
  mem.delete(id);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(id);
    await txDone(tx);
  } catch {
    /* ignore */
  }
}

export async function idbCount(): Promise<number> {
  const db = await openDb();
  if (!db) return mem.size;
  try {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).count();
    return await new Promise<number>((resolve) => {
      req.onsuccess = () => resolve(Number(req.result) || 0);
      req.onerror = () => resolve(mem.size);
    });
  } catch {
    return mem.size;
  }
}

/** 估算 IndexedDB 存储占用（若浏览器支持 storage.estimate） */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      return { usage: est.usage ?? 0, quota: est.quota ?? 0 };
    }
  } catch {
    /* ignore */
  }
  return null;
}
