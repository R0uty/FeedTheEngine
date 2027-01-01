import { useEffect, useRef, useState } from 'react';
import { KINDS } from '../data/kinds';
import type { Sky, StarSystem, SystemPlanet } from '../shared/planet';
import { Button } from './Button';
import { KindSign } from './KindSign';
import { ORES, TERRAINS, traitsOf } from './planetText';

/**
 * All planets of a system. The first click selects one, and `approach` goes there. Without `approach`
 * there is only something to look at.
 */
export function StarMap({
  system,
  here = null,
  map = 'belt',
  from = null,
  sky,
  approach,
  heading,
  children,
}: {
  system: StarSystem;
  /** Where the player is, or just was. */
  here?: number | null;
  /** What kind of map that planet has. It is a round one in older games. All others have a belt. */
  map?: 'belt' | 'round';
  /** The planet that the player comes back from without having landed. */
  from?: number | null;
  sky: Sky;
  approach?: ((planet: number) => void) | undefined;
  /** Beside the name of the system. */
  heading?: React.ReactNode;
  /** Beside the planet that is selected. */
  children?: React.ReactNode;
}) {
  const [selected, setSelected] = useState<number | null>(approach ? from : here);
  // Another system has other planets.
  const [shown, setShown] = useState(system.number);
  if (shown !== system.number) {
    setShown(system.number);
    setSelected(approach ? null : here);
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
        <img
          src={`/assets/star-${sky.star(system.number)}.webp`}
          alt=""
          draggable={false}
          className="relative planet-disc mr-2 shrink-0"
        />
        <ol className="relative flex min-w-0 flex-1 justify-around" aria-label="Planets">
          {system.planets.map((entry, i) => (
            <li key={entry.seed} className="min-w-0">
              <Planet
                planet={entry}
                map={i === here ? map : 'belt'}
                isHere={i === here && !entry.isGone && !approach}
                // The planet that was just left counts as gone, although the game still holds it.
                isGone={entry.isGone || (!!approach && i === here)}
                isSelected={i === selected}
                sky={sky}
                select={() => setSelected(i)}
              />
            </li>
          ))}
        </ol>
      </div>
      <div className="flex min-h-0 flex-1 gap-4 overflow-y-auto [scrollbar-color:var(--color-bronze)_transparent]">
        <section aria-label="Selected planet" className="min-w-0 flex-1" aria-live="polite">
          {planet ? (
            <Details planet={planet} map={selected === here ? map : 'belt'} sky={sky} />
          ) : (
            <p className="text-bone/70">Select a planet to see what it is like.</p>
          )}
        </section>
        {children}
      </div>
      {approach && (
        <Button
          look="entry"
          className="shrink-0 self-end"
          disabled={selected === null}
          // The button that led there has the focus again.
          autoFocus={from !== null}
          onClick={() => selected !== null && approach(selected)}
        >
          {planet ? `Approach ${planet.name}` : 'Approach'}
        </Button>
      )}
    </div>
  );
}

function Planet({
  planet,
  map,
  isHere,
  isGone,
  isSelected,
  sky,
  select,
}: {
  planet: SystemPlanet;
  map: 'belt' | 'round';
  isHere: boolean;
  isGone: boolean;
  isSelected: boolean;
  sky: Sky;
  select: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { seed, kind, look } = planet;
  useEffect(() => {
    if (!canvas.current || isGone) return;
    return sky.draw(canvas.current, { seed, kind, look, name: '', isGone }, map);
  }, [sky, seed, kind, look, isGone, map]);
  return (
    <button
      type="button"
      className="group flex cursor-pointer flex-col items-center gap-1 border border-transparent px-1 py-1.5 hover:enabled:not-aria-pressed:border-bronze focus-visible:outline-2 focus-visible:outline-bone disabled:cursor-default aria-pressed:border-bone aria-pressed:bg-iron/80"
      aria-pressed={isSelected}
      disabled={isGone}
      onMouseDown={(event) => event.preventDefault()}
      onClick={select}
    >
      {isGone ? (
        <img src="/assets/rubble.webp" alt="" draggable={false} className="planet-disc" />
      ) : (
        <canvas ref={canvas} aria-hidden width={320} height={320} className="planet-disc" />
      )}
      <span className="font-title">{planet.name}</span>
      <span className="flex items-center gap-1 text-xs text-bone/80">
        {isGone ? (
          '✕ Written off'
        ) : (
          <>
            <KindSign kind={kind} />
            {KINDS[kind].name}
          </>
        )}
      </span>
      {isHere && <span className="text-xs">You are here</span>}
    </button>
  );
}

function Details({ planet, map, sky }: { planet: SystemPlanet; map: 'belt' | 'round'; sky: Sky }) {
  const { name, kind, look } = planet;
  const { terrain, ore } = sky.character(planet);
  const traits = traitsOf(kind, map);
  return (
    <>
      <div className="flex items-center gap-2">
        <KindSign kind={kind} size="size-10" />
        <div>
          <h3 className="font-title text-base">{name}</h3>
          <p>{`${KINDS[kind].name} planet. ${TERRAINS[look][terrain]}, ${ORES[ore]}.`}</p>
        </div>
      </div>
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
