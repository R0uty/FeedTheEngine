import { SaveError, serializeSave } from '../saves/saveGame';
import type { SaveRecord, SaveStore } from '../saves/saveStore';
import type { Tile } from '../shared/building';
import type { LandingProblem } from '../shared/hud';
import type { Carried, Choice } from '../shared/menu';
import { itemEntries } from '../shared/items';
import type { Ground, StarSystem } from '../shared/planet';
import {
  arrivalSlot,
  departureSlots,
  isArrival,
  isDeparture,
  LEFT_SLOTS,
  type ManualSlot,
  type SaveControls,
  type SaveInfo,
  type SaveNotice,
  type SaveProblem,
  type SavesModel,
} from '../shared/savesModel';
import { depart, placeProblem } from '../simulation/departure';
import { Simulation, type SimulationState } from '../simulation/simulation';
import { groundIn } from '../world/system';
import { openSave } from './openSave';

type Journey = NonNullable<SimulationState['journey']>;
/** A planet of a journey, and where the Engine landed on it. */
type Reached = Journey & Partial<Pick<SimulationState, 'landing'>>;

const AUTO_SLOTS = ['auto-1', 'auto-2', 'auto-3'];

interface Options {
  /** `null` if there is nowhere to save. */
  store: SaveStore | null;
  /** Shown if there is no store. */
  reason?: SaveNotice;
  /** The ground of a new game that the player did not ask for, because no save can be opened. */
  fresh: () => Ground;
  now: () => number;
  /** Tells a new game from all others. */
  newId: () => string;
  publish: (model: SavesModel) => void;
  /** Starts the page again with a save, or with the menu. */
  leave: (target: string | null) => void;
  /** Starts the page again with a game as text. Throws if the browser does not take it. */
  handOver: (game: Carried) => void;
}

/** Not a slot: the game that came with the start of the page. */
const CARRIED = 'carried';

const problemOf = (error: unknown): SaveProblem =>
  error instanceof SaveError ? error.problem : 'damaged';

/** Decides what to open, when to save, and where. */
export class SaveKeeper implements SaveControls {
  readonly #options: Options;
  #store: SaveStore | null;
  #simulation: Simulation | null = null;
  #saves: SaveInfo[] = [];
  #notice: SaveNotice | null = null;
  /** The last state that was saved or opened, as text. */
  #savedState = '';
  #told = false;
  #left = false;
  /** Which game is played. */
  #game: string | undefined;
  #hasCarriedOn = false;
  /** The order of the save that was opened. What was saved later was left by loading that one. */
  #opened = Infinity;
  /** The newest save that the page before knew of. This one may have no storage to look at. */
  #newestBefore = 0;
  /** The highest order given to a save, stored or not. The next start may recover one that failed. */
  #highestTried = 0;
  /** The highest order of a save that was deleted here. */
  #highestRemoved = 0;
  /** Slots with another planet that could not be moved out of them. Nothing may be saved there. */
  readonly #blocked = new Set<string>();
  #isKeeping = false;

  constructor(options: Options) {
    this.#options = options;
    this.#store = options.store;
  }

  /** For the menu. Starts nothing. */
  async list(): Promise<void> {
    await this.#read();
    this.#publish();
  }

  async #read(): Promise<SaveRecord[]> {
    let records: SaveRecord[] = [];
    try {
      records = (await this.#store?.list()) ?? [];
    } catch {
      this.#store = null;
    }
    // Once is enough, if the player has closed it in the menu.
    if (!this.#store && !this.#told) {
      this.#notice = this.#options.reason ?? { kind: 'unavailable' };
      this.#told = true;
    }
    this.#saves = records.map(infoWithGround);
    return records;
  }

