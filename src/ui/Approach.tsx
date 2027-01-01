import { useEffect, useRef, useState } from 'react';
import { KINDS } from '../data/kinds';
import type { Tile } from '../shared/building';
import type { LandingProblem } from '../shared/hud';
import type { Approaching, Sky, SystemPlanet, Verdict } from '../shared/planet';
import { Button } from './Button';
import { KindSign } from './KindSign';
import { placeLines, problemText } from './planetText';

const STEPS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};
/** Tiles for each step with Shift: as wide as the Engine. */
const LARGE_STEP = 8;
/** The marker has to rest so long before a screen reader is told what is under it. */
const REST_MS = 600;
/** A landing that takes longer is worth a word. */
const SLOW_MS = 300;

type Allowed = Extract<Verdict, { ok: true }>;
/** What is told of the place under the marker. What it is like is told only once it is marked. */
type Pointed = 'none' | 'allowed' | LandingProblem;

interface Props {
  planet: SystemPlanet;
  sky: Sky;
  /**
   * Lands there, or says why the Engine cannot. Until it has answered, and for good once it has landed,
   * the screen takes no more orders. If it fails, the player can try again.
   */
  land: (at: Tile) => Promise<LandingProblem | null>;
  back: () => void;
  /** Over the planet. */
  children?: React.ReactNode;
}

/** The player looks at a planet from its orbit and chooses where the Engine lands. */
export function Approach(props: Props) {
  const { seed, kind, look } = props.planet;
  // Nothing of what was marked or said on one planet is true of another.
  return <Orbit key={`${seed} ${kind} ${look}`} {...props} />;
}

