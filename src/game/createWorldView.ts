import type { WorldViewOptions } from './worldSource';
import { WorldView } from './WorldView';

/** Shows the world in an element, for as long as the page is open. */
export function createWorldView(options: WorldViewOptions): void {
  new WorldView(options);
}