  /**
   * What the saves say of a game that came with the start of the page. It is `over` if the same game
   * was saved after it arrived: then the browser has brought back a tab that was closed before the
   * text was cleared. Later saves of a run that the player went back on are older than the departure.
   */
  async lookUp({ text, game, newest }: Carried): Promise<'new' | 'stored' | 'over'> {
    const own = (await this.#read()).filter((record) => gameOf(record) === game);
    const isStored = own.some((record) => stateIn(record.text) === stateIn(text));
    const isOver = own.some(
      (record) =>
        newest !== undefined &&
        record.order > newest &&
        stateIn(record.text) !== stateIn(text) &&
        canOpen(record),
    );
    return isOver ? 'over' : isStored ? 'stored' : 'new';
  }

  /**
   * Opens what was chosen, or else the newest save that can be opened, or else a new game. If it fails,
   * it can be tried again. The screen for a new game says so itself.
   */
  async start(choice: Choice): Promise<Simulation> {
    try {
      return await this.#start(choice);
    } catch (error) {
      if (choice.kind !== 'new') {
        this.#notice = { kind: 'cannot_open' };
        this.#publish();
      }
      throw error;
    }
  }

  async #start(choice: Choice): Promise<Simulation> {
    if (this.#notice?.kind === 'cannot_open') this.#notice = null;
    const records = await this.#read();
    let simulation: Simulation | null = null;
    if (choice.kind !== 'new') {
      const carried = choice.kind === 'carry_on' ? [this.#recordOf(choice)] : [];
      if (choice.kind === 'carry_on') this.#newestBefore = choice.newest ?? 0;
      simulation = await this.#openBest(
        [...carried, ...inOrder(records)],
        choice.kind === 'load' ? choice.key : null,
      );
    }
    if (!simulation) {
      simulation = new Simulation(choice.kind === 'new' ? choice.ground : this.#options.fresh());
      this.#game = this.#options.newId();
    }
    this.#simulation = simulation;
    await this.#keepOthers(
      await this.#keepPlanets(records, this.#game, reachedIn(simulation.state), this.#opened),
    );
    if (this.#hasCarriedOn && !records.some(({ text }) => stateIn(text) === this.#savedState)) {
      // The page before could not save it. If this one cannot either, the player has to know.
      this.#savedState = '';
      await this.autosave();
    }
    this.#publish();
    return simulation;
  }

  /** Whether the game that was opened has just come from the planet before. */
  get hasCarriedOn(): boolean {
    return this.#hasCarriedOn;
  }

  /** As if it were a save, so that it is kept if it cannot be opened. */
  #recordOf({ text, game }: Carried): SaveRecord {
    return {
      key: CARRIED,
      order: this.#nextOrder,
      savedAt: this.#options.now(),
      tick: 0,
      stage: 0,
      game,
      ground: groundOf(text),
      problem: null,
      text,
    };
  }

  get #newest(): number {
    return Math.max(0, ...this.#saves.map(({ order }) => order));
  }

  get #nextOrder(): number {
    // Not that of a deleted save: what is newer is told by it.
    return Math.max(this.#newest, this.#newestBefore, this.#highestTried, this.#highestRemoved) + 1;
  }

