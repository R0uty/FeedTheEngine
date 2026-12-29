import { useState } from 'react';
import type { MenuControls } from '../shared/menu';
import { PLANET_NUMBERS, type Ground } from '../shared/planet';
import type { SaveControls, SaveInfo } from '../shared/savesModel';
import type { SettingsControls } from '../shared/settings';
import type { VolumeControls } from '../shared/volume';
import { Button } from './Button';
import { Manual } from './Manual';
import type { PictureOf } from './Sprite';
import { ORES, planetName, TERRAINS } from './planetText';
import { progressOf, SaveList, SaveNoticeBar } from './Saves';
import { useSavesStore } from './savesStore';
import { SettingsPanel } from './SettingsPanel';

type Page = 'start' | 'new' | 'load' | 'manual' | 'settings';

/** Shown before there is a game. Nothing runs and nothing is saved behind it. */
export function Menu({
  controls,
  saves: saveControls,
  settings,
  volume,
  pictureOf,
}: {
  controls: MenuControls;
  saves: Pick<SaveControls, 'dismissNotice' | 'remove'>;
  settings: SettingsControls;
  volume: VolumeControls;
  pictureOf: PictureOf;
}) {
  const { saves } = useSavesStore();
  const [page, setPage] = useState<Page>('start');
  // Whoever closes the manual with the keyboard goes on from the item that opened it.
  const [fromManual, setFromManual] = useState(false);
  const show = (next: Page) => {
    setFromManual(page === 'manual');
    setPage(next);
  };
  // Kept as text, so that it can be empty while the player types.
  const [number, setNumber] = useState(() => String(controls.randomPlanet()));
  const newest = saves.find(({ problem }) => !problem);
  const seed = Number(number);
  const valid = /^\d+$/.test(number) && seed >= PLANET_NUMBERS.least && seed <= PLANET_NUMBERS.most;
  const fresh: Ground | undefined = valid ? { seed, map: 'round', rules: 'journey' } : undefined;
  const character = fresh && controls.describe(fresh.seed);
  const load = async (save: SaveInfo) => {
    if (await controls.check(save.key)) controls.start({ kind: 'load', key: save.key });
  };

  return (
    <div className="menu pointer-events-auto flex h-full flex-col overflow-hidden text-sm text-bone select-none">
      <SaveNoticeBar saves={saveControls} />
      <main className="flex min-h-0 flex-1 flex-col justify-center py-6 pl-[max(1.5rem,6vw-1rem)]">
        <h1 className="mb-5 w-128 shrink-0">
          <img src="/assets/title.webp" alt="Feed The Engine" width={960} height={140} />
        </h1>
        {page === 'manual' && (
          <Manual
            className="h-168 min-h-0 w-200 max-w-[calc(100%-1.5rem)] p-1"
            pictureOf={pictureOf}
            closeLabel="Back"
            onClose={() => show('start')}
          />
        )}
        <div
          className={`panel panel-large min-h-0 w-128 flex-col p-1.5 ${page === 'manual' ? 'hidden' : 'flex'}`}
        >
          {/* Only this scrolls, so that the way back is always in sight. */}
          <div className="min-h-0 overflow-y-auto p-0.5 [scrollbar-color:var(--color-bronze)_transparent]">
            {page === 'start' && (
              <nav className="flex flex-col gap-2" aria-label="Menu">
                {newest && (
                  <Entry
                    onClick={() => controls.start({ kind: 'continue' })}
                    note={[progressOf(newest), newest.ground && planetName(newest.ground)]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    Continue
                  </Entry>
                )}
                <Entry onClick={() => show('new')} note="On a planet of its own">
                  New game
                </Entry>
                <Entry onClick={() => show('load')} disabled={saves.length === 0}>
                  Load
                </Entry>
                <Entry
                  autoFocus={fromManual}
                  onClick={() => show('manual')}
                  note="How it works, and every tool"
                >
                  Manual
                </Entry>
                <Entry onClick={() => show('settings')}>Settings</Entry>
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
                  <Button onClick={() => setNumber(String(controls.randomPlanet()))}>
                    Another
                  </Button>
                </label>
                {character && (
                  <p>{`${TERRAINS[character.look][character.terrain]}, ${ORES[character.ore]}`}</p>
                )}
                <p className="text-bone/70">
                  {valid
                    ? 'The same number always gives the same planet.'
                    : `A whole number from ${PLANET_NUMBERS.least} to ${PLANET_NUMBERS.most}.`}
                </p>
                <Button type="submit" look="entry" disabled={!valid}>
                  Start
                </Button>
              </form>
            )}
            {page === 'load' && (
              <SaveList
                saves={saves}
                action={(save) => <Button onClick={() => void load(save)}>Load</Button>}
                remove={(save) => saveControls.remove(save.key)}
              />
            )}
            {page === 'settings' && (
              <SettingsPanel className="w-full" controls={settings} volume={volume} />
            )}
          </div>
          {page !== 'start' && page !== 'manual' && (
            <Button className="mt-3 shrink-0 self-start" onClick={() => show('start')}>
              Back
            </Button>
          )}
        </div>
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
  autoFocus?: boolean;
}) {
  return (
    <Button look="entry" className="flex items-center gap-2 text-left" {...props}>
      {children}
      {note && (
        <span className="ml-auto text-right font-sans text-xs text-balance whitespace-normal text-bone/70">
          {note}
        </span>
      )}
    </Button>
  );
}
