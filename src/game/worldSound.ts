import { BREAKS, type FarewellPicture } from './farewell';
import { engineLevel } from './look';
import type { LoopLevels } from './sound';
import { distance, machineLevel } from './soundMix';
import type { LoopName } from './synth';
import type { WorldViewOptions } from './worldSource';

/** What can be heard of the ground in view. */
export interface Heard {
  /** How many working machines make each sound. */
  readonly machines: ReadonlyMap<LoopName, number>;
  readonly engine: boolean;
}

export const NOTHING_HEARD: Heard = { machines: new Map(), engine: false };

/** The sounds that go on for as long as something works. */
export class WorldSound {
  readonly #options: Pick<WorldViewOptions, 'source' | 'sound'>;
  #isBroken = false;

  constructor(options: Pick<WorldViewOptions, 'source' | 'sound'>) {
    this.#options = options;
  }

  /** The sound of everything that works in view. A pause silences it. */
  hum(isRunning: boolean, { machines, engine }: Heard, zoom: number): void {
    const { sound, source } = this.#options;
    const levels: LoopLevels = {};
    if (isRunning) {
      levels.wind = 0.35;
      for (const [loop, count] of machines) levels[loop] = 0.55 * machineLevel(count, zoom);
      // Felt everywhere, but strongest close by.
      const elsewhere = source.id === 'home' ? 0.2 : 0;
      const level = engineLevel(source.engineProgress);
      levels[`engine-${level}` as LoopName] =
        (engine ? distance(zoom) : elsewhere) * Math.min(0.35 + 0.1 * level, 1);
    }
    sound.setLoops(levels);
  }

  /** The Engine gets louder until the planet breaks, and then there is nothing left to hear. */
  farewell({ crack }: FarewellPicture): void {
    const { sound, source } = this.#options;
    const isBroken = crack >= BREAKS;
    if (isBroken && !this.#isBroken) sound.play('rupture');
    this.#isBroken = isBroken;
    const engine = `engine-${engineLevel(source.engineProgress)}` as LoopName;
    sound.setLoops(isBroken ? {} : { [engine]: 0.4 + 0.6 * (crack / BREAKS) });
  }
}
