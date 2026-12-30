import type { BuildingType } from '../shared/building';
import type { LoopName } from './synth';

/** What a working building sounds like. */
export const SOUND_OF: Partial<Record<BuildingType, LoopName>> = {
  extractor: 'drill',
  furnace: 'fire',
  assembler: 'gears',
  research_lab: 'gears',
  arc_furnace: 'arc',
  deep_extractor: 'bore',
  generator: 'turbine',
  soul_forge: 'press',
  infernal_generator: 'rotor',
  heater: 'heater',
  maw: 'maw',
  demon_forge: 'maul',
};

/** How loud a kind of machine is when `count` of them work in view, from 0 to 1. */
export function machineLevel(count: number, zoom: number): number {
  const crowd = count / (count + 2.5);
  return crowd * distance(zoom);
}

/** Quieter from far away. */
export const distance = (zoom: number) => 0.35 + 0.65 * Math.min(zoom, 1);
