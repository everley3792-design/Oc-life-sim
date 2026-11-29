/**
 * 平台儲存：IndexedDB（瀏覽器與 Android WebView 皆可用，完全離線）；
 * IndexedDB 不可用時（隱私模式等）退回 localStorage；再不行就用記憶體並提示玩家。
 */
import { MemoryStorage, type SaveStorage } from '../engine/save/save';

const DB_NAME = 'elysium';
const STORE = 'saves';

class IdbStorage implements SaveStorage {
  private dbp: Promise<IDBDatabase>;
  constructor() {
    this.dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.dbp;
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  async get(k: string) { return ((await this.tx('readonly', (s) => s.get(k))) as string | undefined) ?? null; }
  async set(k: string, v: string) { await this.tx('readwrite', (s) => s.put(v, k)); }
  async remove(k: string) { await this.tx('readwrite', (s) => s.delete(k)); }
  async keys() { return (await this.tx('readonly', (s) => s.getAllKeys())).map(String); }
}

class LocalStorage implements SaveStorage {
  async get(k: string) { return localStorage.getItem(k); }
  async set(k: string, v: string) { localStorage.setItem(k, v); }
  async remove(k: string) { localStorage.removeItem(k); }
  async keys() { return Object.keys(localStorage); }
}

export async function openStorage(): Promise<{ storage: SaveStorage; kind: 'indexeddb' | 'localstorage' | 'memory' }> {
  try {
    if (typeof indexedDB !== 'undefined') {
      const s = new IdbStorage();
      await s.keys();
      return { storage: s, kind: 'indexeddb' };
    }
  } catch { /* fallthrough */ }
  try {
    localStorage.setItem('elysium:probe', '1');
    localStorage.removeItem('elysium:probe');
    return { storage: new LocalStorage(), kind: 'localstorage' };
  } catch { /* fallthrough */ }
  return { storage: new MemoryStorage(), kind: 'memory' };
}

/** 介面偏好（不屬於存檔）。 */
export interface Prefs {
  theme: 'system' | 'light' | 'dark' | 'contrast';
  fontScale: number;
  lineHeight: number;
  reveal: 'instant' | 'fade';
  autosave: boolean;
}
export const DEFAULT_PREFS: Prefs = { theme: 'system', fontScale: 1, lineHeight: 1.85, reveal: 'fade', autosave: true };

export function loadPrefs(): Prefs {
  try { return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem('elysium:prefs') ?? '{}') as Partial<Prefs>) }; }
  catch { return DEFAULT_PREFS; }
}
export function savePrefs(p: Prefs): void {
  try { localStorage.setItem('elysium:prefs', JSON.stringify(p)); } catch { /* 偏好存不了不影響遊戲 */ }
}

/** 匯出存檔：瀏覽器下載檔案；Android WebView 也支援 blob 下載。 */
export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
