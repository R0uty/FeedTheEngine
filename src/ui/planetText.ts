import type { Ground, Look, OreKind, TerrainKind } from '../shared/planet';

export const TERRAINS: Readonly<Record<Look, Readonly<Record<TerrainKind, string>>>> = {
  cinder: {
    plains: 'Open plains',
    seas: 'Seas of lava',
    highlands: 'Rocky highlands',
    pools: 'Many pools of lava',
  },
  green: {
    plains: 'Green plains',
    seas: 'Green land between wide lakes',
    highlands: 'Mossy highlands',
    pools: 'Green land with many small lakes',
  },
};

export const ORES: Readonly<Record<OreKind, string>> = {
  even: 'ordinary ore fields',
  large: 'few but large ore fields',
  scattered: 'many small ore fields',
};

/** The old square maps have no number that a player could type in. */
export const planetName = ({ seed, map }: Ground): string =>
  map === 'round' ? `Planet ${seed}` : 'The old square map';
