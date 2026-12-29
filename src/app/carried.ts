import { z } from 'zod';
import type { Carried } from '../shared/menu';

// The next planet, on its way through the start of the page. The entry of the page in the history
// survives that, also in browsers that let the game store nothing.

const entry = z.object({
  carried: z.object({ text: z.string(), game: z.string().optional() }),
});

/** Throws if the browser does not take so much text. */
export function putCarried({ text, game }: Carried): void {
  history.replaceState({ carried: { text, game } }, '');
}

export function readCarried(): Carried | null {
  const { data } = entry.safeParse(history.state);
  return data ? { text: data.carried.text, game: data.carried.game } : null;
}

export function forgetCarried(): void {
  history.replaceState(null, '');
}
