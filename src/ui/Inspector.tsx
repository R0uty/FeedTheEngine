import type { ReactNode } from 'react';
import { BUILDINGS } from '../data/buildings';
import { CORRUPTION } from '../data/corruption';
import { isRecipeOpen, recipeOpenedBy } from '../data/progression';
import { RECIPES, recipesOf } from '../data/recipes';
import { ITEMS } from '../data/resources';
import {
  isDemonType,
  isMachineType,
  type BuildingType,
  type PlacedBuilding,
  type Rotation,
} from '../shared/building';
import type { ConveyorStatus, Inspection, MachineStatus, PowerSummary } from '../shared/hud';
import type { ToolControls } from '../shared/tools';
import { Button } from './Button';
import { opensWhen } from './guideText';
import { useHudStore } from './hudStore';
import { describeItems, ItemList } from './ItemList';
import { useToolStore } from './toolStore';
import { useProgress } from './useProgress';

const FACING: Record<Rotation, string> = { 0: 'east', 1: 'south', 2: 'west', 3: 'north' };

const MACHINE_STATUS: Record<MachineStatus, string> = {
  working: 'Working',
  low_power: 'Slow: not enough power',
  no_power: 'Stopped: no power. It needs a pole nearby and a fuelled generator.',
  starving: 'Starving: lead Refined Essence to one of its inputs',
  no_recipe: 'Stopped: choose what it should make',
  no_input: 'Stopped: waiting for items',
  output_full: 'Stopped: output is full. Lead a conveyor away from its output.',
  disabled: 'Switched off',
};

const CONVEYOR_STATUS: Record<ConveyorStatus, string> = {
  empty: 'Empty',
  moving: 'Moving',
  waiting: 'Waiting for room ahead',
  refused: 'Blocked: the building ahead does not take this item',
  leads_nowhere: 'Blocked: leads nowhere',
};

export function Inspector({ tools }: { tools: ToolControls }) {
  const selected = useToolStore((tool) => tool.selected);
  const inspection = useHudStore((hud) => hud.inspection);
  if (!selected) return null;
  const { name, description } = BUILDINGS[selected.type];

  return (
    // Below the bars, however many lines they take.
    <div className="relative">
      <aside
        aria-label="Selected building"
        className="pointer-events-auto absolute top-2 right-2 w-56 border border-bronze/50 bg-iron/95 p-2"
      >
        <h2 className="font-semibold">{name}</h2>
        <p className="mt-1 text-bone/70">{description}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
          <Row label="Position">
            <span data-testid="position">
              {selected.x}, {selected.y}
            </span>
          </Row>
          {BUILDINGS[selected.type].category !== 'landmark' && (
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
        {inspection?.kind === 'machine' && !isDemonType(selected.type) && (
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
  switch (inspection.kind) {
    case 'engine':
      return null;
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
                  : `works at ${CORRUPTION.machinePercent}% speed`}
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
      {recipesOf(type).map(([id, { name, inputs }]) => (
        <Button
          key={id}
          aria-pressed={current === id}
          className="text-left whitespace-normal"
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