function Orbit({ planet, sky, land, back, children }: Props) {
  const { name, kind, look, seed } = planet;
  const element = useRef<HTMLDivElement>(null);
  const approaching = useRef<Approaching | null>(null);
  const marker = useRef<Tile | null>(null);
  /** The same as `pointed`, but known at once. */
  const told = useRef<Pointed>('none');
  const [pointed, setPointed] = useState<Pointed>('none');
  const [marked, setMarked] = useState<{ at: Tile; place: Allowed } | null>(null);
  const [refused, setRefused] = useState<LandingProblem | null>(null);
  /** Known at once, so that two quick presses land once. */
  const isLanding = useRef(false);
  const [landing, setLanding] = useState<'none' | 'slow' | 'failed' | 'unseen'>('none');
  // Counted, so that the same words are read out again.
  const [said, setSaid] = useState({ text: '', count: 0 });
  const resting = useRef(0);
  const slow = useRef(0);

  const say = (text: string) => {
    clearTimeout(resting.current);
    setSaid(({ count }) => ({ text, count: count + 1 }));
  };
  const refuse = (problem: LandingProblem, keepsMark: boolean) => {
    setRefused(problem);
    say(refusalText(problem, look, keepsMark));
  };
  const mark = (at: Tile) => {
    if (isLanding.current) return;
    setLanding('none');
    const verdict = approaching.current?.judge(at);
    if (!verdict) return;
    if (!verdict.ok) return refuse(verdict.reason, marked !== null);
    approaching.current?.mark(at);
    setMarked({ at, place: verdict });
    setRefused(null);
    const lines = placeLines(verdict, look).map((line) => line.join(': '));
    say(`Marked. ${lines.join('. ')}.`);
  };
  const landOnMark = async () => {
    if (!marked || isLanding.current) return;
    setRefused(null);
    if (!approaching.current?.isSeen) {
      setLanding('unseen');
      say(LANDING.unseen);
      return;
    }
    isLanding.current = true;
    clearTimeout(resting.current);
    setLanding('none');
    slow.current = window.setTimeout(() => {
      setLanding('slow');
      say(LANDING.slow);
    }, SLOW_MS);
    try {
      const problem = await land(marked.at);
      if (!problem) return;
      approaching.current?.mark(null);
      setMarked(null);
      setLanding('none');
      refuse(problem, false);
    } catch (error) {
      console.error('Could not land.', error);
      setLanding('failed');
      say(LANDING.failed);
    }
    clearTimeout(slow.current);
    isLanding.current = false;
  };
  const leave = () => {
    if (!isLanding.current) back();
  };
  const point = (at: Tile | null) => {
    marker.current = at;
    const verdict = at && approaching.current?.judge(at);
    const now = !verdict ? 'none' : verdict.ok ? 'allowed' : verdict.reason;
    if (now === told.current) return;
    told.current = now;
    setPointed(now);
    // It would seem to speak against the place that is pointed at now.
    if (now === 'allowed') setRefused(null);
    clearTimeout(resting.current);
    if (now !== 'none' && !isLanding.current)
      resting.current = window.setTimeout(() => say(pointedText(now, look)), REST_MS);
  };
  const press = (event: KeyboardEvent) => {
    if (isLanding.current) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = STEPS[event.code];
    if (step) {
      event.preventDefault();
      // Or Enter would press the button that was used last.
      if (document.activeElement instanceof HTMLButtonElement) element.current?.focus();
      const tiles = event.shiftKey ? LARGE_STEP : 1;
      approaching.current?.move(step[0] * tiles, step[1] * tiles);
      return;
    }
    // Whoever holds Enter to mark a place does not want to land at once.
    if (event.repeat) return;
    if (event.code === 'Escape') leave();
    if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return;
    const at = marker.current;
    if (!at) return;
    if (at.x === marked?.at.x && at.y === marked.at.y) void landOnMark();
    else mark(at);
  };

  // The planet is shown once, however often what is done with it changes.
  const act = useRef({ point, mark, press });
  useEffect(() => {
    act.current = { point, mark, press };
  });
  useEffect(() => {
    const place = element.current;
    if (!place) return;
    const shown = sky.approach(place, { name: '', isGone: false, seed, kind, look });
    approaching.current = shown;
    shown.onPoint = (at) => act.current.point(at);
    shown.onClick = (at) => act.current.mark(at);
    shown.onSeen = () => setLanding((now) => (now === 'unseen' && shown.isSeen ? 'none' : now));
    const onKeyDown = (event: KeyboardEvent) => act.current.press(event);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(resting.current);
      clearTimeout(slow.current);
      approaching.current = null;
      shown.stop();
    };
  }, [sky, seed, kind, look]);

  // Not `disabled`, which would take the focus away from the one that was pressed.
  const whileLanding = { 'aria-disabled': landing === 'slow' };
  return (
    <main
      aria-label="Landing place"
      className="star-map pointer-events-auto relative h-full overflow-hidden text-sm select-none"
    >
      <div
        ref={element}
        role="application"
        aria-label={`${name} from orbit`}
        aria-describedby="approach-keys"
        tabIndex={0}
        className="absolute inset-0 -outline-offset-4 focus-visible:outline-2 focus-visible:outline-bone"
      />
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start p-4">
        <div className="mr-auto bg-iron/70 px-2 py-1">
          <h1 className="font-title text-2xl">Where to land</h1>
          <p className="mt-1 flex items-center gap-1.5">
            <KindSign kind={kind} />
            {name}, {KINDS[kind].name.toLowerCase()} planet
          </p>
        </div>
        <Button
          {...whileLanding}
          className={`pointer-events-auto ${RESTS}`}
          title="Esc"
          onClick={leave}
        >
          Back
        </Button>
      </header>
      <footer
        id="approach-keys"
        className="pointer-events-none absolute bottom-4 left-4 w-48 bg-iron/70 px-2 py-1 text-xs"
      >
        <p>Drag to turn the planet. The wheel comes closer. A click marks a place.</p>
        <p className="mt-1">
          Arrow keys move the marker, with Shift faster. Enter marks, and Enter again lands.
        </p>
      </footer>
      <aside
        aria-label="Place"
        className="absolute right-4 bottom-4 flex w-66 flex-col gap-2 panel p-1"
      >
        <p className="min-h-15" data-testid="pointed">
          {pointedText(pointed, look)}
        </p>
        <section aria-label="Marked place" className="border-t border-bronze/50 pt-2">
          <h2 className="font-title text-base">Marked place</h2>
          {marked ? (
            <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3">
              {placeLines(marked.place, look).map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-bone/70">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-bone/70">None yet.</p>
          )}
          {landing !== 'none' && (
            <p className="mt-1" data-testid="landing">
              {LANDING[landing]}
            </p>
          )}
          {refused && (
            <p className="mt-1" data-testid="refused">
              {refusalText(refused, look, marked !== null)}
            </p>
          )}
        </section>
        <div className="flex gap-2">
          <Button
            {...whileLanding}
            className={`flex-1 ${RESTS}`}
            onClick={() => {
              if (isLanding.current) return;
              const at = approaching.current?.choose();
              if (at) mark(at);
            }}
          >
            Choose for me
          </Button>
          <Button
            {...whileLanding}
            className={`flex-1 ${RESTS}`}
            disabled={!marked}
            onClick={() => void landOnMark()}
          >
            Land here
          </Button>
        </div>
      </aside>
      {children}
      <p role="status" className="sr-only">
        <span key={said.count}>{said.text}</span>
      </p>
    </main>
  );
}

/** Looks like a button that is disabled. */
const RESTS = 'aria-disabled:cursor-default aria-disabled:opacity-50';
const LANDING = {
  slow: 'The Engine is landing.',
  unseen: '✕ The planet cannot be seen now, so the Engine does not land. The marked place stays.',
  failed: '✕ The landing failed. The marked place stays, and you can try again.',
};

const pointedText = (pointed: Pointed, look: SystemPlanet['look']): string =>
  pointed === 'none'
    ? 'Point at the planet to see where the Engine can land.'
    : pointed === 'allowed'
      ? '✓ The Engine can land here.'
      : `✕ The Engine cannot land here. ${problemText(pointed, look)}`;

const refusalText = (problem: LandingProblem, look: SystemPlanet['look'], keepsMark: boolean) =>
  `✕ The Engine cannot land there. ${problemText(problem, look)}${keepsMark ? ' The marked place stays.' : ''}`;
