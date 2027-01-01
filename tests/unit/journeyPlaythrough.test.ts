import { expect, test } from 'vitest';
import { GATE } from '../../src/data/journey';
import { perTile } from '../../src/data/kinds';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { nextNumber } from '../../src/world/system';
import { FIFTH } from '../../src/simulation/guide';
import { Simulation } from '../../src/simulation/simulation';
import { FieldMap } from '../../src/world/fields';
import { play, TICKS_PER_MINUTE, whatIsStuck } from '../play';
import { BARROW, THROUGH_THE_GATE, TO_THE_GATE } from '../playthrough';
import { arriveOnRound, engineOf, expectAccountsToBalance, hash, SEED, ticks } from './factory';

/**
 * Five seconds of game time for each press of the mouse. That is an assumption, nobody was timed, and
 * the lower bound of 60 minutes below rests on it.
 */
const PAUSE = 100;

const inMinutes = (ticks: number) => (ticks / TICKS_PER_MINUTE).toFixed(1);

/** Notes when something happens for the first time on a planet. */
class Watched extends Simulation {
  readonly log: string[];
  /** In ticks since the arrival. */
  readonly #when: Map<string, number>;
  #stage = 0;
  /** When the stage that is being fed began, in ticks since the start of the game. */
  #since = 0;

  /** With `before`, the notes go on. */
  constructor(game: ConstructorParameters<typeof Simulation>[0], before?: Watched) {
    super(game);
    this.log = before?.log ?? [];
    this.#when = before ? before.#when : new Map<string, number>();
  }

  override tick(): void {
    super.tick();
    this.#watch();
  }

  when(what: string): number {
    const tick = this.#when.get(what);
    if (tick === undefined) throw new Error(`Never happened: ${what}`);
    return tick / TICKS_PER_MINUTE;
  }

  #note(planet: string, what: string, more: () => string = () => ''): void {
    const key = `${planet}: ${what}`;
    if (this.#when.has(key)) return;
    const { tick, journey } = this.state;
    const here = tick - (journey?.arrived ?? 0);
    this.#when.set(key, here);
    this.log.push(`${inMinutes(tick)} min (${inMinutes(here)} on the planet): ${key}${more()}`);
  }

  #watch(): void {
    const { progress, state, world, ground } = this;
    const planet = progress.place === 0 ? 'Cinder' : 'Barrow';
    const stock = () => `, the Core holds ${JSON.stringify(this.stock)}`;
    if (!this.#when.has(`${planet}: arrived`)) {
      this.#note(planet, 'arrived', stock);
      [this.#stage, this.#since] = [progress.stage, state.tick];
    }
    if (progress.stage !== this.#stage) {
      const took = inMinutes(state.tick - this.#since);
      [this.#stage, this.#since] = [progress.stage, state.tick];
      this.#note(planet, `stage ${progress.stage} complete`, () => ` in ${took} min${stock()}`);
    }
    // The rest only once a second, as it looks at everything.
    if (state.tick % 20 > 0) return;
    const taken = new Map(state.planets.home.taken);
    for (const { key, item, tiles } of new FieldMap(world).all) {
      const holds = tiles * perTile(world.kind, item);
      const left = holds - (taken.get(key) ?? 0);
      const field = `${item} at ${key % world.grid.width}, ${Math.floor(key / world.grid.width)}`;
      if (FIFTH * left < holds) this.#note(planet, `${field} runs low`);
      if (left === 0) this.#note(planet, `${field} is empty`);
    }
    for (const building of state.planets.home.buildings) {
      if ('recipeId' in building && ground.percentFor(building) < 100)
        this.#note(planet, 'corruption slows a machine', () => ` (${building.type})`);
      const inspection = building.type === 'gate' ? this.inspect(building.id) : null;
      if (inspection?.kind !== 'gate') continue;
      this.#note(planet, 'Gate placed');
      const { problem } = this.departure;
      if (problem === 'no_gate') continue;
      this.#note(planet, 'Gate built up', stock);
      if (problem === null) this.#note(planet, 'kit in the Core');
      for (const count of [250, 500, 750, GATE.cargo])
        if (inspection.count >= count)
          this.#note(planet, `cargo ${count}`, () => ` ${JSON.stringify(inspection.cargo)}`);
    }
  }
}

test('a player strips Cinder, leaves and completes stage 7', () => {
  let simulation = new Watched({ seed: SEED, map: 'square', rules: 'journey' });
  const { log } = simulation;
  const report = (text: string) => log.push(text);
  try {
    play(simulation, report, [...TO_THE_GATE, ...THROUGH_THE_GATE], PAUSE, 6);
    simulation = new Watched(arriveOnRound(simulation, 1), simulation);
    play(simulation, report, BARROW, PAUSE, 7);
  } catch (error) {
    throw new Error([...log, String(error), ...whatIsStuck(simulation)].join('\n'), {
      cause: error,
    });
  }
  console.info(log.join('\n'));
  expectAccountsToBalance(simulation);

  // Cinder ran out on the way, which is why there is a second field of iron and of copper.
  const low = simulation.when('Cinder: iron_ore at 130, 105 runs low');
  expect(low).toBeGreaterThan(simulation.when('Cinder: stage 2 complete'));
  expect(low).toBeLessThan(simulation.when('Cinder: stage 5 complete'));
  const { journey, seed } = simulation.state;
  const minutes = (journey?.left?.ticks ?? 0) / TICKS_PER_MINUTE;
  expect(minutes).toBeGreaterThan(60);
  expect(minutes).toBeLessThan(100);

  const cargo = Object.values(journey?.left?.cargo ?? {}).reduce((sum, count) => sum + count, 0);
  expect(cargo).toBe(GATE.cargo);
  expect(journey).toMatchObject({ place: 1, countdown: null });
  expect(seed).toBe(nextNumber(SEED));
  expect(engineOf(simulation)).toMatchObject({ from: 6, stage: 7 });

  // The new factory survives saving, and plays on in the same way.
  const loaded = new Simulation(parseSave(serializeSave(simulation.state, 0)).state);
  expect(loaded.state).toEqual(simulation.state);
  for (let i = 0; i < 5; i++) {
    ticks(simulation, 240);
    ticks(loaded, 240);
    expect(hash(loaded)).toBe(hash(simulation));
  }
  expectAccountsToBalance(simulation);
}, 120_000);
