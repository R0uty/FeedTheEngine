import type { ReactNode } from 'react';
import { BARGE } from '../data/barges';
import { BUILDINGS, HEATER } from '../data/buildings';
import { CORRUPTION } from '../data/corruption';
import { LANDING_STOCK, PLANETS } from '../data/planets';
import {
  corruptedPercent,
  isRecipeOpen,
  offeredRecipes,
  recipeOpenedBy,
} from '../data/progression';
import { RECIPES } from '../data/recipes';
import { ITEMS } from '../data/resources';
import { TECHNOLOGIES } from '../data/technologies';
import {
  isDemonType,
  isMachineType,
  type BuildingType,
  type PlacedBuilding,
  type Rotation,
} from '../shared/building';
import type { LabStatus } from '../shared/technology';
import type { ConveyorStatus, Inspection, MachineStatus, PowerSummary } from '../shared/hud';
import type { ToolControls } from '../shared/tools';
import { Button } from './Button';
import { Overload } from './Departure';
import { fieldText, opensWhen } from './guideText';
import { useHudStore } from './hudStore';
import { describeItems, ItemList } from './ItemList';
import { useSettingsStore } from './settingsStore';
import { Sprite, type PictureOf } from './Sprite';
import { useToolStore } from './toolStore';
import { useProgress } from './useProgress';

const FACING: Record<Rotation, string> = { 0: 'east', 1: 'south', 2: 'west', 3: 'north' };

const MACHINE_STATUS: Record<MachineStatus, string> = {
  working: 'Working',
  exhausted: 'Field exhausted: it goes on slowly',
  low_power: 'Slow: not enough power',
  no_power: 'Stopped: no power. It needs a pole nearby and a fuelled generator.',
  frozen: 'Stopped by the cold. It needs a lit Heater nearby, and has to lie in its warmth whole.',
  starving: 'Starving: lead Refined Essence to one of its inputs',
  no_recipe: 'Stopped: choose what it should make',
  no_input: 'Stopped: waiting for items',
  output_full: 'Stopped: output is full. Lead a conveyor away from its output.',
  disabled: 'Switched off',
};

const LAB_STATUS: Record<LabStatus, string> = {
  working: 'Working',
  low_power: MACHINE_STATUS.low_power,
  no_power: MACHINE_STATUS.no_power,
  frozen: MACHINE_STATUS.frozen,
  no_technology: 'Stopped: choose a technology under Research at the top',
  no_records: 'Stopped: waiting for records',
  nothing_left: 'Waiting: other Labs work on all that is left of it',
  disabled: MACHINE_STATUS.disabled,
};

const CONVEYOR_STATUS: Record<ConveyorStatus, string> = {
  empty: 'Empty',
  moving: 'Moving',
  waiting: 'Waiting for room ahead',
  refused: 'Blocked: the building ahead does not take this item',
  leads_nowhere: 'Blocked: leads nowhere',
};

