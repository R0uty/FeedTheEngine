import { useEffect, useRef, useState } from 'react';
import { STARTER_KIT } from '../data/journey';
import { gateCargo } from '../data/progression';
import type { Tile } from '../shared/building';
import type { LandingProblem } from '../shared/hud';
import type { MenuControls } from '../shared/menu';
import { PLANET_NUMBERS, type Sky, type StarSystem } from '../shared/planet';
import type { SaveControls } from '../shared/savesModel';
import { Approach } from './Approach';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { describeItems } from './ItemList';
import { MenuButton, SaveNoticeBar } from './Saves';
import { StarMap } from './StarMap';
import { useProgress } from './useProgress';

/** Of a game: its system, and which of the planets is played. */
export interface Whereabouts {
  readonly system: StarSystem;
  readonly planet: number;
  /** What kind of map that one has. */
  readonly map: 'belt' | 'round';
  /** Whether there is a way from here to another one. */
  readonly leadsOn: boolean;
}

const SCREEN = 'star-map pointer-events-auto flex h-full flex-col gap-3 p-6 text-sm select-none';

/** Which planet was approached last, and whether the player still chooses a place on it. */
function useApproach() {
  const [near, setNear] = useState({ planet: null as number | null, isOpen: false });
  return {
    from: near.planet,
    open: near.isOpen ? near.planet : null,
    approach: (planet: number) => setNear({ planet, isOpen: true }),
    back: () => setNear({ ...near, isOpen: false }),
    forget: () => setNear({ planet: null, isOpen: false }),
  };
}

/** The first planet of a new game. */
export function NewGame({
  randomSystem,
  sky,
  land,
  back,
}: {
  randomSystem: () => number;
  sky: Sky;
  land: MenuControls['land'];
  back: () => void;
}) {
  // Kept as text, so that it can be empty while the player types.
  const [text, setText] = useState(() => String(randomSystem()));
  const number = Number(text);
  const { least, most } = PLANET_NUMBERS;
  const valid = /^\d+$/.test(text) && number >= least && number <= most;
  const system = valid ? sky.system(number) : null;
  const near = useApproach();
  const goTo = (number: string) => {
    setText(number);
    near.forget();
  };
  const open = near.open === null ? undefined : system?.planets[near.open];
  if (system && open)
    return (
      <Approach
        planet={open}
        sky={sky}
        land={(at) => land(system, system.planets.indexOf(open), at)}
        back={near.back}
      />
    );
  return (
    <main aria-label="New game" className={SCREEN}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-title text-2xl">Where to begin</h1>
        <label className="flex items-center gap-2">
          System number
          <input
            className="w-24 border border-bronze bg-charcoal px-2 py-1 text-right tabular-nums"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={text}
            onChange={(event) => goTo(event.target.value.trim())}
          />
        </label>
        <Button onClick={() => goTo(String(randomSystem()))}>Another</Button>
        <Button onClick={back}>Back</Button>
      </div>
      {system ? (
        <StarMap
          system={system}
          sky={sky}
          from={near.from}
          approach={near.approach}
          heading={
            <p className="text-bone/70">The same number always gives the same star system.</p>
          }
        >
          <p className="w-72 shrink-0 text-bone/70">
            Wherever you land, the Engine begins with its first stage. You need crystal there. Mass
            graves are of use from the second planet on.
          </p>
        </StarMap>
      ) : (
        <p role="alert">{`A whole number from ${least} to ${most}.`}</p>
      )}
    </main>
  );
}

/** After a planet is gone. The game waits for the choice. */
export function NextPlanet({
  system,
  planet,
  sky,
  saves,
  land,
}: Pick<Whereabouts, 'system' | 'planet'> & {
  sky: Sky;
  saves: SaveControls;
  /** Rejects if the next planet cannot be opened. */
  land: (planet: number, at: Tile) => Promise<LandingProblem | null>;
}) {
  const cargo = useHudStore((hud) => hud.journey?.cargo) ?? [];
  const items = Object.fromEntries(cargo.map(({ item, count }) => [item, count]));
  const near = useApproach();
  const open = near.open === null ? undefined : system.planets[near.open];
  if (open)
    return (
      <Approach
        planet={open}
        sky={sky}
        land={(at) => land(system.planets.indexOf(open), at)}
        back={near.back}
      >
        <div className="absolute inset-x-4 top-20 flex flex-col">
          <SaveNoticeBar saves={saves} />
        </div>
      </Approach>
    );
  return (
    <main aria-label="Next planet" className={SCREEN}>
      <SaveNoticeBar saves={saves} />
      <div className="flex items-center">
        <h1 className="mr-auto font-title text-2xl">Where to go next</h1>
        <MenuButton saves={saves} />
      </div>
      <StarMap
        system={system}
        here={planet}
        from={near.from}
        sky={sky}
        approach={near.approach}
        heading={<p className="text-bone/70">Time stands still until you land.</p>}
      >
        <section aria-label="Brought along" className="w-72 shrink-0">
          <h3 className="font-title text-base">Brought along</h3>
          <p>Starter kit: {describeItems(STARTER_KIT)}.</p>
          <p className="mt-1">Cargo: {cargo.length > 0 ? `${describeItems(items)}.` : 'none.'}</p>
        </section>
      </StarMap>
    </main>
  );
}

/** During a game, to look at only. The game goes on behind it. */
export function StarMapPanel({
  system,
  planet,
  map,
  leadsOn,
  sky,
  onClose,
}: Whereabouts & { sky: Sky; onClose: () => void }) {
  const cargo = gateCargo(useProgress());
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    // Before the keys of the game, or Esc would put the tool away as well.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
      close.current();
      event.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);
  return (
    <section
      aria-label="Star map"
      className="absolute top-full right-2 left-2 z-10 mx-auto mt-1 flex max-h-[calc(100vh-11rem)] max-w-240 flex-col panel p-1 whitespace-normal"
      data-hud
    >
      <StarMap
        system={system}
        here={planet}
        map={map}
        sky={sky}
        heading={
          <Button className="ml-auto" title="Esc" onClick={onClose}>
            Close
          </Button>
        }
      >
        <p className="w-60 shrink-0 text-bone/70">
          {leadsOn
            ? `Once this planet is gone, you choose where to go. The Demon Gate takes up to ${cargo.toLocaleString('en')} items along, so pack for the planet you want.`
            : 'No Gate leads on from this planet.'}
        </p>
      </StarMap>
    </section>
  );
}
