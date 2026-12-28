import { ITEMS } from '../data/resources';
import type { ItemCount } from '../shared/hud';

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
