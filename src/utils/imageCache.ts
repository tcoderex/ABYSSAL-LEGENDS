const DB_NAME = 'abyssal_legends_art_db';
const DB_VERSION = 1;
const STORE_NAME = 'art_assets';

function openArtDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const LOCAL_ART_FALLBACK_KEY = 'abyssal_legends_art_cache_v1';

function readLocalFallback(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LOCAL_ART_FALLBACK_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeLocalFallback(next: Record<string, string>): void {
  try {
    localStorage.setItem(LOCAL_ART_FALLBACK_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota exceeded when large images are stored in IndexedDB
  }
}

export async function getCachedArt(key: string): Promise<string | null> {
  try {
    const db = await openArtDb();
    const idbVal = await new Promise<string | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => resolve(null);
    });
    if (idbVal) return idbVal;
  } catch {
    // Fall back to localStorage below
  }
  const local = readLocalFallback();
  return typeof local[key] === 'string' ? local[key] : null;
}

export async function setCachedArt(key: string, dataUrl: string): Promise<void> {
  const local = readLocalFallback();
  local[key] = dataUrl;
  writeLocalFallback(local);
  try {
    const db = await openArtDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore IndexedDB errors when localStorage holds fallback
  }
}

export async function removeCachedArt(key: string): Promise<void> {
  const local = readLocalFallback();
  if (key in local) {
    delete local[key];
    writeLocalFallback(local);
  }
  try {
    const db = await openArtDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export async function getAllCachedArt(): Promise<Record<string, string>> {
  const local = readLocalFallback();
  try {
    const db = await openArtDb();
    const idbMap = await new Promise<Record<string, string>>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const result: Record<string, string> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            result[cursor.key] = cursor.value;
          }
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      cursorReq.onerror = () => resolve({});
    });
    return { ...local, ...idbMap };
  } catch {
    return local;
  }
}

export async function requestGeneratedArt(
  prompt: string,
  aspectRatio: '1:1' | '16:9' | '3:4' = '1:1'
): Promise<string> {
  const res = await fetch('/api/generate-art', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, aspectRatio }),
  });

  const data = (await res.json()) as { imageDataUrl?: string; error?: string };
  if (!res.ok || !data.imageDataUrl) {
    throw new Error(data.error || 'Failed to generate AI artwork.');
  }
  return data.imageDataUrl;
}
