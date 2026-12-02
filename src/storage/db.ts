/**
 * IndexedDB 轻量封装(零依赖)
 * 琴档案存 qins 仓,比对照片存 photos 仓。
 */

import {
  DB_NAME,
  DB_VERSION,
  STORE_PHOTO,
  STORE_QIN,
  type ComparisonPhoto,
  type QinRecord,
} from '../types';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QIN)) {
        const s = db.createObjectStore(STORE_QIN, { keyPath: 'id' });
        s.createIndex('updatedAt', 'updatedAt');
      }
      if (!db.objectStoreNames.contains(STORE_PHOTO)) {
        const s = db.createObjectStore(STORE_PHOTO, { keyPath: 'id' });
        s.createIndex('qinId', 'qinId');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB 被其它标签页阻塞'));
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = run(t.objectStore(store));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const db = {
  // ---- 琴档案 ----
  async listQins(): Promise<QinRecord[]> {
    const arr = await tx<QinRecord[]>(STORE_QIN, 'readonly', (s) => s.getAll() as IDBRequest<QinRecord[]>);
    return arr.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  async getQin(id: string): Promise<QinRecord | undefined> {
    return tx<QinRecord | undefined>(STORE_QIN, 'readonly', (s) => s.get(id) as IDBRequest<QinRecord | undefined>);
  },

  async putQin(qin: QinRecord): Promise<void> {
    await tx(STORE_QIN, 'readwrite', (s) => s.put(qin));
  },

  async deleteQin(id: string): Promise<void> {
    await openDb();
    await tx(STORE_QIN, 'readwrite', (s) => s.delete(id));
    // 连带删除该琴的照片
    const photos = await this.listPhotos(id);
    for (const p of photos) {
      await tx(STORE_PHOTO, 'readwrite', (s) => s.delete(p.id));
    }
  },

  /** 复制档案(新 id,名称加"副本") */
  async duplicateQin(id: string): Promise<QinRecord | null> {
    const src = await this.getQin(id);
    if (!src) return null;
    const copy: QinRecord = {
      ...structuredClone(src),
      id: crypto.randomUUID(),
      name: src.name + ' · 副本',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await this.putQin(copy);
    return copy;
  },

  // ---- 照片 ----
  async listPhotos(qinId?: string): Promise<ComparisonPhoto[]> {
    const all = await tx<ComparisonPhoto[]>(STORE_PHOTO, 'readonly', (s) => s.getAll() as IDBRequest<ComparisonPhoto[]>);
    const filtered = qinId ? all.filter((p) => p.qinId === qinId) : all;
    return filtered.sort((a, b) => b.createdAt - a.createdAt);
  },

  async putPhoto(photo: ComparisonPhoto): Promise<void> {
    await tx(STORE_PHOTO, 'readwrite', (s) => s.put(photo));
  },

  async deletePhoto(id: string): Promise<void> {
    await tx(STORE_PHOTO, 'readwrite', (s) => s.delete(id));
  },
};
