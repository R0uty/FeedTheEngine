/** A function, because only naming `localStorage` already fails when site data is blocked. */
export type Place = () => Pick<Storage, 'getItem' | 'setItem'>;

/** What was stored under a key, or `null` if there is nothing or it cannot be read. */
export function readJson(place: Place, key: string): unknown {
  try {
    return JSON.parse(place().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function writeJson(place: Place, key: string, value: unknown): void {
  try {
    place().setItem(key, JSON.stringify(value));
  } catch {
    // It still holds until the page is closed.
  }
}
