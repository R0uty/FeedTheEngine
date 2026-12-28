import type { ReactNode } from 'react';
import { BUILDINGS } from '../data/buildings';
import type { Rotation } from '../shared/building';
import type { ConveyorStatus, Inspection, MachineStatus } from '../shared/hud';
import type { ToolControls } from '../shared/tools';
import { Button } from './Button';
import { useHudStore } from './hudStore';
import { ItemList } from './ItemList';
import { useToolStore } from './toolStore';

const FACING: Record<Rotation, string> = { 0: 'east', 1: 'south', 2: 'west', 3: 'north' };

const MACHINE_STATUS: Record<MachineStatus, string> = {
  working: 'Working',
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
    <aside
      aria-label="Selected building"
      className="pointer-events-auto absolute top-10 right-2 w-56 border border-bronze/50 bg-iron/95 p-2"
    >
      <h2 className="font-semibold">{name}</h2>
      <p className="mt-1 text-bone/70">{description}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 tabular-nums">
        <Row label="Position">
          <span data-testid="position">
            {selected.x}, {selected.y}
          </span>
        </Row>
        {selected.type !== 'engine' && (
          <Row label="Facing">
            <span data-testid="facing">{FACING[selected.rotation]}</span>
          </Row>
        )}
        {inspection?.id === selected.id && <Details inspection={inspection} />}
      </dl>
      {inspection?.kind === 'machine' && (
        <Button className="mt-2" onClick={() => tools.toggleSelectedMachine()}>
          {inspection.status === 'disabled' ? 'Switch on' : 'Switch off'}
        </Button>
      )}
    </aside>
  );
}

function Details({ inspection }: { inspection: Inspection }) {
  switch (inspection.kind) {
    case 'engine':
      return null;
    case 'conveyor':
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
            <span data-testid="building-status">{MACHINE_STATUS[inspection.status]}</span>
          </Row>
          <Row label="Recipe">{inspection.recipe ?? 'Set by the first item'}</Row>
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
