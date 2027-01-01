import { useEffect, useState } from 'react';
import { ENGINE_STAGES, stageBefore } from '../data/engine';
import { PLACES } from '../data/journey';
import {
  isArrival,
  isDeparture,
  LEFT_SLOTS,
  MANUAL_SLOTS,
  type ManualSlot,
  type SaveControls,
  type SaveInfo,
  type SaveNotice,
  type SaveProblem,
} from '../shared/savesModel';
import { Button } from './Button';
import { whereOf } from './planetText';
import { useSavesStore } from './savesStore';

const TICKS_PER_MINUTE = 1200;

const PROBLEMS: Record<SaveProblem, string> = {
  damaged: 'damaged',
  newer_version: 'made by a newer version of the game',
};

const timeOf = ({ savedAt }: SaveInfo) =>
  new Date(savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function stageOf({ stage, place }: SaveInfo): string {
  const here = place === undefined ? undefined : PLACES[place];
  const next = stageBefore(here?.until ?? ENGINE_STAGES.length, stage);
  return next?.name ?? `All stages${here ? ' there' : ''} complete`;
}

/** How far a game has come. */
export const progressOf = (save: SaveInfo) =>
  `${stageOf(save)} · ${Math.floor(save.tick / TICKS_PER_MINUTE)} min`;

export function describeNotice(notice: SaveNotice): string {
  switch (notice.kind) {
    case 'fell_back':
      return `The last save is ${PROBLEMS[notice.problem]}. ${
        notice.opened
          ? `The one from ${timeOf(notice.opened)} was opened instead.`
          : 'No other could be opened, so this is a new game.'
      } The unreadable save ${notice.isLost ? 'could not be' : 'was'} kept.`;
    case 'unreadable':
      return `This save is ${PROBLEMS[notice.problem]} and cannot be opened. It was kept.`;
    case 'cannot_open':
      return 'The save could not be opened. It is still there. Try again, or reload the page.';
    case 'save_failed':
      return 'The game could not be saved. The storage of the browser may be full.';
    case 'delete_failed':
      return 'The save could not be deleted. It is still there.';
    case 'cannot_keep':
      return 'The last save of the planet you left has no place of its own yet, as the storage of the browser may be full. It is not overwritten.';
    case 'cannot_carry_on':
      return 'This browser does not open the next planet. Nothing that was saved is lost. Try again, or reload the page and load a save.';
    case 'unavailable':
      return 'This browser does not allow the game to store anything. It will be lost when you close this tab.';
    case 'open_elsewhere':
      return 'The game is already open in another tab. Nothing is saved or loaded in this one.';
  }
}

export function SaveNoticeBar({ saves }: { saves: Pick<SaveControls, 'dismissNotice'> }) {
  const notice = useSavesStore((model) => model.notice);
  if (!notice) return null;
  return (
    <div
      role="alert"
      className="pointer-events-auto mt-2 flex items-center gap-3 self-center border border-bone/70 bg-iron/95 px-3 py-1.5"
      data-hud
    >
      ▲ {describeNotice(notice)}
      <Button onClick={() => saves.dismissNotice()}>Close</Button>
    </div>
  );
}

export function SavesPanel({ controls }: { controls: SaveControls }) {
  const { saves, enabled } = useSavesStore();
  return (
    <section
      aria-label="Saves"
      className="absolute top-7 right-0 z-10 max-h-[80vh] w-112 overflow-y-auto whitespace-normal panel p-1"
      data-hud
    >
      <SaveList
        saves={saves}
        action={(save) => (
          <Confirm
            label="Load"
            question="Leave this game?"
            disabled={!enabled}
            act={() => controls.load(save.key)}
          />
        )}
        remove={enabled ? (save) => controls.remove(save.key) : undefined}
        overwrite={(slot, save) =>
          save ? (
            <Confirm
              label="Save"
              question="Overwrite?"
              disabled={!enabled}
              act={() => controls.save(slot)}
            />
          ) : (
            <Button disabled={!enabled} onClick={() => void controls.save(slot)}>
              Save
            </Button>
          )
        }
      />
    </section>
  );
}

const isIn = (slots: readonly string[], { key }: SaveInfo) => slots.includes(key);

/** All saves by kind, with what can be done with each. */
export function SaveList({
  saves,
  action: open,
  remove,
  overwrite,
}: {
  saves: readonly SaveInfo[];
  action: (save: SaveInfo) => React.ReactNode;
  /** Not given where nothing can be stored. */
  remove?: ((save: SaveInfo) => Promise<void>) | undefined;
  overwrite?: (slot: ManualSlot, save: SaveInfo | undefined) => React.ReactNode;
}) {
  const usable = saves.filter(({ problem }) => !problem);
  const action = (save: SaveInfo) => (
    <>
      {open(save)}
      <Confirm
        label="Delete"
        question="Delete for good?"
        disabled={!remove}
        act={() => remove?.(save)}
      />
    </>
  );
  const left = usable.filter((save) => isIn(LEFT_SLOTS, save));
  const departures = usable.filter(isDeparture);
  const arrivals = usable.filter(isArrival);
  const automatic = usable.filter(
    (save) =>
      !isIn([...MANUAL_SLOTS, ...LEFT_SLOTS], save) && !isDeparture(save) && !isArrival(save),
  );
  const unreadable = saves.filter(({ problem }) => problem);
  return (
    <>
      <ul>
        {MANUAL_SLOTS.map((slot, i) => {
          const save = usable.find(({ key }) => key === slot);
          return (
            <Row key={slot} name={`Slot ${i + 1}`} save={save}>
              {overwrite?.(slot, save)}
              {save && action(save)}
            </Row>
          );
        })}
      </ul>
      <Heading>Automatic, every minute and when you leave</Heading>
      <ul>
        {automatic.map((save) => (
          <Row key={save.key} name="Autosave" save={save}>
            {action(save)}
          </Row>
        ))}
        {automatic.length === 0 && <li>None yet</li>}
      </ul>
      {departures.length > 0 && (
        <>
          <Heading>Before an Engine was overloaded, the last time in each game</Heading>
          <ul>
            {departures.map((save) => (
              <Row key={save.key} name="Before the departure" save={save}>
                {action(save)}
              </Row>
            ))}
          </ul>
        </>
      )}
      {arrivals.length > 0 && (
        <>
          <Heading>Planets you left by loading another save</Heading>
          <ul>
            {arrivals.map((save) => (
              <Row
                key={save.key}
                name={save.place ? 'After the departure' : 'Played again'}
                save={save}
              >
                {action(save)}
              </Row>
            ))}
          </ul>
        </>
      )}
      {left.length > 0 && (
        <>
          <Heading>Games you left for another, the last five</Heading>
          <ul>
            {left.map((save) => (
              <Row key={save.key} name="Last autosave" save={save}>
                {action(save)}
              </Row>
            ))}
          </ul>
        </>
      )}
      {unreadable.length > 0 && (
        <>
          <Heading>Could not be opened, and kept</Heading>
          <ul>
            {unreadable.map((save) => (
              <Row key={save.key} name={`✕ ${save.problem && PROBLEMS[save.problem]}`} save={save}>
                {action(save)}
              </Row>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

const Heading = ({ children }: { children: string }) => (
  <h2 className="mt-3 text-bone/70">{children}</h2>
);

function Row({
  name,
  save,
  children,
}: {
  name: string;
  save: SaveInfo | undefined;
  children: React.ReactNode;
}) {
  return (
    <li className="mt-1 flex items-center gap-1">
      <span className="mr-auto">
        {name}
        <span className="block text-bone/70 tabular-nums">
          {save ? `${timeOf(save)} · ${progressOf(save)}` : 'Empty'}
          {save && <span className="block">{whereOf(save)}</span>}
        </span>
      </span>
      {children}
    </li>
  );
}

/** The second click of a double click comes sooner than this. Nobody has read the question by then. */
const READING_MS = 500;

/**
 * Asks on the button itself, and acts on the second click. One that follows too soon is no answer, and
 * the question stays.
 */
export function Confirm({
  label,
  question,
  disabled,
  act,
  className,
}: {
  label: string;
  question: React.ReactNode;
  disabled: boolean;
  act: () => void | Promise<void>;
  className?: string;
}) {
  const [step, setStep] = useState<'idle' | 'asked' | 'ready'>('idle');
  const asking = step !== 'idle';
  // What was asked is over when it is no longer possible.
  if (disabled && asking) setStep('idle');
  useEffect(() => {
    if (step !== 'asked') return;
    const timer = setTimeout(() => setStep('ready'), READING_MS);
    return () => clearTimeout(timer);
  }, [step]);
  return (
    <Button
      className={className}
      disabled={disabled}
      aria-pressed={asking}
      aria-disabled={step === 'asked' || undefined}
      onPointerLeave={() => setStep('idle')}
      onBlur={() => setStep('idle')}
      onClick={() => {
        if (step === 'idle') setStep('asked');
        if (step !== 'ready') return;
        setStep('idle');
        void act();
      }}
    >
      {asking ? question : label}
    </Button>
  );
}

/** Back to the start. Asks first only if the game would be lost, as nothing can be saved. */
export function MenuButton({ saves }: { saves: SaveControls }) {
  const enabled = useSavesStore((model) => model.enabled);
  return enabled ? (
    <Button onClick={() => void saves.toMenu()}>Menu</Button>
  ) : (
    <Confirm label="Menu" question="Lose this game?" disabled={false} act={() => saves.toMenu()} />
  );
}
