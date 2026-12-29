import { z } from 'zod';
import type { Carried } from '../shared/menu';

// The next planet, on its way through the start of the page. The entry of the page in the history
// survives that, also in browsers that let the game store nothing.

const entry = z.object({
  carried: z.object({
    text: z.string(),
    game: z.string().optional(),
    newest: z.number().optional(),
  }),
});

/** Throws if the browser does not take so much text. */
export function putCarried({ text, game, newest }: Carried): void {
  history.replaceState({ carried: { text, game, newest } }, '');
}

export function readCarried(): Carried | null {
  const { data } = entry.safeParse(history.state);
  if (!data) return null;
  const { text, game, newest } = data.carried;
  return { text, game, newest };
}

export function forgetCarried(): void {
  history.replaceState(null, '');
}
