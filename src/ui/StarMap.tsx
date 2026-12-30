import { useEffect, useRef, useState } from 'react';
import { KINDS } from '../data/kinds';
import type { StarSystem, SystemPlanet } from '../shared/planet';
import { characterOf } from '../world/character';
import { starOf, type Star } from '../world/system';
import { Button } from './Button';
import { KindSign } from './KindSign';
import { ORES, TERRAINS, traitsOf } from './planetText';

/** Draws a planet from its real map. */
export type DrawPlanet = (canvas: HTMLCanvasElement, planet: SystemPlanet) => void;

const STAR: Readonly<Record<Star, string>> = {
  ember: '#d9702a',
  pale: '#d8cdb4',
  cold: '#6f97c4',
};

/**
 * All planets of a system. The first click selects one, and `land` goes there. Without `land` there is
 * only something to look at.
 */
export function StarMap({
  system,
  here = null,
  drawPlanet,
  land,
  heading,
  children,
}: {
  system: StarSystem;
  /** Where the player is, or just was. */
  here?: number | null;
  drawPlanet: DrawPlanet;
  land?: ((planet: number) => void) | undefined;
  /** Beside the name of the system. */
  heading?: React.ReactNode;
  /** Beside the planet that is selected. */
  children?: React.ReactNode;
}) {
  const [selected, setSelected] = useState<number | null>(land ? null : here);
  // Another system has other planets.
  const [shown, setShown] = useState(system.number);
  if (shown !== system.number) {
    setShown(system.number);
    setSelected(land ? null : here);
  }
  const planet = selected === null ? undefined : system.planets[selected];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="font-title text-lg">System {system.number}</h2>
        {heading}
      </div>
      <div className="relative flex shrink-0 items-center">
        <span aria-hidden className="absolute inset-x-6 top-1/2 h-px bg-bronze/60" />
        <span
          aria-hidden
          data-star
          className="relative mr-2 size-24 shrink-0 rounded-full"
          style={{
            background: `radial-gradient(circle at 42% 40%, white -30%, ${STAR[starOf(system.number)]} 38%, #2a130c 100%)`,
            boxShadow: `0 0 2.5rem ${STAR[starOf(system.number)]}88`,
          }}
        />
        <ol className="relative flex min-w-0 flex-1 justify-around" aria-label="Planets">
          {system.planets.map((entry, i) => (
            <li key={entry.seed} className="min-w-0">
              <Planet
                planet={entry}
                isHere={i === here && !entry.isGone && land === undefined}
                // The planet that was just left counts as gone, although the game still holds it.
                isGone={entry.isGone || (land !== undefined && i === here)}
                isSelected={i === selected}
                drawPlanet={drawPlanet}
                select={() => setSelected(i)}
              />
            </li>
          ))}
        </ol>
      </div>
      <div className="flex min-h-0 flex-1 gap-4 overflow-y-auto [scrollbar-color:var(--color-bronze)_transparent]">
        <section aria-label="Selected planet" className="min-w-0 flex-1" aria-live="polite">
          {planet ? (
            <Details planet={planet} />
          ) : (
            <p className="text-bone/70">Select a planet to see what it is like.</p>
          )}
        </section>
        {children}
      </div>
      {land && (
        <Button
          look="entry"
          className="shrink-0 self-end"
          disabled={selected === null}
          onClick={() => selected !== null && land(selected)}
        >
          {planet ? `Land on ${planet.name}` : 'Land'}
        </Button>
      )}
    </div>
  );
}

function Planet({
  planet,
  isHere,
  isGone,
  isSelected,
  drawPlanet,
  select,
}: {
  planet: SystemPlanet;
  isHere: boolean;
  isGone: boolean;
  isSelected: boolean;
  drawPlanet: DrawPlanet;
  select: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { seed, kind, look } = planet;
  useEffect(() => {
    if (!canvas.current || isGone) return;
    drawPlanet(canvas.current, { seed, kind, look, name: '', isGone });
  }, [drawPlanet, seed, kind, look, isGone]);
  return (
    <button
      type="button"
      className="group flex cursor-pointer flex-col items-center gap-1 border border-transparent px-1 py-1.5 hover:enabled:border-bronze focus-visible:outline-2 focus-visible:outline-bone disabled:cursor-default aria-pressed:border-bone aria-pressed:bg-iron/80"
      aria-pressed={isSelected}
      disabled={isGone}
      onMouseDown={(event) => event.preventDefault()}
      onClick={select}
    >
      {isGone ? (
        <Rubble />
      ) : (
        <canvas ref={canvas} aria-hidden width={192} height={192} className="size-24" />
      )}
      <span className="font-title">{planet.name}</span>
      <span className="flex items-center gap-1 text-xs text-bone/80">
        {isGone ? (
          '✕ Written off'
        ) : (
          <>
            <KindSign kind={kind} />
            {KINDS[kind].name}
            {isHere && ' · You are here'}
          </>
        )}
      </span>
    </button>
  );
}

const Rubble = () => (
  <svg aria-hidden viewBox="0 0 96 96" className="size-24 fill-[#3b3436] stroke-black">
    <circle cx="48" cy="48" r="20" className="fill-[#5a2412]/40 stroke-none" />
    <path d="M24 30 40 20l10 8-6 14-16 2zM56 18l16 8-2 14-14-4zM18 52l14-4 8 10-8 14-12-4zM46 50l14-6 10 8-6 14-14 2zM76 46l8 8-6 14-8-8zM38 72l14-2 6 10-12 4z" />
  </svg>
);

function Details({ planet: { seed, name, kind, look } }: { planet: SystemPlanet }) {
  const { terrain, ore } = characterOf(seed, 'home');
  const traits = traitsOf(kind);
  return (
    <>
      <h3 className="font-title text-base">{name}</h3>
      <p>{`${KINDS[kind].name} planet. ${TERRAINS[look][terrain]}, ${ORES[ore]}.`}</p>
      <ul className="mt-1">
        {traits.map(({ isGood, text }) => (
          <li key={text}>
            <span className="inline-block w-4 text-center font-bold">{isGood ? '+' : '−'}</span>
            <span className="sr-only">{isGood ? 'Better: ' : 'Worse: '}</span>
            {text}
          </li>
        ))}
        {traits.length === 0 && <li>Nothing special, good or bad.</li>}
      </ul>
    </>
  );
}
