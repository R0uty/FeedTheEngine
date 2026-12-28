import { useState } from 'react';
import { ENGINE_STAGES } from '../data/engine';
import {
  MANUAL_SLOTS,
  type SaveControls,
  type SaveInfo,
  type SaveNotice,
  type SaveProblem,
} from '../shared/savesModel';
import { Button } from './Button';
import { useSavesStore } from './savesStore';

const TICKS_PER_MINUTE = 1200;

const PROBLEMS: Record<SaveProblem, string> = {
  damaged: 'damaged',
  newer_version: 'made by a newer version of the game',
};

const timeOf = ({ savedAt }: SaveInfo) =>
  new Date(savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const stageOf = ({ stage }: SaveInfo) => ENGINE_STAGES[stage]?.name ?? 'All stages complete';

function describeNotice(notice: SaveNotice): string {
  switch (notice.kind) {
    case 'fell_back':
      return `The last save is ${PROBLEMS[notice.problem]}. ${
        notice.opened
          ? `The one from ${timeOf(notice.opened)} was opened instead.`
          : 'No other could be opened, so this is a new game.'
      } The unreadable save was kept.`;
    case 'unreadable':
      return `This save is ${PROBLEMS[notice.problem]} and cannot be opened. It was kept.`;
    case 'save_failed':
      return 'The game could not be saved. The storage of the browser may be full.';
    case 'unavailable':
      return 'This browser does not allow the game to store anything. It will be lost when you close this tab.';
    case 'open_elsewhere':
      return 'The game is already open in another tab. Nothing is saved or loaded in this one.';
  }
}

export function SaveNoticeBar({ saves }: { saves: SaveControls }) {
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

export function Saves({ saves }: { saves: SaveControls }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        Saves
      </Button>
      {open && <SavesPanel controls={saves} />}
    </div>
  );
}

function SavesPanel({ controls }: { controls: SaveControls }) {
  const { saves, enabled } = useSavesStore();
  const load = (save: SaveInfo) => (
    <Confirm
      label="Load"
      question="Leave this game?"
      disabled={!enabled}
      act={() => controls.load(save.key)}
    />
  );
  const automatic = saves.filter(
    ({ key, problem }) => !problem && !(MANUAL_SLOTS as readonly string[]).includes(key),
  );
  const unreadable = saves.filter(({ problem }) => problem);

  return (
    <section
      aria-label="Saves"
      className="absolute top-7 right-0 z-10 w-108 border border-bronze/50 bg-iron p-2"
      data-hud
    >
      <ul>
        {MANUAL_SLOTS.map((slot, i) => {
          const save = saves.find(({ key, problem }) => key === slot && !problem);
          return (
            <Row key={slot} name={`Slot ${i + 1}`} save={save}>
              {save ? (
                <>
                  <Confirm
                    label="Save"
                    question="Overwrite?"
                    disabled={!enabled}
                    act={() => controls.save(slot)}
                  />
                  {load(save)}
                </>
              ) : (
                <Button disabled={!enabled} onClick={() => void controls.save(slot)}>
                  Save
                </Button>
              )}
            </Row>
          );
        })}
      </ul>
      <h2 className="mt-3 text-bone/70">Automatic, every minute and when you leave</h2>
      <ul>
        {automatic.map((save) => (
          <Row key={save.key} name="Autosave" save={save}>
            {load(save)}
          </Row>
        ))}
        {automatic.length === 0 && <li>None yet</li>}
      </ul>
      {unreadable.length > 0 && (
        <>
          <h2 className="mt-3 text-bone/70">Could not be opened, and kept</h2>
          <ul>
            {unreadable.map((save) => (
              <Row key={save.key} name={`✕ ${save.problem && PROBLEMS[save.problem]}`} save={save}>
                {load(save)}
              </Row>
            ))}
          </ul>
        </>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-bronze/50 pt-2">
        <p className="text-bone/70">
          Autosaves of a new game replace the ones above. Slots stay as they are.
        </p>
        <Confirm
          label="New game"
          question="Leave this game?"
          disabled={!enabled}
          act={() => controls.newGame()}
        />
      </div>
    </section>
  );
}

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
          {save
            ? `${timeOf(save)} · ${stageOf(save)} · ${Math.floor(save.tick / TICKS_PER_MINUTE)} min`
            : 'Empty'}
        </span>
      </span>
      {children}
    </li>
  );
}

/** Asks on the button itself, and acts on the second click. */
function Confirm({
  label,
  question,
  disabled,
  act,
}: {
  label: string;
  question: string;
  disabled: boolean;
  act: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <Button
      disabled={disabled}
      aria-pressed={asking}
      onPointerLeave={() => setAsking(false)}
      onBlur={() => setAsking(false)}
      onClick={() => {
        setAsking(!asking);
        if (asking) void act();
      }}
    >
      {asking ? question : label}
    </Button>
  );
}
