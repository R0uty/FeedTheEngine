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
  readonly #left: number[];
  #revision: number;

  /** Keeps the books in `taken`, which is part of the state. */
  constructor(map: FieldMap, taken: PlanetState['taken'], kind: PlanetKind = 'ordinary') {
    this.#map = map;
    this.#kind = kind;
    this.#taken = taken;
    const counts = new Map(taken);
    this.#left = map.all.map((field) => this.#holds(field) - (counts.get(field.key) ?? 0));
    const keys = new Set(map.all.map(({ key }) => key));
    if (taken.some(([key]) => !keys.has(key)) || this.#left.some((left) => left < 0))
      throw new Error('More was taken than the fields held');
    this.#revision = this.#left.filter((left) => left === 0).length;
  }

  #holds({ item, tiles }: Pick<Field, 'item' | 'tiles'>): number {
    return tiles * perTile(this.#kind, item);
  }

  /** Rises when a field becomes empty. 0 as long as none is. */
  get revision(): number {
    return this.#revision;
  }

  level(x: number, y: number): FieldLevel | null {
    const index = this.#map.indexAt(x, y);
    const field = this.#map.all[index];
    if (!field) return null;
    return { item: field.item, left: this.#left[index] ?? 0, holds: this.#holds(field) };
  }

  /** Of every field of an item, seen or not. */
  levels(item: ItemId): FieldLevel[] {
    return this.#map.all.flatMap((field, index) =>
      field.item === item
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