  /**
   * The autosaves of this game will replace those of others, so the last one of each other game moves
   * to a place of its own.
   */
  async #keepOthers(found: readonly SaveRecord[]): Promise<void> {
    const done = new Set([this.#game]);
    let records = found;
    for (const record of inOrder(found)) {
      const game = gameOf(record);
      if (!AUTO_SLOTS.includes(record.key) || !this.#isUsable(record.key) || done.has(game))
        continue;
      done.add(game);
      records = await this.#keepPlanets(records, game, reachedBy(record.text), record.order);
      const left = LEFT_SLOTS.map((key) => this.#find(key));
      const same = left.find((save) => save && gameOf(save) === game);
      if (NOTHING_BUILT.test(record.text) || (same && same.order > record.order)) continue;
      const free = LEFT_SLOTS.find((_, i) => !left[i]);
      const oldest = left.reduce((a, b) => ((b?.order ?? 0) < (a?.order ?? 0) ? b : a));
      const place = same?.key ?? free;
      // An old autosave of a game that has lost its place must not take that of a newer one.
      if (!place && oldest && oldest.order > record.order) continue;
      const key = place ?? oldest?.key;
      if (!key || this.#blocked.has(key)) continue;
      // If the game that is played now loses its place, that may be its only save. So they swap.
      const lost = records.find((entry) => entry.key === key && gameOf(entry) === this.#game);
      const instead = lost && { ...lost, key: record.key };
      try {
        await this.#store?.move(record.key, { ...record, key, game }, instead);
        this.#saves = this.#saves.flatMap((save) => {
          if (save.key === record.key) return [{ ...save, key, game }];
          return save.key !== key ? [save] : instead ? [{ ...save, key: record.key }] : [];
        });
      } catch (error) {
        console.warn('Could not keep the last save of another game', error);
      }
    }
  }

  /**
   * Whoever loads a save of another planet plays the same game, so its autosaves would replace the
   * planet that was left. The last save of each such planet moves to a place of its own: of all that
   * come later in the journey, and of earlier ones if they were played after the save that was opened.
   * Others were left by a departure, which has a save of its own. `journey` is where the game goes on,
   * and `opened` the order of its save. Returns the records as they are then.
   */
  async #keepPlanets(
    records: readonly SaveRecord[],
    game: string | undefined,
    journey: Reached | null,
    opened: number,
  ): Promise<readonly SaveRecord[]> {
    if (!this.#store || !game || !journey) return records;
    let now = records;
    const done = new Set([planetOf(journey)]);
    for (const record of inOrder(records)) {
      const isReplaced = [...AUTO_SLOTS, ...LEFT_SLOTS].includes(record.key);
      if (!isReplaced || gameOf(record) !== game || !this.#isUsable(record.key)) continue;
      if (record.place === undefined) continue;
      if (record.place < journey.place && record.order < opened) continue;
      const there = reachedBy(record.text);
      if (!there || done.has(planetOf(there))) continue;
      const kept = records.find((entry) => {
        if (!isArrival(entry) || gameOf(entry) !== game) return false;
        const last = reachedBy(entry.text);
        return last !== null && planetOf(last) === planetOf(there);
      });
      const isNewer = !kept || kept.order < record.order;
      if (isNewer && !canOpen(record)) continue;
      done.add(planetOf(there));
      if (!isNewer) continue;
      const key = kept?.key ?? arrivalSlot(game, record.order);
      const moved = { ...record, key };
      try {
        await this.#store.move(record.key, moved);
        this.#blocked.delete(record.key);
        const others = ({ key: other }: SaveInfo) => other !== record.key && other !== key;
        now = [...now.filter(others), moved];
        this.#saves = [...this.#saves.filter(others), infoWithGround(moved)];
      } catch (error) {
        console.warn('Could not keep another planet', error);
        if (this.#blocked.has(record.key)) continue;
        this.#blocked.add(record.key);
        this.#notice ??= { kind: 'cannot_keep' };
      }
    }
    if (this.#blocked.size === 0 && this.#notice?.kind === 'cannot_keep') this.#notice = null;
    return now;
  }

  /** Once more, if that failed when the game was opened. */
  async #keepAgain(): Promise<void> {
    const journey = this.#simulation && reachedIn(this.#simulation.state);
    if (this.#blocked.size === 0 || this.#isKeeping || this.#left || !this.#store || !journey)
      return;
    this.#isKeeping = true;
    try {
      await this.#keepPlanets(await this.#store.list(), this.#game, journey, this.#opened);
      this.#publish();
    } catch (error) {
      console.warn('Could not look for other planets', error);
    } finally {
      this.#isKeeping = false;
    }
  }

  #isUsable(key: string): boolean {
    const save = this.#find(key);
    return save !== undefined && !save.problem;
  }

  async autosave(): Promise<boolean> {
    // First, as a page that is being closed waits for nothing.
    const isSaved = await this.#autosave(null, true);
    await this.#keepAgain();
    return isSaved;
  }

  #autosave(keep: string | null, onlyIfChanged: boolean): Promise<boolean> {
    return this.#write(this.#oldestAutosave(keep), onlyIfChanged);
  }

  #oldestAutosave(keep: string | null): string | undefined {
    const slots = AUTO_SLOTS.filter(
      (key) => key !== keep && !this.#find(key)?.problem && !this.#blocked.has(key),
    );
    const age = (key: string) => this.#find(key)?.order ?? 0;
    return slots.sort((a, b) => age(a) - age(b))[0];
  }

  /**
   * So that the choice to leave a planet can be undone. Each game has one such save and replaces only
   * its own. Returns whether nothing went wrong: storage that there is not cannot fail.
   */
  async saveBeforeLeaving(): Promise<boolean> {
    if (!this.#store) return true;
    const own = this.#saves.find(
      (save) => isDeparture(save) && !save.problem && gameOf(save) === this.#game,
    );
    const free = departureSlots(this.#game).find((key) => !this.#find(key));
    return this.#write(own?.key ?? free, false);
  }

  /**
   * Goes to a planet of the system once the countdown is over, and lands there, or says why the Engine
   * cannot. The game that is drawn stays as it is. If it fails, nothing is lost and it can be tried again.
   */
  async carryOn(planet: number, at: Tile): Promise<LandingProblem | null> {
    const simulation = this.#simulation;
    if (this.#left || !simulation?.isLeaving) throw new Error('There is no planet to leave');
    const next = simulation.state.journey?.system.planets[planet];
    const problem = next && placeProblem(next, at);
    if (problem) return problem;
    // From now on, nothing may save the old planet over the new one.
    this.#left = true;
    try {
      const state = depart(simulation.state, planet, at);
      const key = this.#oldestAutosave(null);
      const isSaved = await this.#keep(key, state, false);
      try {
        this.#options.handOver({
          text: serializeSave(state, this.#options.now()),
          game: this.#game,
          newest: Math.max(this.#newest, this.#newestBefore, this.#highestTried),
        });
      } catch (error) {
        if (!isSaved || !key) throw error;
        this.#options.leave(key);
      }
      return null;
    } catch (error) {
      this.#left = false;
      this.#notice = { kind: 'cannot_carry_on' };
      this.#publish();
      throw error;
    }
  }

  async save(slot: ManualSlot): Promise<void> {
    await this.#write(slot, false);
  }

  async load(key: string): Promise<void> {
    if (await this.check(key)) await this.#leaveFor(key);
  }

  async check(key: string): Promise<boolean> {
    if (!this.#store || this.#left) return false;
    let record: SaveRecord | undefined;
    try {
      record = (await this.#store.list()).find((entry) => entry.key === key);
      if (!record) return false;
      openSave(record.text);
      return true;
    } catch (error) {
      const problem = problemOf(error);
      if (record && !record.problem) await this.#setAside(record, problem);
      this.#notice = { kind: 'unreadable', problem };
      this.#publish();
      return false;
    }
  }

  async remove(key: string): Promise<void> {
    const save = this.#find(key);
    if (!this.#store || this.#left || !save) return;
    try {
      await this.#store.remove(key);
      this.#highestRemoved = Math.max(this.#highestRemoved, save.order);
      this.#saves = this.#saves.filter((other) => other.key !== key);
      // It may have been the only save of the game that is played.
      this.#savedState = '';
      this.#blocked.delete(key);
      const { kind } = this.#notice ?? {};
      if (kind === 'delete_failed' || (kind === 'cannot_keep' && this.#blocked.size === 0))
        this.#notice = null;
    } catch (error) {
      console.warn('Could not delete a save', error);
      this.#notice = { kind: 'delete_failed' };
    }
    this.#publish();
  }

  async toMenu(): Promise<void> {
    await this.#leaveFor(null);
  }

  dismissNotice(): void {
    this.#notice = null;
    this.#publish();
  }

  async #leaveFor(target: string | null): Promise<void> {
    if (this.#left) return;
    if (this.#store && !(await this.#autosave(target, target !== null))) return;
    // Leaving hides the page. An autosave then would make the game just left the newest again.
    this.#left = true;
    this.#options.leave(target);
  }

  async #openBest(records: SaveRecord[], requested: string | null): Promise<Simulation | null> {
    const candidates = records.filter(({ key, problem }) => !problem && key !== requested);
    const first = records.find(({ key }) => key === requested);
    if (first) candidates.unshift(first);

    let failed: SaveProblem | null = null;
    let isLost = false;
    let opened: SaveInfo | null = null;
    let simulation: Simulation | null = null;
    for (const record of candidates) {
      try {
        simulation = openSave(record.text);
        this.#savedState = stateIn(record.text);
        opened = infoOf(record);
        this.#game = gameOf(record);
        this.#opened = record.order;
        this.#hasCarriedOn = record.key === CARRIED;
        break;
      } catch (error) {
        const problem = problemOf(error);
        failed ??= problem;
        if (!record.problem && !(await this.#setAside(record, problem))) isLost = true;
      }
    }
    if (failed)
      this.#notice = { kind: 'fell_back', problem: failed, opened, ...(isLost && { isLost }) };
    return simulation;
  }

  /**
   * Moves a save that cannot be opened out of its slot, so that nothing overwrites it. Returns whether
   * it is kept.
   */
  async #setAside(record: SaveRecord, problem: SaveProblem): Promise<boolean> {
    const aside = { ...record, key: `kept-${record.order}-${record.key}`, problem };
    let info = infoOf(aside);
    try {
      if (!this.#store) throw new Error('No storage');
      await this.#store.move(record.key, aside);
    } catch {
      if (record.key === CARRIED) return false;
      // It stays where it is, and its slot is not used.
      info = { ...info, key: record.key };
    }
    this.#saves = [...this.#saves.filter(({ key }) => key !== record.key), info];
    return true;
  }

  /** Returns whether the current state is stored now. */
  async #write(key: string | undefined, onlyIfChanged: boolean): Promise<boolean> {
    const simulation = this.#simulation;
    if (!this.#store || !simulation || this.#left) return false;
    simulation.applyCommands();
    return this.#keep(key, simulation.state, onlyIfChanged);
  }

  /** Returns whether the state is stored now. */
  async #keep(
    key: string | undefined,
    game: SimulationState,
    onlyIfChanged: boolean,
  ): Promise<boolean> {
    const store = this.#store;
    if (!store) return false;
    const savedAt = this.#options.now();
    const text = serializeSave(game, savedAt);
    const state = stateIn(text);
    if (onlyIfChanged && state === this.#savedState) return true;

    const here = game.journey?.system.planets[game.journey.planet];
    const before = [this.#saves, this.#savedState] as const;
    try {
      if (!key) throw new Error('No free slot');
      const info: SaveInfo = {
        key,
        order: this.#nextOrder,
        savedAt,
        tick: game.tick,
        stage:
          game.planets.home.buildings.find((building) => building.type === 'engine')?.stage ?? 0,
        place: game.journey?.place,
        game: this.#game,
        at: here && { name: here.name, system: game.journey?.system.number ?? 0 },
        ground: groundOf(text),
        problem: null,
      };
      this.#highestTried = Math.max(this.#highestTried, info.order);
      // Noted before it is done, so that another save meanwhile takes another slot.
      this.#saves = [...this.#saves.filter((save) => save.key !== key), info];
      this.#savedState = state;
      await store.put({ ...info, text });
      if (this.#notice?.kind === 'save_failed') this.#notice = null;
      this.#publish();
      return true;
    } catch (error) {
      console.warn('Could not save', error);
      [this.#saves, this.#savedState] = before;
      // That one says as much, and offers the only way on.
      if (this.#notice?.kind !== 'cannot_carry_on') this.#notice = { kind: 'save_failed' };
      this.#publish();
      return false;
    }
  }

  #find(key: string): SaveInfo | undefined {
    return this.#saves.find((save) => save.key === key);
  }

  #publish(): void {
    this.#options.publish({
      saves: inOrder(this.#saves),
      notice: this.#notice,
      enabled: this.#store !== null,
    });
  }
}

const inOrder = <T extends SaveInfo>(saves: readonly T[]): T[] =>
  [...saves].sort((a, b) => b.order - a.order);

function infoOf(save: SaveInfo): SaveInfo {
  const { key, order, savedAt, tick, stage, place, game, at, ground, problem } = save;
  return { key, order, savedAt, tick, stage, place, game, at, ground, problem };
}

/** The text decides. If it is damaged, the record may still know. */
const infoWithGround = (record: SaveRecord): SaveInfo => ({
  ...infoOf(record),
  ground: groundOf(record.text) ?? record.ground,
});

/** Older saves do not say which game they belong to, so each may be one of its own. */
const gameOf = ({ game, key, order }: SaveInfo): string => game ?? `before-${key}-${order}`;

const reachedIn = ({ journey, landing }: SimulationState): Reached | null =>
  journey ? { ...journey, landing } : null;

/** Where the journey in a save has got to, without opening it. `null` if there is none that can be read. */
function reachedBy(text: string): Reached | null {
  try {
    const { state } = JSON.parse(text) as { state?: SimulationState };
    const reached = state ? reachedIn(state) : null;
    if (reached) planetOf(reached);
    return reached;
  } catch {
    return null;
  }
}

/**
 * Tells planets of a game apart, also if two departures led to the same place in the journey. Older
 * saves know neither the planet, which is the first one then, nor a landing.
 */
const planetOf = ({ place, arrived, before, planet = 0, landing = null }: Reached): string =>
  JSON.stringify([
    place,
    arrived,
    planet,
    landing && [landing.x, landing.y],
    ...[before.extracted, before.crafted, before.consumed, before.delivered].map(itemEntries),
  ]);

function canOpen({ text, problem }: SaveRecord): boolean {
  try {
    return !problem && openSave(text) !== null;
  } catch {
    return false;
  }
}

/** Only the Engine and the Core have an ID. */
const NOTHING_BUILT = /"nextId":3,/;

/**
 * Without reading all of a save, which may be large or cut off. The number is not enough to make a belt
 * again: that takes the kind of the planet, which only its system tells, and the landing.
 */
function groundOf(text: string): Ground | undefined {
  const digits = /"seed":(-?\d+)/.exec(text)?.[1];
  if (!digits) return undefined;
  const seed = Number(digits);
  const map = /"map":"(square|round|belt)"/.exec(text)?.[1];
  // Before version 6 all maps were square, and no save said so. Later ones without a map are cut off.
  if (!map)
    return Number(/"version":(\d+)/.exec(text)?.[1]) < 6 ? { seed, map: 'square' } : undefined;
  if (map !== 'belt') return { seed, map: map === 'round' ? 'round' : 'square' };
  const [, x, y] = /"landing":\{"x":(\d+),"y":(\d+)\}/.exec(text) ?? [];
  // Its planets hold no lists, so the first bracket ends them.
  const system = /"system":(\{"number":\d+,"planets":\[[^\]]*\]\})/.exec(text)?.[1];
  if (!x || !y || !system) return undefined;
  try {
    const from = JSON.parse(system) as StarSystem;
    const planet = from.planets.findIndex((entry) => entry.seed === seed);
    return groundIn(from, planet, { x: Number(x), y: Number(y) });
  } catch {
    return undefined;
  }
}

/** The part of a save that does not depend on the time of saving. */
const stateIn = (text: string): string => text.slice(text.indexOf('"state"'));
