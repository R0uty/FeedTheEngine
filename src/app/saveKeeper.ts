import { SaveError, serializeSave } from '../saves/saveGame';
import type { SaveRecord, SaveStore } from '../saves/saveStore';
import type {
  ManualSlot,
  SaveControls,
  SaveInfo,
  SaveNotice,
  SaveProblem,
  SavesModel,
} from '../shared/savesModel';
import { Simulation } from '../simulation/simulation';
import { openSave } from './openSave';

const AUTO_SLOTS = ['auto-1', 'auto-2', 'auto-3'];

/** Asks for a new game instead of a save. */
export const NEW_GAME = 'new';

interface Options {
  /** `null` if there is nowhere to save. */
  store: SaveStore | null;
  /** Shown if there is no store. */
  reason?: SaveNotice;
  seed: number;
  now: () => number;
  publish: (model: SavesModel) => void;
  /** Starts the page again with a save, or with `NEW_GAME`. */
  leave: (target: string) => void;
}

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
  #left = false;

  constructor(options: Options) {
    this.#options = options;
    this.#store = options.store;
  }

  /** Opens the requested save or else the newest one that can be opened. */
  async start(requested: string | null): Promise<Simulation> {
    let records: SaveRecord[] = [];
    try {
      records = (await this.#store?.list()) ?? [];
    } catch {
      this.#store = null;
    }
    if (!this.#store) this.#notice = this.#options.reason ?? { kind: 'unavailable' };
    this.#saves = records.map(infoOf);

    const simulation =
      requested === NEW_GAME ? null : await this.#openBest(inOrder(records), requested);
    this.#simulation = simulation ?? new Simulation(this.#options.seed);
    this.#publish();
    return this.#simulation;
  }

  async autosave(keep: string | null = null): Promise<boolean> {
    const slots = AUTO_SLOTS.filter((key) => key !== keep && !this.#find(key)?.problem);
    const age = (key: string) => this.#find(key)?.order ?? 0;
    const oldest = slots.sort((a, b) => age(a) - age(b))[0];
    return this.#write(oldest, true);
  }

  async save(slot: ManualSlot): Promise<void> {
    await this.#write(slot, false);
  }

  async load(key: string): Promise<void> {
    if (!this.#store || this.#left) return;
    let record: SaveRecord | undefined;
    try {
      record = (await this.#store.list()).find((entry) => entry.key === key);
      if (!record) return;
      openSave(record.text);
    } catch (error) {
      const problem = problemOf(error);
      if (record && !record.problem) await this.#setAside(record, problem);
      this.#notice = { kind: 'unreadable', problem };
      this.#publish();
      return;
    }
    await this.#leaveFor(key);
  }

  async newGame(): Promise<void> {
    await this.#leaveFor(NEW_GAME);
  }

  dismissNotice(): void {
    this.#notice = null;
    this.#publish();
  }

  async #leaveFor(target: string): Promise<void> {
    if (this.#left) return;
    if (this.#store && !(await this.autosave(target))) return;
    // Leaving hides the page. An autosave then would make the game just left the newest again.
    this.#left = true;
    this.#options.leave(target);
  }

  async #openBest(records: SaveRecord[], requested: string | null): Promise<Simulation | null> {
    const candidates = records.filter(({ key, problem }) => !problem && key !== requested);
    const first = records.find(({ key }) => key === requested);
    if (first) candidates.unshift(first);

    let failed: SaveProblem | null = null;
    let opened: SaveInfo | null = null;
    let simulation: Simulation | null = null;
    for (const record of candidates) {
      try {
        simulation = openSave(record.text);
        this.#savedState = stateIn(record.text);
        opened = infoOf(record);
        break;
      } catch (error) {
        const problem = problemOf(error);
        failed ??= problem;
        if (!record.problem) await this.#setAside(record, problem);
      }
    }
    if (failed) this.#notice = { kind: 'fell_back', problem: failed, opened };
    return simulation;
  }

  /** Moves a save that cannot be opened out of its slot, so that nothing overwrites it. */
  async #setAside(record: SaveRecord, problem: SaveProblem): Promise<void> {
    const aside = { ...record, key: `kept-${record.order}-${record.key}`, problem };
    let info = infoOf(aside);
    try {
      await this.#store?.move(record.key, aside);
    } catch {
      // It stays where it is, and its slot is not used.
      info = { ...info, key: record.key };
    }
    this.#saves = [...this.#saves.filter(({ key }) => key !== record.key), info];
  }

  /** Returns whether the current state is stored now. */
  async #write(key: string | undefined, onlyIfChanged: boolean): Promise<boolean> {
    const [store, simulation] = [this.#store, this.#simulation];
    if (!store || !simulation || this.#left) return false;
    simulation.applyCommands();
    const savedAt = this.#options.now();
    const text = serializeSave(simulation.state, savedAt);
    const state = stateIn(text);
    if (onlyIfChanged && state === this.#savedState) return true;

    const before = [this.#saves, this.#savedState] as const;
    try {
      if (!key) throw new Error('No free slot');
      const info: SaveInfo = {
        key,
        order: Math.max(0, ...this.#saves.map(({ order }) => order)) + 1,
        savedAt,
        tick: simulation.state.tick,
        stage: simulation.engineProgress.stage,
        problem: null,
      };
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
      this.#notice = { kind: 'save_failed' };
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

function infoOf({ key, order, savedAt, tick, stage, problem }: SaveInfo): SaveInfo {
  return { key, order, savedAt, tick, stage, problem };
}

/** The part of a save that does not depend on the time of saving. */
const stateIn = (text: string): string => text.slice(text.indexOf('"state"'));
