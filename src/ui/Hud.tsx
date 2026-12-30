import { KINDS } from '../data/kinds';
import { useEffect, useState } from 'react';
import { PLANETS } from '../data/planets';
import type { PowerKind } from '../shared/building';
import { PLANET_IDS } from '../shared/planet';
import type { ViewControls } from '../shared/view';
import { SPEEDS, type ClockControls, type DepartureSummary } from '../shared/hud';
import type { SaveControls } from '../shared/savesModel';
import type { ToolControls } from '../shared/tools';
import type { SettingsControls } from '../shared/settings';
import type { ResearchControls } from '../shared/technology';
import type { VolumeControls } from '../shared/volume';
import { BuildBar } from './BuildBar';
import { Button } from './Button';
import { Icon } from './Icon';
import { Countdown, Summary } from './Departure';
import { EngineStatus } from './EngineStatus';
import { useHudStore } from './hudStore';
import { Confirm, SaveNoticeBar, SavesPanel } from './Saves';
import { useSavesStore } from './savesStore';
import { InsightPanel } from './InsightPanel';
import { Manual } from './Manual';
import { SettingsPanel } from './SettingsPanel';
import type { PictureOf } from './Sprite';
import type { DrawPlanet } from './StarMap';
import { KindSign } from './KindSign';
import { kindText } from './planetText';
import { StarMapPanel, type Whereabouts } from './StarMapScreens';
import { StockBar } from './StockBar';
import { Inspector } from './Inspector';
import { useProgress } from './useProgress';

interface PanelControls {
  saves: SaveControls;
  volume: VolumeControls;
  settings: SettingsControls;
  research: ResearchControls;
  pictureOf: PictureOf;
}

export function Hud({
  clock,
  view,
  tools,
  summary,
  whereabouts,
  drawPlanet,
  ...panels
}: {
  clock: ClockControls;
  view: ViewControls;
  tools: ToolControls;
  /** Of the planet that was just left. */
  summary: DepartureSummary | null;
  /** `null` in a linked game, which has no star map. */
  whereabouts: Whereabouts | null;
  drawPlanet: DrawPlanet;
} & PanelControls) {
  return (
    <div className="hud flex h-full flex-col text-xs text-bone select-none">
      <TopBar
        clock={clock}
        view={view}
        whereabouts={whereabouts}
        drawPlanet={drawPlanet}
        {...panels}
      />
      <StockBar />
      <SaveNoticeBar saves={panels.saves} />
      {summary && <Summary summary={summary} />}
      <Inspector tools={tools} pictureOf={panels.pictureOf} />
      <BuildBar tools={tools} pictureOf={panels.pictureOf} />
    </div>
  );
}

type Panel = 'map' | 'insight' | 'saves' | 'settings' | 'manual';

function TopBar({
  clock,
  view,
  saves,
  volume,
  settings,
  research,
  pictureOf,
  whereabouts,
  drawPlanet,
}: {
  clock: ClockControls;
  view: ViewControls;
  whereabouts: Whereabouts | null;
  drawPlanet: DrawPlanet;
} & PanelControls) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const toggle = (name: Panel) => setPanel(panel === name ? null : name);
  const progress = useProgress();
  const insight = useHudStore((hud) => hud.insight);
  const tick = useHudStore((hud) => hud.tick);
  const paused = useHudStore((hud) => hud.paused);
  const speed = useHudStore((hud) => hud.speed);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'F1') return;
      // Browsers open their own help with it.
      event.preventDefault();
      if (!event.repeat) setPanel((open) => (open === 'manual' ? null : 'manual'));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="pointer-events-auto relative flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 border-b border-bronze/50 bg-iron/95 px-3 py-0.5 whitespace-nowrap">
      <h1 className="font-title tracking-wider">Feed The Engine</h1>
      <PlanetSwitch view={view} />
      <PlaceName />
      <Countdown />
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
          {whereabouts && (
            <Button
              aria-label="Star map"
              title="Star map"
              aria-expanded={panel === 'map'}
              onClick={() => toggle('map')}
            >
              <Icon name="map" />
            </Button>
          )}
          <Button
            className="tabular-nums"
            aria-expanded={panel === 'insight'}
            onClick={() => toggle('insight')}
          >
            Insight {insight}
          </Button>
          <Button
            aria-label="Saves"
            title="Saves"
            aria-expanded={panel === 'saves'}
            onClick={() => toggle('saves')}
          >
            <Icon name="saves" />
          </Button>
          <Button
            aria-label="Settings"
            title="Settings"
            aria-expanded={panel === 'settings'}
            onClick={() => toggle('settings')}
          >
            <Icon name="settings" />
          </Button>
          <Button
            aria-label="Manual"
            title="Manual (F1)"
            aria-expanded={panel === 'manual'}
            onClick={() => toggle('manual')}
          >
            <Icon name="manual" />
          </Button>
          {panel === 'insight' && <InsightPanel controls={research} />}
          {panel === 'saves' && <SavesPanel controls={saves} />}
          {panel === 'settings' && <SettingsPanel controls={settings} volume={volume} />}
        </div>
        <Button
          aria-label={paused ? 'Resume' : 'Pause'}
          title={`${paused ? 'Resume' : 'Pause'} (Space)`}
          onClick={() => clock.togglePause()}
        >
          <Icon name={paused ? 'resume' : 'pause'} />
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
      {panel === 'map' && whereabouts && (
        <StarMapPanel {...whereabouts} drawPlanet={drawPlanet} onClose={() => setPanel(null)} />
      )}
      {/* Wider than the others, so its place follows from the whole bar and not from the buttons. */}
      {panel === 'manual' && (
        <Manual
          className="absolute top-full right-2 z-10 mt-1 h-[min(40rem,calc(100vh-14rem))] w-184 max-w-[calc(100%-1rem)] whitespace-normal"
          pictureOf={pictureOf}
          progress={progress}
          closeLabel="Close"
          onClose={() => setPanel(null)}
        />
      )}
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

/** The planet of a journey. There is never another one to look at. */
function PlaceName() {
  const name = useHudStore((hud) => hud.journey?.name);
  const kind = useHudStore((hud) => hud.journey?.kind);
  if (!name || !kind) return null;
  return (
    <span
      className="flex items-center gap-1"
      title={`${KINDS[kind].name} planet. ${kindText(kind)}`}
    >
      <KindSign kind={kind} />
      <span data-testid="place">{name}</span>
    </span>
  );
}

/** Only once there is a second planet to look at, as linked games have. */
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
