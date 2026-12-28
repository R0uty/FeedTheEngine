import { ITEMS } from '../data/resources';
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
