import { useState } from 'react';
import { SPEEDS, type ClockControls } from '../shared/hud';
import type { SaveControls } from '../shared/savesModel';
import type { ToolControls } from '../shared/tools';
import type { VolumeControls } from '../shared/volume';
import { BuildBar } from './BuildBar';
import { Button } from './Button';
import { EngineStatus } from './EngineStatus';
import { useHudStore } from './hudStore';
import { SaveNoticeBar, SavesPanel } from './Saves';
import { SoundPanel } from './SoundPanel';
import { StockBar } from './StockBar';
import { Inspector } from './Inspector';

export function Hud({
  clock,
  tools,
  saves,
  volume,
}: {
  clock: ClockControls;
  tools: ToolControls;
  saves: SaveControls;
  volume: VolumeControls;
}) {
  return (
    <div className="flex h-full flex-col text-xs text-bone select-none">
      <TopBar clock={clock} saves={saves} volume={volume} />
      <StockBar />
      <SaveNoticeBar saves={saves} />
      <Inspector tools={tools} />
      <BuildBar tools={tools} />
    </div>
  );
}

function TopBar({
  clock,
  saves,
  volume,
}: {
  clock: ClockControls;
  saves: SaveControls;
  volume: VolumeControls;
}) {
  const [panel, setPanel] = useState<'saves' | 'sound' | null>(null);
  const toggle = (name: 'saves' | 'sound') => setPanel(panel === name ? null : name);
  const tick = useHudStore((hud) => hud.tick);
  const paused = useHudStore((hud) => hud.paused);
  const speed = useHudStore((hud) => hud.speed);

  return (
    <header className="pointer-events-auto flex h-8 items-center gap-4 border-b border-bronze/50 bg-iron/95 px-3">
      <h1 className="font-semibold tracking-widest uppercase">Feed The Engine</h1>
      <EngineStatus />
      <PowerStatus />
      <span className="ml-auto tabular-nums">
        Tick <span data-testid="tick">{tick}</span>
      </span>
      <div className="relative flex gap-1">
        <Button aria-expanded={panel === 'saves'} onClick={() => toggle('saves')}>
          Saves
        </Button>
        <Button aria-expanded={panel === 'sound'} onClick={() => toggle('sound')}>
          Sound
        </Button>
        {panel === 'saves' && <SavesPanel controls={saves} />}
        {panel === 'sound' && <SoundPanel controls={volume} />}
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
    </header>
  );
}

function PowerStatus() {
  const power = useHudStore((hud) => hud.power);
  if (!power) return null;
  return (
    <span className="tabular-nums" data-testid="power">
      Power {power.demandKW} / {power.supplyKW} kW
      {power.shortage && <strong className="ml-1.5">▼ Shortage</strong>}
    </span>
  );
}
