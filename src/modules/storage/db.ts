import type { StorageStats, StoredChatSession, StoredPageRecord } from './types';

const DB_NAME = 'pagelens_ai_db';
const DB_VERSION = 1;
const STORE_PAGES = 'pages';
const STORE_CHATS = 'chats';
const MAX_CACHED_PAGES = 30;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PAGES)) {
        const pageStore = db.createObjectStore(STORE_PAGES, { keyPath: 'url' });
        pageStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CHATS)) {
        const chatStore = db.createObjectStore(STORE_CHATS, { keyPath: 'url' });
        chatStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function normalizeUrlKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return url;
  }
}

export async function savePageRecord(record: StoredPageRecord): Promise<void> {
  try {
    const db = await openDatabase();
    const key = normalizeUrlKey(record.url);
    const tx = db.transaction(STORE_PAGES, 'readwrite');
    const store = tx.objectStore(STORE_PAGES);
    store.put({ ...record, url: key });

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Prune oldest cached pages beyond MAX_CACHED_PAGES
    const pruneTx = db.transaction(STORE_PAGES, 'readwrite');
    const pruneStore = pruneTx.objectStore(STORE_PAGES);
    const index = pruneStore.index('updatedAt');
    const allKeys: string[] = [];

    await new Promise<void>((resolve) => {
      const cursorReq = index.openCursor(null, 'prev');
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          allKeys.push(String(cursor.primaryKey));
          cursor.continue();
        } else {
          resolve();
        }
      };
      cursorReq.onerror = () => resolve();
    });

    if (allKeys.length > MAX_CACHED_PAGES) {
      for (const oldKey of allKeys.slice(MAX_CACHED_PAGES)) {
        pruneStore.delete(oldKey);
      }
    }

    db.close();
  } catch {
    // Non-fatal: operate gracefully in memory if IndexedDB is unavailable
  }
}

export async function getPageRecord(url: string): Promise<StoredPageRecord | null> {
  try {
    const db = await openDatabase();
    const key = normalizeUrlKey(url);
    const tx = db.transaction(STORE_PAGES, 'readonly');
    const req = tx.objectStore(STORE_PAGES).get(key);
    const result = await new Promise<StoredPageRecord | null>((resolve) => {
      req.onsuccess = () => resolve((req.result as StoredPageRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function saveChatSession(session: StoredChatSession): Promise<void> {
  try {
    const db = await openDatabase();
    const key = normalizeUrlKey(session.url);
    const tx = db.transaction(STORE_CHATS, 'readwrite');
    tx.objectStore(STORE_CHATS).put({ ...session, url: key });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal
  }
}

export async function getChatSession(url: string): Promise<StoredChatSession | null> {
  try {
    const db = await openDatabase();
    const key = normalizeUrlKey(url);
    const tx = db.transaction(STORE_CHATS, 'readonly');
    const req = tx.objectStore(STORE_CHATS).get(key);
    const result = await new Promise<StoredChatSession | null>((resolve) => {
      req.onsuccess = () => resolve((req.result as StoredChatSession | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteChatSession(url: string): Promise<void> {
  try {
    const db = await openDatabase();
    const key = normalizeUrlKey(url);
    const tx = db.transaction(STORE_CHATS, 'readwrite');
    tx.objectStore(STORE_CHATS).delete(key);
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Non-fatal
  }
}

export async function getStorageStats(): Promise<StorageStats> {
  try {
    const db = await openDatabase();
    const tx = db.transaction([STORE_PAGES, STORE_CHATS], 'readonly');
    const pagesReq = tx.objectStore(STORE_PAGES).count();
    const chatsReq = tx.objectStore(STORE_CHATS).getAll();

    const [cachedPages, chats] = await Promise.all([
      new Promise<number>((resolve) => {
        pagesReq.onsuccess = () => resolve(pagesReq.result);
        pagesReq.onerror = () => resolve(0);
      }),
      new Promise<StoredChatSession[]>((resolve) => {
        chatsReq.onsuccess = () => resolve((chatsReq.result as StoredChatSession[]) ?? []);
        chatsReq.onerror = () => resolve([]);
      }),
    ]);

    db.close();
    const totalMessages = chats.reduce((sum, s) => sum + s.messages.length, 0);
    return {
      cachedPages,
      savedChats: chats.length,
      totalMessages,
    };
  } catch {
    return { cachedPages: 0, savedChats: 0, totalMessages: 0 };
  }
}

export async function clearAllLocalDatabaseData(): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction([STORE_PAGES, STORE_CHATS], 'readwrite');
    tx.objectStore(STORE_PAGES).clear();
    tx.objectStore(STORE_CHATS).clear();
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Non-fatal
  }
}

