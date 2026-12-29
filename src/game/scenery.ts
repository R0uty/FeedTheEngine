import type { Look, PlanetId } from '../shared/planet';

/**
 * What a planet is drawn as. Every table of colours and pictures has an entry for each, so a new look
 * cannot be forgotten in one of them.
 */
export type Scenery = 'cinder' | 'green' | 'rime';

/** The look of a game is that of its home. The frozen planet is always the same. */
export const sceneryOf = (planet: PlanetId, look: Look): Scenery =>
  planet === 'frozen' ? 'rime' : look;

/** Whether what nothing stands on is molten, and lights what is around it. */
export const GLOWS: Readonly<Record<Scenery, boolean>> = {
  cinder: true,
  green: false,
  rime: false,
};
