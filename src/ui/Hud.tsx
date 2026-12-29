import { useState } from 'react';
import { PLANETS } from '../data/planets';
import type { PowerKind } from '../shared/building';
import { PLANET_IDS } from '../shared/planet';
import type { ViewControls } from '../shared/view';
import { SPEEDS, type ClockControls } from '../shared/hud';
import type { SaveControls } from '../shared/savesModel';
import type { ToolControls } from '../shared/tools';
import type { SettingsControls } from '../shared/settings';
import type { ResearchControls } from '../shared/technology';
import type { VolumeControls } from '../shared/volume';
import { BuildBar } from './BuildBar';
import { Button } from './Button';
import { EngineStatus } from './EngineStatus';
import { useHudStore } from './hudStore';
import { Confirm, SaveNoticeBar, SavesPanel } from './Saves';
import { useSavesStore } from './savesStore';
import { InsightPanel } from './InsightPanel';
import { SettingsPanel } from './SettingsPanel';
import { StockBar } from './StockBar';
import { Inspector } from './Inspector';

interface PanelControls {
  saves: SaveControls;
  volume: VolumeControls;
  settings: SettingsControls;
  research: ResearchControls;
}

export function Hud({
  clock,
  view,
  tools,
  ...panels
}: { clock: ClockControls; view: ViewControls; tools: ToolControls } & PanelControls) {
  return (
    <div className="flex h-full flex-col text-xs text-bone select-none">
      <TopBar clock={clock} view={view} {...panels} />
      <StockBar />
      <SaveNoticeBar saves={panels.saves} />
      <Inspector tools={tools} />
      <BuildBar tools={tools} />
    </div>
  );
}

type Panel = 'insight' | 'saves' | 'settings';

function TopBar({
  clock,
  view,
  saves,
  volume,
  settings,
  research,
}: { clock: ClockControls; view: ViewControls } & PanelControls) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const toggle = (name: Panel) => setPanel(panel === name ? null : name);
  const insight = useHudStore((hud) => hud.insight);
  const tick = useHudStore((hud) => hud.tick);
  const paused = useHudStore((hud) => hud.paused);
  const speed = useHudStore((hud) => hud.speed);

  return (
    <header className="pointer-events-auto flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 border-b border-bronze/50 bg-iron/95 px-3 py-0.5 whitespace-nowrap">
      <h1 className="font-semibold tracking-widest uppercase">Feed The Engine</h1>
      <PlanetSwitch view={view} />
      <EngineStatus />
      <PowerStatus kind="normal" name="Power" />
      <PowerStatus kind="infernal" name="Infernal" />
      {/* Together, so that they stay on the right when the bar takes two lines. */}
      <div className="ml-auto flex items-center gap-4">
        <span className="tabular-nums">
          Tick <span data-testid="tick">{tick}</span>
        </span>
        <div className="relative flex gap-1">
          <MenuButton saves={saves} />
          <Button
            className="tabular-nums"
            aria-expanded={panel === 'insight'}
            onClick={() => toggle('insight')}
          >
            Insight {insight}
          </Button>
          <Button aria-expanded={panel === 'saves'} onClick={() => toggle('saves')}>
            Saves
          </Button>
          <Button aria-expanded={panel === 'settings'} onClick={() => toggle('settings')}>
            Settings
          </Button>
          {panel === 'insight' && <InsightPanel controls={research} />}
          {panel === 'saves' && <SavesPanel controls={saves} />}
          {panel === 'settings' && <SettingsPanel controls={settings} volume={volume} />}
        </div>
        <Button className="w-16" title="Space" onClick={() => clock.togglePause()}>
          {paused ? 'Resume' : 'Pause'}
        </Button>
        <div role="group" aria-label="Speed" className="flex gap-1">
          {SPEEDS.map((option) => (
            <Button
              key={option}
              aria-pressed={!paused && speed === option}
              onClick={() => clock.setSpeed(option)}
            >
              {option}x
            </Button>
          ))}
        </div>
      </div>
    </header>
  );
}

/** Back to the start. Asks first only if the game would be lost, as nothing can be saved. */
function MenuButton({ saves }: { saves: SaveControls }) {
  const enabled = useSavesStore((model) => model.enabled);
  return enabled ? (
    <Button onClick={() => void saves.toMenu()}>Menu</Button>
  ) : (
    <Confirm label="Menu" question="Lose this game?" disabled={false} act={() => saves.toMenu()} />
  );
}

/** Only once there is a second planet to look at. */
function PlanetSwitch({ view }: { view: ViewControls }) {
  const landed = useHudStore((hud) => hud.landed);
  const planet = useHudStore((hud) => hud.planet);
  if (!landed) return null;
  return (
    <div role="group" aria-label="Planet" className="flex gap-1">
      {PLANET_IDS.map((id) => (
        <Button key={id} title="M" aria-pressed={planet === id} onClick={() => view.show(id)}>
          {PLANETS[id].name}
        </Button>
      ))}
    </div>
  );
}

function PowerStatus({ kind, name }: { kind: PowerKind; name: string }) {
  const power = useHudStore((hud) => hud.power[kind]);
  if (!power) return null;
  return (
    <span className="tabular-nums" data-testid={`power-${kind}`}>
      {/* Its place is always kept, or the bar would jump whenever a shortage comes and goes. */}
      <strong
        className={power.shortage ? undefined : 'invisible'}
        title="Shortage: machines run slowly"
      >
        ▼{' '}
      </strong>
      {name} {power.demandKW} / {power.supplyKW} kW
    </span>
  );
}