export function Inspector({ tools, pictureOf }: { tools: ToolControls; pictureOf: PictureOf }) {
  const smith = useSettingsStore((settings) => settings.smith);
  const selected = useToolStore((tool) => tool.selected);
  const inspection = useHudStore((hud) => hud.inspection);
  if (!selected) return null;
  const { name, description, category, allSides } = BUILDINGS[selected.type];

  return (
    // Between the bars, however many lines they take.
    <div data-smith={smith || undefined} className="above-smith relative min-h-0 flex-1">
      <aside
        aria-label="Selected building"
        className="pointer-events-auto absolute top-2 right-2 max-h-[calc(100%-1rem)] w-60 overflow-y-auto panel p-1 [scrollbar-color:var(--color-bronze)_transparent]"
      >
        {/* Side by side: the lower this is, the less of the map it covers. */}
        <div className="flex items-center gap-2">
          <Sprite name={pictureOf(selected.type)} size={3.5} />
          <div>
            <h2 className="font-title text-[1.15em]">{name}</h2>
            <p className="text-bone/70">{description}</p>
          </div>
        </div>
        {/* Above the cargo, which may be a long list. */}
        {selected.type === 'gate' && (
          <p className="mt-1">Cargo arrives in the Core. It pays for construction.</p>
        )}
        <dl className="mt-1 border-t border-bronze/50 pt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
          <Row label="Position">
            <span data-testid="position">
              {selected.x}, {selected.y}
            </span>
          </Row>
          {category !== 'landmark' && !allSides && (
            <Row label="Facing">
              <span data-testid="facing">{FACING[selected.rotation]}</span>
            </Row>
          )}
          {inspection?.id === selected.id && (
            <Details type={selected.type} inspection={inspection} />
          )}
        </dl>
        {inspection?.id === selected.id && inspection.kind === 'machine' && (
          <RecipeChoice selected={selected} current={inspection.recipeId} tools={tools} />
        )}
        {inspection?.kind === 'engine' && <Overload tools={tools} />}
        {inspection?.kind === 'pad' && inspection.landing && (
          <Landing problem={inspection.landing} tools={tools} />
        )}
        {(inspection?.kind === 'lab' ||
          (inspection?.kind === 'machine' && !isDemonType(selected.type))) && (
          <Button className="mt-2" onClick={() => tools.toggleSelectedMachine()}>
            {inspection.status === 'disabled' ? 'Switch on' : 'Switch off'}
          </Button>
        )}
      </aside>
    </div>
  );
}

const fuelNames = (type: BuildingType) =>
  (BUILDINGS[type].generator?.fuels ?? []).map((item) => ITEMS[item].name).join(' or ');

function Details({ type, inspection }: { type: BuildingType; inspection: Inspection }) {
  const progress = useProgress();
  switch (inspection.kind) {
    case 'engine':
    case 'dead_engine':
      return null;
    case 'heater':
      return (
        <>
          <Row label="Status">
            <span data-testid="building-status">
              {inspection.lit
                ? 'Warms the ground around it'
                : `Cold: waiting for ${ITEMS[HEATER.fuel].name}`}
            </span>
          </Row>
          <Row label="Fuel">
            <ItemList items={inspection.fuel} />
          </Row>
        </>
      );
    case 'lab':
      return <Lab lab={inspection} />;
    case 'gate':
      return <Gate gate={inspection} />;
    case 'pad':
      return <Pad pad={inspection} />;
    case 'core':
      return (
        <Row label="Stock">
          <ItemList items={inspection.stock} />
        </Row>
      );
    case 'pole':
      return <Network network={inspection.network} />;
    case 'ward':
      return (
        <>
          <Row label="Status">
            <span data-testid="building-status">
              {inspection.holds
                ? 'Holds the corruption back'
                : 'Powerless: it needs an Infernal Pole nearby and a fuelled Infernal Generator.'}
            </span>
          </Row>
          <Row label="Power">{inspection.powerKW} kW infernal, always</Row>
          <Network network={inspection.network} />
        </>
      );
    case 'generator':
      return (
        <>
          <Row label="Status">
            <span data-testid="building-status">
              {inspection.fuelled ? 'Ready' : `Stopped: waiting for ${fuelNames(type)}`}
            </span>
          </Row>
          <Row label="Makes">up to {inspection.capacityKW} kW</Row>
          <Row label="Fuel">
            <ItemList items={inspection.fuel} />
          </Row>
          <Network network={inspection.network} />
        </>
      );
    case 'storage':
      return (
        <>
          <Row label="Filled">
            {inspection.count} / {inspection.capacity}
          </Row>
          <Row label="Contents">
            <ItemList items={inspection.items} />
          </Row>
        </>
      );
    case 'transport':
      return (
        <>
          <Row label="Status">
            <span data-testid="building-status">{CONVEYOR_STATUS[inspection.status]}</span>
          </Row>
          <Row label="Carries">
            <ItemList items={inspection.items} />
          </Row>
        </>
      );
    case 'machine':
      return (
        <>
          <Row label="Status">
            <span data-testid="building-status">
              {inspection.status === 'no_power' && inspection.powerKind === 'infernal'
                ? 'Stopped: no infernal power. It needs an Infernal Pole nearby and a fuelled Infernal Generator.'
                : MACHINE_STATUS[inspection.status]}
            </span>
          </Row>
          <Row label="Recipe">
            {inspection.recipeId ? RECIPES[inspection.recipeId]?.name : 'None yet'}
          </Row>
          {inspection.field && (
            <Row label="Field">
              <span data-testid="field">{fieldText(inspection.field)}</span>
            </Row>
          )}
          {inspection.powerKW > 0 && (
            <Row label="Power">
              {Math.round(inspection.power * 100)}% of {inspection.powerKW} kW
              {inspection.powerKind === 'infernal' && ' infernal'}
            </Row>
          )}
          {inspection.corrupted && (
            <Row label="Ground">
              <span data-testid="ground">
                Corrupted:{' '}
                {isDemonType(type)
                  ? `${CORRUPTION.demonPercent - 100}% faster`
                  : `works at ${corruptedPercent(progress)}% speed`}
              </span>
            </Row>
          )}
          {inspection.feed && (
            <Row label="Eats">
              <ItemList items={inspection.feed} />
            </Row>
          )}
          <Row label="Progress">
            <ProgressBar value={inspection.progress} />
          </Row>
          <Row label="Input">
            <ItemList items={inspection.input} />
          </Row>
          <Row label="Output">
            <ItemList items={inspection.output} />
          </Row>
        </>
      );
  }
}

