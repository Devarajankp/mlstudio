/**
 * Secret storage for API keys.
 *  - Windows app: encrypted by Windows itself (Electron safeStorage / DPAPI) in the app's own folder.
 *  - Browser:     encrypted with AES-256-GCM (Web Crypto). The encryption key is a NON-EXTRACTABLE CryptoKey kept in
 *                 IndexedDB, so the key text cannot be read back out of the browser by a script or copied from a disk dump.
 * Keys are never written to localStorage, never put in a URL, never logged, never uploaded anywhere
 * except as the Authorization / x-goog-api-key header of the request to the provider the person chose.
 */
import { desktop } from '../app';

const DB = 'msx-secure';
const STORE = 'kv';
const MASTER = 'master-v1';
const NAMES = ['gemini', 'groq', 'openrouter'];

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet<T>(k: string): Promise<T | undefined> {
  const db = await idb();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE).objectStore(STORE).get(k);
    q.onsuccess = () => res(q.result as T | undefined);
    q.onerror = () => rej(q.error);
  });
}
async function idbSet(k: string, v: unknown): Promise<void> {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, 'readwrite');
    if (v === undefined) t.objectStore(STORE).delete(k); else t.objectStore(STORE).put(v, k);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

async function masterKey(create: boolean): Promise<CryptoKey | null> {
  let k = await idbGet<CryptoKey>(MASTER);
  if (!k && create) {
    k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false /* not extractable */, ['encrypt', 'decrypt']);
    await idbSet(MASTER, k);
  }
  return k ?? null;
}

interface Sealed { iv: ArrayBuffer; data: ArrayBuffer }

export const validName = (n: string) => NAMES.includes(n);

/** Is there a safe place to keep keys on this device? */
export async function secureAvailable(): Promise<boolean> {
  const d = desktop();
  if (d?.secretAvailable) return d.secretAvailable();
  return typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;
}

export async function getSecret(name: string): Promise<string> {
  if (!validName(name)) return '';
  try {
    const d = desktop();
    if (d?.secretGet) return (await d.secretGet(name)) ?? '';
    const k = await masterKey(false);
    const sealed = await idbGet<Sealed>(`secret:${name}`);
    if (!k || !sealed) return '';
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.iv }, k, sealed.data);
    return new TextDecoder().decode(plain);
  } catch {
    return '';
  }
}

/** Save (or, with an empty value, erase) a key. Returns false if it could not be stored safely – then nothing is stored. */
export async function setSecret(name: string, value: string): Promise<boolean> {
  if (!validName(name)) return false;
  const v = value.trim();
  try {
    const d = desktop();
    if (d?.secretSet) return await d.secretSet(name, v);
    if (!v) { await idbSet(`secret:${name}`, undefined); return true; }
    const k = await masterKey(true);
    if (!k) return false;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(v));
    await idbSet(`secret:${name}`, { iv: iv.buffer, data } satisfies Sealed);
    return true;
  } catch {
    return false;
  }
}

/** Erase every saved key and the browser's encryption key ("Forget all keys"). */
export async function wipeSecrets(): Promise<void> {
  for (const n of NAMES) await setSecret(n, '');
  try { if (!desktop()?.secretSet) await idbSet(MASTER, undefined); } catch { /* ignore */ }
}
