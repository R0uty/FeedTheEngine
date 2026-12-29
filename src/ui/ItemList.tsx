import { BUILDINGS } from '../data/buildings';
import { GATE } from '../data/journey';
import { ITEMS } from '../data/resources';
import type { BuildableType } from '../shared/building';
import type { ItemCount } from '../shared/hud';
import { itemEntries, type ItemCounts } from '../shared/items';

export function ItemList({ items }: { items: ItemCount[] }) {
  if (items.length === 0) return <p>Nothing</p>;
  return (
    <ul className="tabular-nums">
      {items.map(({ item, count }) => (
        <li key={item}>
          {count} {ITEMS[item].name}
        </li>
      ))}
    </ul>
  );
}

/** On one line, such as "10 Iron Plate, 5 Stone". */
export function describeItems(counts: ItemCounts): string {
  return itemEntries(counts)
    .map(([item, count]) => `${count} ${ITEMS[item].name}`)
    .join(', ');
}

/** What a building costs, and how that is paid if not from the Core. */
export const describeCost = (type: BuildableType): string =>
  type === 'gate'
    ? `${describeItems(GATE.cost)}, by conveyor`
    : describeItems(BUILDINGS[type].cost);
