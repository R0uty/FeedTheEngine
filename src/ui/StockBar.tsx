import { useState } from 'react';
import { ITEMS } from '../data/resources';
import { ITEM_IDS } from '../shared/items';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { Sprite } from './Sprite';

/** What the Core holds, with production over the last minute on demand. */
export function StockBar() {
  const stock = useHudStore((hud) => hud.stock);
  const [open, setOpen] = useState(false);

  return (
    <div
      role="region"
      aria-label="The Core's stock"
      className="pointer-events-auto relative flex min-h-6 flex-wrap items-center gap-x-4 border-b border-bronze/50 bg-iron/95 px-3 whitespace-nowrap tabular-nums"
      data-hud
    >
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        Production
      </Button>
      {stock.map(({ item, count }) => (
        <span key={item} className="flex items-center gap-1">
          <Sprite name={`item-${item}`} size={1} />
          <span className="text-bone/70">{ITEMS[item].name}</span> {count}
        </span>
      ))}
      {open && <Production />}
    </div>
  );
}

function Production() {
  const stock = useHudStore((hud) => hud.stock);
  const rates = useHudStore((hud) => hud.rates);
  const rows = ITEM_IDS.map((item) => ({
    item,
    inCore: stock.find((entry) => entry.item === item)?.count ?? 0,
    produced: rates.find((entry) => entry.item === item)?.produced ?? 0,
    consumed: rates.find((entry) => entry.item === item)?.consumed ?? 0,
  }));
  return (
    <div className="panel absolute top-7 left-2 p-1 whitespace-nowrap">
      <table>
        <caption className="px-2 py-1 text-left text-bone/70">
          Per minute, over the last minute
        </caption>
        <thead>
          <tr className="text-bone/70">
            {['Item', 'Made', 'Used', 'In the Core'].map((title) => (
              <th key={title} className="px-2 py-1 text-right font-normal first:text-left">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ item, inCore, produced, consumed }) => (
            <tr key={item}>
              <th className="px-2 text-left font-normal">{ITEMS[item].name}</th>
              <td className="px-2 text-right">{produced}</td>
              <td className="px-2 text-right">{consumed}</td>
              <td className="px-2 text-right">{inCore}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
