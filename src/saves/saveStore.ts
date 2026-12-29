import { openDB, type DBSchema } from 'idb';
import type { SaveInfo } from '../shared/savesModel';

export interface SaveRecord extends SaveInfo {
  /** What `serializeSave` returned. */
  text: string;
}

export interface SaveStore {
  list(): Promise<SaveRecord[]>;
  put(record: SaveRecord): Promise<void>;
  remove(key: string): Promise<void>;
  /**
   * Stores the record under its own key and removes the old one, or does neither. `instead` is
   * stored in the same step.
   */
  move(from: string, record: SaveRecord, instead?: SaveRecord): Promise<void>;
}

interface Database extends DBSchema {
  saves: { key: string; value: SaveRecord };
}

/**
 * When the whole browser is closed, it does not wait for the database, but it does keep what was
 * written here. So a save made while the page is being hidden is also put here, until it is stored.
 */
const LEAVING_KEY = 'leaving-save';

function putAside(record: SaveRecord): void {
  try {
    localStorage.setItem(LEAVING_KEY, JSON.stringify(record));
  } catch {
    // Full or blocked. The database is still tried.
  }
}

function forgetAside(): void {
  try {
    localStorage.removeItem(LEAVING_KEY);
  } catch {
    // Blocked, so nothing is there.
  }
}

/** Stores what the last visit could not. */
async function recover(store: SaveStore): Promise<void> {
  const text = localStorage.getItem(LEAVING_KEY);
  if (!text) return;
  const record = JSON.parse(text) as SaveRecord;
  const newest = Math.max(0, ...(await store.list()).map(({ order }) => order));
  if (record.order > newest) await store.put(record);
  forgetAside();
}

/** Keeps the connection open, so that a save on leaving the page starts at once. */
export async function openSaveStore(): Promise<SaveStore> {
  const database = await openDB<Database>('feed-the-engine', 1, {
    upgrade: (db) => void db.createObjectStore('saves', { keyPath: 'key' }),
  });
  // A promise resolves only when the browser has written everything to disk.
  const write = () => database.transaction('saves', 'readwrite', { durability: 'strict' });
  const store: SaveStore = {
    list: () => database.getAll('saves'),
    async put(record) {
      if (document.hidden) putAside(record);
      const change = write();
      const stored = change.store.put(record);
      // Otherwise the transaction waits for this page, and is aborted if the page is closing.
      change.commit();
      await Promise.all([stored, change.done]);
      forgetAside();
    },
    async remove(key) {
      const change = write();
      await Promise.all([change.store.delete(key), change.done]);
    },
    async move(from, record, instead) {
      const change = write();
      await Promise.all([
        change.store.delete(from),
        change.store.put(record),
        instead && change.store.put(instead),
        change.done,
      ]);
    },
  };
  await recover(store).catch((error: unknown) => console.warn('Could not recover a save', error));
  return store;
}
