import { useState } from 'react';
import { COUNTDOWN_TICKS, STARTER_KIT } from '../data/journey';
import type { DepartureSummary, ItemCount } from '../shared/hud';
import { itemEntries, type ItemCounts } from '../shared/items';
import type { SaveControls } from '../shared/savesModel';
import type { ToolControls } from '../shared/tools';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { describeItems } from './ItemList';
import { Confirm, describeNotice, SaveNoticeBar } from './Saves';
import { useSavesStore } from './savesStore';
import { useToolStore } from './toolStore';

const TICKS_PER_SECOND = 20;

/** Such as "0:42". Zero only when the time is up. */
export function countdownText(ticks: number): string {
  const seconds = Math.ceil(ticks / TICKS_PER_SECOND);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function overloadQuestion(cargo: readonly ItemCount[]): string {
  const count = cargo.reduce((sum, entry) => sum + entry.count, 0);
  return `The planet will not remain. ${count.toLocaleString('en')} ${count === 1 ? 'item' : 'items'} in the Gate and the starter kit come along. All else is written off.`;
}

/** What the Core still needs for the starter kit. */
export function kitLack(stock: readonly ItemCount[]): ItemCounts {
  const held = new Map(stock.map(({ item, count }) => [item, count]));
  return Object.fromEntries(
    itemEntries(STARTER_KIT)
      .map(([item, needed]) => [item, needed - (held.get(item) ?? 0)] as const)
      .filter(([, lack]) => lack > 0),
  );
}

/** For the bar at the top. In game time, so it stands still while the game is paused. */
export function Countdown() {
  const countdown = useHudStore((hud) => hud.journey?.countdown ?? null);
  if (countdown === null) return null;
  return (
    <strong role="timer" className="tabular-nums" data-testid="countdown">
      Overload in {countdownText(countdown)}
    </strong>
  );
}

/** What the Engine offers once a Gate is built up. */
export function Overload({ tools }: { tools: ToolControls }) {
  const journey = useHudStore((hud) => hud.journey);
  const stock = useHudStore((hud) => hud.stock);
  const isUnsaved = useToolStore((tool) => tool.isUnsaved);
  // Without a Gate, or a planet to go to, there is nothing to offer.
  if (!journey || journey.problem === 'no_gate' || journey.problem === 'last_place') return null;
  if (journey.countdown !== null)
    return (
      <Frame>
        <p>
          The Engine is overloaded. This cannot be stopped. The Gate takes cargo until the end, as
          long as it has room.
        </p>
      </Frame>
    );
  return (
    <Frame>
      <p>
        Overloading it takes a starter kit of {describeItems(STARTER_KIT)} from the Core.{' '}
        {COUNTDOWN_TICKS / TICKS_PER_SECOND} seconds later the planet is left. This cannot be
        stopped.
      </p>
      {journey.problem === 'cannot_afford' && (
        <p className="mt-1" data-testid="overload-problem">
          ✕ The Core still lacks {describeItems(kitLack(stock))}.
        </p>
      )}
      {isUnsaved && (
        <p role="alert" className="mt-1 font-semibold" data-testid="overload-unsaved">
          ▲ The save before the departure failed. This departure cannot be undone.
        </p>
      )}
      <Confirm
        className="mt-2 w-full text-left whitespace-normal!"
        label={isUnsaved ? 'Overload the Engine all the same' : 'Overload the Engine'}
        question={
          <>
            {overloadQuestion(journey.cargo)}
            <span className="mt-1 block font-semibold">Click again to overload the Engine.</span>
          </>
        }
        disabled={journey.problem !== null}
        act={() => tools.overload()}
      />
    </Frame>
  );
}

/**
 * In place of all controls while a planet breaks up, as none of them would do anything. It also keeps
 * the pointer from the world.
 */
export function FarewellScreen({
  name,
  saves,
  carryOn,
}: {
  name: string;
  saves: Pick<SaveControls, 'dismissNotice'>;
  carryOn: () => void;
}) {
  const notice = useSavesStore((model) => model.notice);
  return (
    <div className="pointer-events-auto flex h-full cursor-default flex-col text-xs text-bone select-none">
      {notice?.kind === 'cannot_carry_on' ? (
        <div role="alert" className="m-auto w-96 panel p-2">
          <p>▲ {describeNotice(notice)}</p>
          <Button className="mt-2" onClick={carryOn}>
            Try again
          </Button>
        </div>
      ) : (
        <SaveNoticeBar saves={saves} />
      )}
      <p role="status" className="mt-auto mb-10 text-center text-base tracking-widest">
        {name} is written off.
      </p>
    </div>
  );
}

const inWords = (count: number) =>
  `${count.toLocaleString('en')} ${count === 1 ? 'item' : 'items'}`;

/** What the planet gave, a line for each. */
export const summaryLines = ({ ticks, extracted, delivered, cargo }: DepartureSummary) =>
  [
    ['Taken from the ground', inWords(extracted)],
    ['Delivered to the Engine', inWords(delivered)],
    ['Time', `${Math.floor(ticks / TICKS_PER_SECOND / 60).toLocaleString('en')} min`],
    ['Brought along', cargo > 0 ? `${inWords(cargo)} and the starter kit` : 'The starter kit'],
  ] as const;

/** Once, right after the arrival. The game goes on behind it. */
export function Summary({ summary }: { summary: DepartureSummary }) {
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen) return null;
  return (
    <section
      aria-label="Departure report"
      className="pointer-events-auto mt-2 w-96 self-center panel p-2"
      data-hud
    >
      <h2 className="font-title text-[1.15em]">{summary.left} is written off</h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
        {summaryLines(summary).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-bone/70">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2">This is {summary.here}. Its Engine has not been fed.</p>
      <Button className="mt-2" onClick={() => setIsOpen(false)}>
        Close
      </Button>
    </section>
  );
}

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-2 border-t border-bronze/50 pt-2">{children}</div>
);
