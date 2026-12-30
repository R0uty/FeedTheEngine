import { LAB } from '../data/buildings';
import { isChoosable, offeredTechnologies, type Progress } from '../data/progression';
import { TECHNOLOGIES } from '../data/technologies';
import type { LabStatus, TechnologyId } from '../shared/technology';
import { addItems, type ItemId } from '../shared/items';
import type { RuleSet } from '../shared/journey';
import { FULL } from './power';
import type { LabState, State, Statistics } from './state';

/** A Lab holds this many sets of records besides the one it works on. */
const BUFFERED_SETS = 2;

type ReadonlyLab = Readonly<LabState>;

/** The records of the set a Lab works on. They are used up only when it is done. */
export const recordsInWork = ({ work }: ReadonlyLab): readonly ItemId[] =>
  work ? TECHNOLOGIES[work.technology].cost.records : [];

/** Everything about research. It belongs to the whole game, while the Labs stand on its planets. */
export class Research {
  readonly #state: Pick<State, 'technologies' | 'research'>;
  readonly #rules: RuleSet;
  readonly #labs: () => readonly ReadonlyLab[];

  /** `labs` gives those of all planets. */
  constructor(
    state: Pick<State, 'technologies' | 'research'>,
    rules: RuleSet,
    labs: () => readonly ReadonlyLab[],
  ) {
    this.#state = state;
    this.#rules = rules;
    this.#labs = labs;
  }

  /** What all Labs work on, from the next set of records on. */
  get chosen(): TechnologyId | null {
    return this.#state.research.chosen;
  }

  /** The records that Labs ask for now. */
  get #asked(): readonly ItemId[] {
    const { chosen } = this;
    return chosen ? TECHNOLOGIES[chosen].cost.records : [];
  }

  /** How many sets nobody works on yet. */
  #left(id: TechnologyId): number {
    const inWork = this.#labs().filter(({ work }) => work?.technology === id).length;
    return TECHNOLOGIES[id].cost.sets - (this.#state.research.done[id] ?? 0) - inWork;
  }

  /** Why Labs cannot work on a technology from now on. */
  problem(id: TechnologyId, progress: Progress): 'already_known' | 'locked' | null {
    if (this.#state.technologies.includes(id)) return 'already_known';
    return isChoosable(id, progress) ? null : 'locked';
  }

  /** After `problem` found none. Uses up the credit first. */
  choose(id: TechnologyId): void {
    const { research } = this.#state;
    research.chosen = id;
    const paid = Math.min(research.credit, this.#left(id));
    if (paid <= 0) return;
    research.credit -= paid;
    this.#add(id, paid);
  }

  /** Whether a Lab takes the item, now or once it has room. */
  uses(item: ItemId): boolean {
    return this.#asked.includes(item);
  }

  /** Takes an item from a conveyor if there is room for it. */
  accept({ input }: LabState, item: ItemId): boolean {
    if (!this.uses(item) || (input[item] ?? 0) >= BUFFERED_SETS) return false;
    addItems(input, item, 1);
    return true;
  }

  /** The records that a Lab lacks for the next set. */
  missing({ input }: ReadonlyLab): ItemId[] {
    return this.#asked.filter((item) => !input[item]);
  }

  /** `work` is what the Lab gets done in this tick: 1000 at full power and normal speed. */
  step(lab: LabState, statistics: Statistics, work: number): void {
    if (!lab.enabled) return;
    if (lab.work) {
      lab.work.progress += work;
      if (lab.work.progress < LAB.ticks * FULL) return;
      for (const item of recordsInWork(lab)) addItems(statistics.consumed, item, 1);
      this.#add(lab.work.technology, 1);
      lab.work = null;
    }
    const { chosen } = this;
    if (!chosen || this.#left(chosen) <= 0 || this.missing(lab).length > 0) return;
    for (const item of this.#asked) addItems(lab.input, item, -1);
    lab.work = { technology: chosen, progress: 0 };
  }

  #add(id: TechnologyId, sets: number): void {
    const { done } = this.#state.research;
    done[id] = (done[id] ?? 0) + sets;
  }

  /** What was finished becomes known, all at once. Returns whether anything did. */
  learn(): boolean {
    const { technologies, research } = this.#state;
    const finished = offeredTechnologies(this.#rules).filter(
      (id) => (research.done[id] ?? 0) >= TECHNOLOGIES[id].cost.sets,
    );
    for (const id of finished) {
      technologies.push(id);
      research.done = Object.fromEntries(
        Object.entries(research.done).filter(([begun]) => begun !== id),
      );
      if (research.chosen === id) research.chosen = null;
    }
    return finished.length > 0;
  }

  /** Derived rather than stored, so it can never disagree with the facts. */
  status(lab: ReadonlyLab, power: number, frozen: boolean): LabStatus {
    if (!lab.enabled) return 'disabled';
    if (frozen) return 'frozen';
    if (!lab.work) {
      const { chosen } = this;
      if (!chosen) return 'no_technology';
      if (this.#left(chosen) <= 0) return 'nothing_left';
      if (this.missing(lab).length > 0) return 'no_records';
    }
    if (power === 0) return 'no_power';
    return power === FULL ? 'working' : 'low_power';
  }
}