function Lab({ lab }: { lab: Extract<Inspection, { kind: 'lab' }> }) {
  const progress = useProgress();
  return (
    <>
      <Row label="Status">
        <span data-testid="building-status">
          {lab.status === 'no_records' && lab.missing.length > 0
            ? `Stopped: waiting for ${lab.missing.map((item) => ITEMS[item].name).join(' and ')}`
            : LAB_STATUS[lab.status]}
        </span>
      </Row>
      <Row label="Research">{lab.technology ? TECHNOLOGIES[lab.technology].name : 'None yet'}</Row>
      <Row label="Power">
        {Math.round(lab.power * 100)}% of {lab.powerKW} kW
      </Row>
      {lab.corrupted && (
        <Row label="Ground">
          <span data-testid="ground">Corrupted: works at {corruptedPercent(progress)}% speed</span>
        </Row>
      )}
      <Row label="Progress">
        <ProgressBar value={lab.progress} />
      </Row>
      <Row label="Records">
        <ItemList items={lab.records} />
      </Row>
    </>
  );
}

/** What it still lacks, and then what it holds. */
function Gate({ gate }: { gate: Extract<Inspection, { kind: 'gate' }> }) {
  const isBuilt = gate.built.every(({ count, needed }) => count >= needed);
  return (
    <>
      <Row label="Status">
        <span data-testid="building-status">
          {!isBuilt
            ? 'Not built up: lead its parts to any side. It takes nothing else.'
            : gate.count < gate.capacity
              ? 'Built. It takes any item as cargo, on every side.'
              : 'Full. It takes no more.'}
        </span>
      </Row>
      <Row label="Parts">
        <ul className="tabular-nums">
          {gate.built.map(({ item, count, needed }) => (
            <li key={item}>
              {ITEMS[item].name} {count} / {needed}
            </li>
          ))}
        </ul>
      </Row>
      {isBuilt && (
        <Row label="Cargo">
          <span className="tabular-nums">
            {gate.count.toLocaleString('en')} / {gate.capacity.toLocaleString('en')}
          </span>
          <ItemList items={gate.cargo} />
        </Row>
      )}
    </>
  );
}

type PadInspection = Extract<Inspection, { kind: 'pad' }>;

const total = (items: readonly { count: number }[]) =>
  items.reduce((sum, { count }) => sum + count, 0);

