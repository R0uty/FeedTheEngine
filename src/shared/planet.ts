/** Where the player can build. The first one is where every game starts. */
export const PLANET_IDS = ['home', 'frozen'] as const;
export type PlanetId = (typeof PLANET_IDS)[number];
