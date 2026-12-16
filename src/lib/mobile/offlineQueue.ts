import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';

export type OfflineOperationKind = 'api_call' | 'calendar_create' | 'profile_update';

export interface QueuedOperation {
  id: string;
  uid: string;
  kind: OfflineOperationKind;
  label: string;
  dedupeKey: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'syncing' | 'failed';
  attempts: number;
  error?: string;
  createdAt: number;
}

type OperationHandler = (op: QueuedOperation) => Promise<void>;

const handlers = new Map<OfflineOperationKind, OperationHandler>();
const DB_NAME = 'studyhub_offline_db';
const STORE_NAME = 'offline_queue';

function storageKeyForUser(uid: string): string {
  return `studyhub_offline_queue_${uid}`;
}

function openQueueDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'uid' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readQueue(uid: string): Promise<QueuedOperation[]> {
  const db = await openQueueDb();
  if (db) {
    try {
      const items = await new Promise<QueuedOperation[]>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const getReq = store.get(uid);
        getReq.onsuccess = () => {
          const rec = getReq.result as { uid: string; items?: QueuedOperation[] } | undefined;
          resolve(Array.isArray(rec?.items) ? rec.items : []);
        };
        getReq.onerror = () => resolve([]);
      });
      db.close();
      return items;
    } catch {
      db.close();
    }
  }
  try {
    const raw = localStorage.getItem(storageKeyForUser(uid));
    return raw ? (JSON.parse(raw) as QueuedOperation[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(uid: string, items: QueuedOperation[]): Promise<void> {
  const db = await openQueueDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put({ uid, items });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
      return;
    } catch {
      db.close();
    }
  }
  try {
    localStorage.setItem(storageKeyForUser(uid), JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function registerOfflineHandler(kind: OfflineOperationKind, handler: OperationHandler): void {
  handlers.set(kind, handler);
}

interface OfflineSyncState {
  uid: string | null;
  isOnline: boolean;
  syncing: boolean;
  items: QueuedOperation[];
  lastSyncedAt: number | null;
  setUid: (uid: string | null) => Promise<void>;
  setOnline: (online: boolean) => void;
  enqueue: (op: Omit<QueuedOperation, 'id' | 'status' | 'attempts' | 'createdAt'>) => Promise<QueuedOperation>;
  flush: () => Promise<void>;
  retryFailed: () => Promise<void>;
  discardItem: (id: string) => Promise<void>;
}

export const useOfflineSyncStore = create<OfflineSyncState>((set, get) => ({
  uid: null,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  syncing: false,
  items: [],
  lastSyncedAt: null,

  setUid: async (uid) => {
    if (!uid) {
      set({ uid: null, items: [], syncing: false });
      return;
    }
    const items = await readQueue(uid);
    const normalized = items.map((item) =>
      item.status === 'syncing' ? { ...item, status: 'pending' as const } : item,
    );
    set({ uid, items: normalized });
    if (get().isOnline && normalized.some((i) => i.status === 'pending')) {
      void get().flush();
    }
  },

  setOnline: (online) => {
    const prev = get().isOnline;
    set({ isOnline: online });
    if (!prev && online && get().uid) {
      void get().flush();
    }
  },

  enqueue: async (input) => {
    const existing = await readQueue(input.uid);
    const dup = existing.find(
      (item) => item.dedupeKey === input.dedupeKey && item.status !== 'failed',
    );
    if (dup) {
      if (get().uid === input.uid) {
        set({ items: existing });
      }
      return dup;
    }

    const nextOp: QueuedOperation = {
      ...input,
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      status: 'pending',
      attempts: 0,
      createdAt: Date.now(),
    };
    const updated = [...existing, nextOp];
    await writeQueue(input.uid, updated);
    if (get().uid === input.uid) {
      set({ items: updated });
    }
    if (get().isOnline && get().uid === input.uid) {
      void get().flush();
    }
    return nextOp;
  },

  flush: async () => {
    const { uid, isOnline, syncing } = get();
    if (!uid || !isOnline || syncing) return;

    const current = await readQueue(uid);
    const pending = current.filter((i) => i.status === 'pending');
    if (pending.length === 0) return;

    set({ syncing: true });
    let working = [...current];

    for (const op of pending) {
      const handler = handlers.get(op.kind);
      if (!handler) continue;

      working = working.map((item) =>
        item.id === op.id ? { ...item, status: 'syncing' } : item,
      );
      set({ items: working });

      try {
        await handler(op);
        working = working.filter((item) => item.id !== op.id);
        await writeQueue(uid, working);
        set({ items: working, lastSyncedAt: Date.now() });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sync failed';
        working = working.map((item) =>
          item.id === op.id
            ? {
                ...item,
                status: 'failed',
                attempts: item.attempts + 1,
                error: message,
              }
            : item,
        );
        await writeQueue(uid, working);
        set({ items: working });
      }
    }

    set({ syncing: false });
  },

  retryFailed: async () => {
    const uid = get().uid;
    if (!uid) return;
    const current = await readQueue(uid);
    const updated = current.map((item) =>
      item.status === 'failed' ? { ...item, status: 'pending' as const, error: undefined } : item,
    );
    await writeQueue(uid, updated);
    set({ items: updated });
    await get().flush();
  },

  discardItem: async (id) => {
    const uid = get().uid;
    if (!uid) return;
    const current = await readQueue(uid);
    const updated = current.filter((item) => item.id !== id);
    await writeQueue(uid, updated);
    set({ items: updated });
  },
}));

export async function initNetworkListener(): Promise<() => void> {
  const updateOnline = (connected: boolean) => {
    useOfflineSyncStore.getState().setOnline(connected);
  };

  const handleOnline = () => updateOnline(true);
  const handleOffline = () => updateOnline(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  let nativeHandle: { remove: () => Promise<void> } | null = null;
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await Network.getStatus();
      updateOnline(status.connected);
      nativeHandle = await Network.addListener('networkStatusChange', (s) => {
        updateOnline(s.connected);
      });
    } catch {
      // ignore if plugin unavailable
    }
  }

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    if (nativeHandle) {
      void nativeHandle.remove();
    }
  };
}
