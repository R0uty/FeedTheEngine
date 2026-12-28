const WAIT_MS = 2000;

/**
 * Whether this is the only open tab with the game. Two would overwrite each other's autosaves. The
 * lock is held until the page closes. After a reload, the old page may need a moment to let go.
 */
export function isOnlyTab(): Promise<boolean> {
  // Missing on pages without HTTPS.
  const locks = navigator.locks as LockManager | undefined;
  if (!locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    locks
      .request('feed-the-engine', { signal: AbortSignal.timeout(WAIT_MS) }, () => {
        resolve(true);
        return new Promise(() => {});
      })
      .catch((error: unknown) => {
        // Any other error means that the browser has no locks to offer, as when site data is blocked.
        const timedOut = error instanceof DOMException && /Timeout|Abort/.test(error.name);
        resolve(!timedOut);
      });
  });
}
