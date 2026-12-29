import { useCallback, useState } from 'react';
import type { MenuControls } from '../shared/menu';
import { PLANET_NUMBERS, type Character, type Ground } from '../shared/planet';
import type { SaveControls, SaveInfo } from '../shared/savesModel';
import type { SettingsControls } from '../shared/settings';
import type { VolumeControls } from '../shared/volume';
import { Button } from './Button';
import { ORES, planetName, TERRAINS } from './planetText';
import { progressOf, SaveList, SaveNoticeBar } from './Saves';
import { useSavesStore } from './savesStore';
import { SettingsPanel } from './SettingsPanel';

type Page = 'start' | 'new' | 'load' | 'settings';

/** Shown before there is a game. Nothing runs and nothing is saved behind it. */
export function Menu({
  controls,
  saves: saveControls,
  settings,
  volume,
}: {
  controls: MenuControls;
  saves: Pick<SaveControls, 'dismissNotice'>;
  settings: SettingsControls;
  volume: VolumeControls;
}) {
  const { saves } = useSavesStore();
  const [page, setPage] = useState<Page>('start');
  // Kept as text, so that it can be empty while the player types.
  const [number, setNumber] = useState(() => String(controls.randomPlanet()));
  const newest = saves.find(({ problem }) => !problem);
  const seed = Number(number);
  const valid = /^\d+$/.test(number) && seed >= PLANET_NUMBERS.least && seed <= PLANET_NUMBERS.most;
  const fresh: Ground | undefined = valid ? { seed, map: 'round' } : undefined;
  const shown = page === 'new' || !newest ? fresh : newest.ground;
  const load = async (save: SaveInfo) => {
    if (await controls.check(save.key)) controls.start({ kind: 'load', key: save.key });
  };

  return (
    <div className="pointer-events-auto flex h-full flex-col bg-iron text-sm text-bone select-none">
      <SaveNoticeBar saves={saveControls} />
      <main className="flex min-h-0 flex-1 items-center justify-center gap-12 p-8">
        <div className="max-h-full w-108 shrink-0 overflow-y-auto pr-2">
          <h1 className="mb-8 text-3xl font-semibold tracking-widest uppercase">Feed The Engine</h1>
          {page === 'start' && (
            <nav className="flex flex-col gap-2" aria-label="Menu">
              {newest && (
                <Entry
                  onClick={() => controls.start({ kind: 'continue' })}
                  note={progressOf(newest)}
                >
                  Continue
                </Entry>
              )}
              <Entry onClick={() => setPage('new')} note="On a planet of its own">
                New game
              </Entry>
              <Entry onClick={() => setPage('load')} disabled={saves.length === 0}>
                Load
              </Entry>
              <Entry onClick={() => setPage('settings')}>Settings</Entry>
            </nav>
          )}
          {page === 'new' && (
            <form
              aria-label="New game"
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (fresh) controls.start({ kind: 'new', ground: fresh });
              }}
            >
              <label className="flex items-center gap-2">
                <span className="mr-auto">Planet number</span>
                <input
                  className="w-24 border border-bronze bg-charcoal px-2 py-1 text-right tabular-nums"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={number}
                  onChange={(event) => setNumber(event.target.value.trim())}
                />
                <Button onClick={() => setNumber(String(controls.randomPlanet()))}>Another</Button>
              </label>
              <p className="text-bone/70">
                {valid
                  ? 'The same number always gives the same planet.'
                  : `A whole number from ${PLANET_NUMBERS.least} to ${PLANET_NUMBERS.most}.`}
              </p>
              <Button type="submit" className="py-2 text-base" disabled={!valid}>
                Start
              </Button>
            </form>
          )}
          {page === 'load' && (
            <SaveList
              saves={saves}
              action={(save) => <Button onClick={() => void load(save)}>Load</Button>}
            />
          )}
          {page === 'settings' && (
            <SettingsPanel className="w-full" controls={settings} volume={volume} />
          )}
          {page !== 'start' && (
            <Button className="mt-6" onClick={() => setPage('start')}>
              Back
            </Button>
          )}
        </div>
        <Planet ground={shown} survey={controls.survey} />
      </main>
    </div>
  );
}

function Entry({
  note,
  children,
  ...props
}: {
  note?: string;
  children: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button className="flex items-baseline gap-4 px-4 py-2 text-left text-base" {...props}>
      {children}
      {note && <span className="ml-auto text-xs text-bone/70">{note}</span>}
    </Button>
  );
}

function Planet({
  ground,
  survey,
}: {
  ground: Ground | undefined;
  survey: MenuControls['survey'];
}) {
  const [character, setCharacter] = useState<Character | null>(null);
  const [seed, map] = [ground?.seed, ground?.map];
  const paint = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas || seed === undefined || !map) return;
      const { character, stop } = survey({ seed, map }, canvas);
      setCharacter(character);
      return stop;
    },
    [seed, map, survey],
  );
  return (
    <figure className="w-96 min-w-0 text-center">
      <canvas
        // A canvas can be a globe or a flat picture, but not both in turn.
        key={map}
        ref={paint}
        className={`aspect-square w-full ${ground ? '' : 'invisible'} ${
          map === 'round' ? '' : 'rounded-sm'
        }`}
      />
      <figcaption className="mt-6 h-10 text-bone/70">
        {ground && (
          <>
            <span className="block text-bone">{planetName(ground)}</span>
            {map === 'round' &&
              character &&
              `${TERRAINS[character.terrain]}, ${ORES[character.ore]}`}
          </>
        )}
      </figcaption>
    </figure>
  );
}
