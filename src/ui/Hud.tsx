import { useState } from 'react';
import type { PowerKind } from '../shared/building';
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
import { SaveNoticeBar, SavesPanel } from './Saves';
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
  tools,
  ...panels
}: { clock: ClockControls; tools: ToolControls } & PanelControls) {
  return (
    <div className="flex h-full flex-col text-xs text-bone select-none">
      <TopBar clock={clock} {...panels} />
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
  saves,
  volume,
  settings,
  research,
}: { clock: ClockControls } & PanelControls) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const toggle = (name: Panel) => setPanel(panel === name ? null : name);
  const insight = useHudStore((hud) => hud.insight);
  const tick = useHudStore((hud) => hud.tick);
  const paused = useHudStore((hud) => hud.paused);
  const speed = useHudStore((hud) => hud.speed);

  return (
    <header className="pointer-events-auto flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 border-b border-bronze/50 bg-iron/95 px-3 py-0.5 whitespace-nowrap">
      <h1 className="font-semibold tracking-widest uppercase">Feed The Engine</h1>
      <EngineStatus />
      <PowerStatus kind="normal" name="Power" />
      <PowerStatus kind="infernal" name="Infernal" />
      {/* Together, so that they stay on the right when the bar takes two lines. */}
      <div className="ml-auto flex items-center gap-4">
        <span className="tabular-nums">
          Tick <span data-testid="tick">{tick}</span>
        </span>
        <div className="relative flex gap-1">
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
