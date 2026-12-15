// ---------------------------------------------------------------------------
// A small key-value store on the device (PLT-007)
// ---------------------------------------------------------------------------
// IndexedDB, because localStorage is synchronous, small, and cleared under
// storage pressure on iOS sooner. One object store, values as structured
// clones. No library: the four calls needed here are thirty lines.
//
// Where IndexedDB is not available (the unit tests, a private window that
// refuses it), a Map stands in, and the app says nothing is kept on the
// device rather than pretending it is.
// ---------------------------------------------------------------------------

const DB_NAME = "hcos-offline";
const STORE = "kv";

let opening: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, unknown>();

function open(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  return opening;
}

// Resolves when the transaction commits, not when the request succeeds: a
// request can succeed and its transaction still abort (quota, eviction), and
// a count reported as kept on the device must be kept.
function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    if (!db) return reject(new NoDeviceStorage());
    const tx = db.transaction(STORE, mode);
    const req = f(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? req.error ?? new Error("device storage refused the write"));
  }));
}

class NoDeviceStorage extends Error {}

// The Map stands in only where there is no IndexedDB at all. A write that
// IndexedDB refuses is an error the caller must show, not something to put
// somewhere that vanishes on reload while saying it was kept.
export async function kvGet<T>(key: string): Promise<T | undefined> {
  try { return await run<T>("readonly", (s) => s.get(key) as IDBRequest<T>); } catch (err) {
    if (err instanceof NoDeviceStorage) return memory.get(key) as T | undefined;
    throw err;
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  try { await run("readwrite", (s) => s.put(value, key)); } catch (err) {
    if (err instanceof NoDeviceStorage) { memory.set(key, value); return; }
    throw err;
  }
}

export async function kvDelete(key: string): Promise<void> {
  try { await run("readwrite", (s) => s.delete(key)); } catch (err) {
    if (err instanceof NoDeviceStorage) { memory.delete(key); return; }
    throw err;
  }
}

/** Removes every key that starts with the prefix. */
export async function kvDeletePrefix(prefix: string): Promise<void> {
  try { await run("readwrite", (s) => s.delete(IDBKeyRange.bound(prefix, prefix + "\uffff"))); } catch (err) {
    if (!(err instanceof NoDeviceStorage)) throw err;
    for (const k of [...memory.keys()]) if (k.startsWith(prefix)) memory.delete(k);
  }
}

/** Whether writes survive a reload on this device. */
export async function deviceStorageAvailable(): Promise<boolean> {
  return (await open()) !== null;
}
