import type { WorldViewOptions } from './worldSource';
import { WorldView } from './WorldView';

/** Shows the world in an element, until it is stopped. */
export function createWorldView(options: WorldViewOptions): Pick<WorldView, 'stop'> {
  return new WorldView(options);
}