function bargeText({ barge, seconds, waitsFor, linked }: PadInspection): string {
  if (barge === null) return linked ? 'Served by a barge from home' : 'No pad at home is free';
  if (barge === 'going') return `On its way out, ${seconds} s left`;
  if (barge === 'returning') return `On its way back, ${seconds} s left`;
  switch (waitsFor) {
    case 'partner':
      return 'Waiting: there is no free pad to fly to';
    case 'fuel':
      return `Waiting for ${BARGE.fuelPerTrip} ${ITEMS[BARGE.fuel].name}, by the port with the flame`;
    case 'unloading':
      return `Waiting ${barge === 'home' ? 'here' : 'there'} to unload: lead away what arrived`;
    default:
      return 'Waiting for something to carry';
  }
}

function Pad({ pad }: { pad: PadInspection }) {
  const { barge, fuel, load, outgoing, incoming, cargo } = pad;
  return (
    <>
      <Row label="Barge">
        <span data-testid="building-status">{bargeText(pad)}</span>
      </Row>
      {barge && (
        <>
          <Row label="Fuel">
            {fuel} / {BARGE.fuelStore}
          </Row>
          <Row label="Carries">
            <ItemList items={cargo} />
          </Row>
        </>
      )}
      <Row label="To go">
        {total(outgoing)} / {load}
        <ItemList items={outgoing} />
      </Row>
      <Row label="Arrived">
        {total(incoming)} / {load}
        <ItemList items={incoming} />
      </Row>
    </>
  );
}

const LANDING_PROBLEMS: Record<Exclude<NonNullable<PadInspection['landing']>, 'ready'>, string> = {
  no_fuel: `The barge needs ${BARGE.fuelPerTrip} ${ITEMS[BARGE.fuel].name}, by the port with the flame.`,
  cannot_afford:
    'The Core does not hold enough. What a new factory starts with has to stay here as well.',
};

/** The first flight takes what a second base starts with. */
function Landing({
  problem,
  tools,
}: {
  problem: NonNullable<PadInspection['landing']>;
  tools: ToolControls;
}) {
  return (
    <div className="mt-2 border-t border-bronze/50 pt-2">
      <p>
        The first flight takes {describeItems(LANDING_STOCK)} from the Core, for a second base on{' '}
        {PLANETS.frozen.name}.
      </p>
      {problem !== 'ready' && <p className="mt-1 text-bone/70">{LANDING_PROBLEMS[problem]}</p>}
      <Button className="mt-2" disabled={problem !== 'ready'} onClick={() => tools.land()}>
        Land on {PLANETS.frozen.name}
      </Button>
    </div>
  );
}

function Network({ network }: { network: PowerSummary | null }) {
  return (
    <Row label="Network">
      {network ? `${network.demandKW} of ${network.supplyKW} kW used` : 'No pole nearby'}
    </Row>
  );
}

function RecipeChoice({
  selected,
  current,
  tools,
}: {
  selected: PlacedBuilding;
  current: string | null;
  tools: ToolControls;
}) {
  const progress = useProgress();
  const { type } = selected;
  if (!isMachineType(type) || BUILDINGS[type].machine?.recipeFrom !== 'player') return null;
  return (
    <div role="group" aria-label="Recipe" className="mt-2 flex flex-col gap-1">
      {offeredRecipes(type, progress).map(([id, { name, inputs }]) => (
        <Button
          key={id}
          aria-pressed={current === id}
          className="text-left whitespace-normal!"
          disabled={!isRecipeOpen(id, progress)}
          onClick={() => tools.setSelectedRecipe(id)}
        >
          {name}
          <span className="block text-bone/70">{describeItems(inputs)}</span>
          {!isRecipeOpen(id, progress) && (
            <span className="block">{opensWhen(recipeOpenedBy(id))}</span>
          )}
        </Button>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-bone/70">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Progress"
      aria-valuenow={Math.round(value * 100)}
      className="mt-1 h-2 border border-bronze"
    >
      <div className="h-full bg-bone" style={{ width: `${value * 100}%` }} />
    </div>
  );
}
