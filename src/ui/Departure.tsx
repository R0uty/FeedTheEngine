import { COUNTDOWN_TICKS, STARTER_KIT } from '../data/journey';
import type { ItemCount } from '../shared/hud';
import { itemEntries, type ItemCounts } from '../shared/items';
import type { ToolControls } from '../shared/tools';
import { useHudStore } from './hudStore';
import { describeItems } from './ItemList';
import { Confirm } from './Saves';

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
  // Without a Gate, or a planet to go to, there is nothing to offer.
  if (!journey || journey.problem === 'no_gate' || journey.problem === 'last_place') return null;
  if (journey.countdown !== null)
    return (
      <Frame>
        <p>The Engine is overloaded. This cannot be stopped. The Gate takes cargo until the end.</p>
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
      <Confirm
        className="mt-2 w-full text-left whitespace-normal!"
        label="Overload the Engine"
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

const Frame = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-2 border-t border-bronze/50 pt-2">{children}</div>
);
