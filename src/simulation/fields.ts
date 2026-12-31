import { perTile } from '../data/kinds';
import type { FieldLevel } from '../shared/hud';
import type { ItemId } from '../shared/items';
import type { PlanetKind } from '../shared/planet';
import type { Field, FieldMap } from '../world/fields';
import type { PlanetState } from './state';

export type { FieldLevel } from '../shared/hud';

/** What is left in the ore fields of a planet. Only in a journey do they run out. */
export class Fields {
  readonly #map: FieldMap;
  readonly #kind: PlanetKind;
  readonly #taken: PlanetState['taken'];
  /** By index into the fields of the map, so that a tick finds its field without a search. */
  #left: number[];
  #percent: number;
  #revision: number;

  /** Keeps the books in `taken`, which is part of the state. `percent` is what `hold` sets. */
  constructor(
    map: FieldMap,
    taken: PlanetState['taken'],
    kind: PlanetKind = 'ordinary',
    percent = 100,
  ) {
    this.#map = map;
    this.#kind = kind;
    this.#taken = taken;
    this.#percent = percent;
    this.#left = this.#count();
    const keys = new Set(map.all.map(({ key }) => key));
    if (taken.some(([key]) => !keys.has(key)) || this.#left.some((left) => left < 0))
      throw new Error('More was taken than the fields held');
    this.#revision = this.#left.filter((left) => left === 0).length;
  }

  /** In whole items, as nothing less can be taken. */
  #holds({ item, tiles }: Pick<Field, 'item' | 'tiles'>): number {
    return Math.floor((tiles * perTile(this.#kind, item) * this.#percent) / 100);
  }

  #count(): number[] {
    const counts = new Map(this.#taken);
    return this.#map.all.map((field) => this.#holds(field) - (counts.get(field.key) ?? 0));
  }

  /** From now on, fields hold so many percent of what they do without technologies. */
  hold(percent: number): void {
    if (percent === this.#percent) return;
    this.#percent = percent;
    this.#left = this.#count();
    // Empty ones may have something again.
    if (this.#revision > 0) this.#revision += 1;
  }

  /** Rises when a field becomes empty, or has ore again. 0 as long as none ever was. */
  get revision(): number {
    return this.#revision;
  }

  level(x: number, y: number): FieldLevel | null {
    const index = this.#map.indexAt(x, y);
    const field = this.#map.all[index];
    if (!field) return null;
    return { item: field.item, left: this.#left[index] ?? 0, holds: this.#holds(field) };
  }

  /** Of every field of an item that is in reach, seen or not. */
  levels(item: ItemId): FieldLevel[] {
    return this.#map.all.flatMap((field, index) =>
      field.item === item && field.inReach
        ? [{ item, left: this.#left[index] ?? 0, holds: this.#holds(field) }]
        : [],
    );
  }

  isEmpty(x: number, y: number): boolean {
    return this.#left[this.#map.indexAt(x, y)] === 0;
  }

  /** Whether two tiles lie in the same field. */
  isSame(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    return this.#map.indexAt(a.x, a.y) === this.#map.indexAt(b.x, b.y);
  }

  /** Books what was extracted there, but never more than the field holds. */
  take(x: number, y: number, count: number): void {
    const index = this.#map.indexAt(x, y);
    const [field, left = 0] = [this.#map.all[index], this.#left[index]];
    const some = Math.min(count, left);
    if (!field || some <= 0) return;
    this.#left[index] = left - some;
    if (left === some) this.#revision += 1;
    const at = this.#taken.findIndex(([key]) => key >= field.key);
    const entry = this.#taken[at];
    if (entry?.[0] === field.key) entry[1] += some;
    else this.#taken.splice(at < 0 ? this.#taken.length : at, 0, [field.key, some]);
  }
}

/** What everyone outside the simulation may ask of them. */
export type FieldsView = Pick<Fields, 'level' | 'isEmpty' | 'revision'>;
