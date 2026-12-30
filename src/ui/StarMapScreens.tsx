import { useEffect, useRef, useState } from 'react';
import { GATE, STARTER_KIT } from '../data/journey';
import { PLANET_NUMBERS, type Ground, type StarSystem } from '../shared/planet';
import type { SaveControls } from '../shared/savesModel';
import { groundIn, makeSystem } from '../world/system';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { describeItems } from './ItemList';
import { SaveNoticeBar } from './Saves';
import { StarMap, type DrawPlanet } from './StarMap';

/** Of a game: its system, and which of the planets is played. */
export interface Whereabouts {
  readonly system: StarSystem;
  readonly planet: number;
}

const SCREEN = 'star-map pointer-events-auto flex h-full flex-col gap-3 p-6 text-sm select-none';

/** The first planet of a new game. */
export function NewGame({
  randomSystem,
  drawPlanet,
  start,
  back,
}: {
  randomSystem: () => number;
  drawPlanet: DrawPlanet;
  start: (ground: Ground) => void;
  back: () => void;
}) {
  // Kept as text, so that it can be empty while the player types.
  const [text, setText] = useState(() => String(randomSystem()));
  const number = Number(text);
  const { least, most } = PLANET_NUMBERS;
  const valid = /^\d+$/.test(text) && number >= least && number <= most;
  const system = valid ? makeSystem(number) : null;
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
            onChange={(event) => setText(event.target.value.trim())}
          />
        </label>
        <Button onClick={() => setText(String(randomSystem()))}>Another</Button>
        <Button onClick={back}>Back</Button>
      </div>
      {system ? (
        <StarMap
          system={system}
          drawPlanet={drawPlanet}
          land={(planet) => start(groundIn(system, planet))}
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
  drawPlanet,
  saves,
  land,
}: Whereabouts & {
  drawPlanet: DrawPlanet;
  saves: Pick<SaveControls, 'dismissNotice'>;
  land: (planet: number) => void;
}) {
  const cargo = useHudStore((hud) => hud.journey?.cargo) ?? [];
  const items = Object.fromEntries(cargo.map(({ item, count }) => [item, count]));
  return (
    <main aria-label="Next planet" className={SCREEN}>
      <SaveNoticeBar saves={saves} />
      <h1 className="font-title text-2xl">Where to go next</h1>
      <StarMap
        system={system}
        here={planet}
        drawPlanet={drawPlanet}
        land={land}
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
  drawPlanet,
  onClose,
}: Whereabouts & { drawPlanet: DrawPlanet; onClose: () => void }) {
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
      className="absolute top-full right-2 left-2 z-10 mx-auto mt-1 flex h-[min(28rem,calc(100vh-11rem))] max-w-240 flex-col panel p-1 whitespace-normal"
      data-hud
    >
      <StarMap
        system={system}
        here={planet}
        drawPlanet={drawPlanet}
        heading={
          <Button className="ml-auto" title="Esc" onClick={onClose}>
            Close
          </Button>
        }
      >
        <p className="w-60 shrink-0 text-bone/70">
          Once this planet is gone, you choose where to go. The Demon Gate takes up to{' '}
          {GATE.cargo.toLocaleString('en')} items along, so pack for the planet you want.
        </p>
      </StarMap>
    </section>
  );
}
