import { StrictMode } from 'react';
import type { Root } from 'react-dom/client';
import { PLANET_NUMBERS, type Ground, type Sky, type StarSystem } from '../shared/planet';
import { Approach } from '../ui/Approach';
import { Button } from '../ui/Button';
import { useSettingsStore } from '../ui/settingsStore';
import { makePlanet } from '../world/belt';
import { judge } from '../world/landing';
import { groundIn, makeSystem } from '../world/system';
import { approach } from './approach';

export interface Shown {
  readonly system: StarSystem;
  readonly planet: number;
}

/**
 * The planet that `?planet=<number of a system>` asks for, during development only. The first of the
 * system, or another with `&place=<1 to 6>`. `null` if the address asks for none that there is.
 */
export function planetIn(address: string): Shown | null {
  const query = new URLSearchParams(address);
  const number = Number(query.get('planet') ?? NaN);
  const { least, most } = PLANET_NUMBERS;
  if (!Number.isInteger(number) || number < least || number > most) return null;
  const system = makeSystem(number);
  const planet = Number(query.get('place') ?? 1) - 1;
  return system.planets[planet] ? { system, planet } : null;
}

/** Lets the player choose a place on it. The ground is for a game that starts there. */
export function askWhere(root: Root, wired: Sky, { system, planet }: Shown): Promise<Ground> {
  const entry = system.planets[planet];
  if (!entry) throw new Error('No such planet');
  const sky: Sky = {
    ...wired,
    approach(element, asked) {
      const { calmEffects } = useSettingsStore.getState();
      const approaching = approach(element, asked, calmEffects);
      // For the browser tests, which look at what the page does not tell.
      Object.assign(window, { approaching, orbitView: approaching.view });
      return approaching;
    },
  };
  // Tests can make a landing take its time, or fail.
  const landing = { start: () => Promise.resolve() };
  Object.assign(window, { landing });
  return new Promise((resolve) => {
    const show = () =>
      root.render(
        <StrictMode>
          <Approach
            planet={entry}
            sky={sky}
            land={async (at) => {
              const verdict = judge(makePlanet(entry.seed, entry.kind), at);
              if (!verdict.ok) return verdict.reason;
              await landing.start();
              resolve(groundIn(system, planet, at));
              return null;
            }}
            back={leave}
          />
        </StrictMode>,
      );
    // There is no star map to go back to.
    const leave = () =>
      root.render(
        <main className="star-map pointer-events-auto flex h-full flex-col items-start gap-3 p-6 text-sm">
          <h1 className="font-title text-2xl">{entry.name}</h1>
          <Button onClick={show}>Approach {entry.name}</Button>
        </main>,
      );
    show();
  });
}
