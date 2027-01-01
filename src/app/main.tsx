import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createWorldView } from '../game/createWorldView';
import { PLACES } from '../data/journey';
import { drawPlanet } from '../game/planetDiscs';
import { pictureOf } from '../game/look';
import { Sound } from '../game/sound';
import { Tools } from '../game/tools';
import { Farewell } from '../game/farewell';
import { openSaveStore, type SaveStore } from '../saves/saveStore';
import type { Choice } from '../shared/menu';
import type { SaveNotice } from '../shared/savesModel';
import { PLANET_NUMBERS, type Sky, type StarSystem } from '../shared/planet';
import type { Settings, SettingsControls } from '../shared/settings';
import type { ResearchControls } from '../shared/technology';
import type { VolumeControls } from '../shared/volume';
import { Simulation } from '../simulation/simulation';
import { placeProblem } from '../simulation/departure';
import { makePlanet } from '../world/belt';
import { characterOf } from '../world/character';
import { choosePlace } from '../world/landing';
import { groundIn, makeSystem, starOf } from '../world/system';
import { FarewellScreen } from '../ui/Departure';
import { Hud } from '../ui/Hud';
import { Menu } from '../ui/Menu';
import { NextPlanet, type Whereabouts } from '../ui/StarMapScreens';
import { useHudStore } from '../ui/hudStore';
import { useSavesStore } from '../ui/savesStore';
import { useSettingsStore } from '../ui/settingsStore';
import { useToolStore } from '../ui/toolStore';
import { useVolumeStore } from '../ui/volumeStore';
import { useWorldStore } from '../ui/worldStore';
import { approach } from './approach';
import { summaryOf } from './arrival';
import { forgetCarried, putCarried, readCarried } from './carried';
import { GameLoop } from './gameLoop';
import { SaveKeeper } from './saveKeeper';
import { loadSettings, storeSettings } from './settingsStorage';
import { isOnlyTab } from './tabLock';
import { ViewedPlanet } from './viewedPlanet';
import { loadVolume, storeVolume } from './volumeStorage';
import './styles.css';

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element;
}

if (!document.createElement('canvas').getContext('webgl2')) {
  const message = document.createElement('p');
  message.role = 'alert';
  message.className = 'p-8 text-bone';
  message.textContent =
    'Feed The Engine needs WebGL 2. Turn on hardware acceleration or try another browser.';
  requireElement('hud').append(message);
  throw new Error('WebGL 2 is not available');
}

const sky: Sky = {
  system: makeSystem,
  star: starOf,
  character: ({ seed }) => characterOf(seed, 'home'),
  draw: drawPlanet,
  approach: (element, planet) => approach(element, planet, useSettingsStore.getState().calmEffects),
};
const randomNumber = () => {
  const { least, most } = PLANET_NUMBERS;
  return least + Math.floor(Math.random() * (most - least + 1));
};

const AUTOSAVE_MS = 60_000;
/** Which save to open after the page starts again. */
const OPEN_KEY = 'open-save';

/**
 * `?benchmark=factory` opens the large factory of the benchmark, during development only, and
 * `?benchmark=belt` the same on a ball. They neither load nor save, or they would replace a real game.
 */
const benchmark = import.meta.env.DEV && /^\?benchmark=(factory|belt)$/.exec(location.search)?.[1];

let store: SaveStore | null = null;
let reason: SaveNotice = { kind: 'unavailable' };
if (!benchmark) {
  if (await isOnlyTab()) store = await openSaveStore().catch(() => null);
  else reason = { kind: 'open_elsewhere' };
}
const keeper = new SaveKeeper({
  store,
  reason,
  fresh: () => {
    const system = makeSystem(randomNumber());
    const planet = system.planets.findIndex(({ kind }) => kind === 'ordinary');
    const { seed = 0, kind = 'ordinary' } = system.planets[planet] ?? {};
    return groundIn(system, planet, choosePlace(makePlanet(seed, kind)));
  },
  now: Date.now,
  newId: () => `${Date.now()}-${randomNumber()}`,
  publish: (model) => useSavesStore.setState(model),
  leave: (target) => {
    if (target) sessionStorage.setItem(OPEN_KEY, target);
    location.reload();
  },
  handOver: (game) => {
    putCarried(game);
    location.reload();
  },
});
/** The next planet, if one was just left. */
let carried = benchmark ? null : readCarried();
if (carried) {
  const found = await keeper.lookUp(carried);
  // Once it is stored, nothing needs the text any more.
  if (found !== 'new') forgetCarried();
  if (found === 'over') carried = null;
}
let requested: string | null = null;
if (store) {
  requested = sessionStorage.getItem(OPEN_KEY);
  sessionStorage.removeItem(OPEN_KEY);
}

const siteData = () => localStorage;
useVolumeStore.setState(loadVolume(siteData));
const sound = new Sound(useVolumeStore.getState());
const volume: VolumeControls = {
  set(kind, value) {
    useVolumeStore.setState({ [kind]: value });
    sound.setVolume(useVolumeStore.getState());
    storeVolume(siteData, useVolumeStore.getState());
  },
};
const applySettings = (settings: Settings) => {
  useSettingsStore.setState(settings);
  // All sizes of the HUD are given in `rem`, so they follow this one.
  document.documentElement.style.fontSize = `${settings.interfaceSize}%`;
};
applySettings(loadSettings(siteData));
const settings: SettingsControls = {
  change(change) {
    applySettings({ ...useSettingsStore.getState(), ...change });
    storeSettings(siteData, useSettingsStore.getState());
  },
};
const root = createRoot(requireElement('hud'));

/** Nothing of a game exists while the menu is open. It closes once the game that was chosen is there. */
async function askInMenu(): Promise<Simulation> {
  await keeper.list();
  return new Promise((resolve) => {
    let isStarting = false;
    const start = async (choice: Choice) => {
      if (isStarting) throw new Error('A game is starting already');
      isStarting = true;
      try {
        resolve(await keeper.start(choice));
      } catch (error) {
        isStarting = false;
        throw error;
      }
    };
    root.render(
      <StrictMode>
        <Menu
          controls={{
            start(choice) {
              // The menu can still be seen meanwhile. Another click on it means nothing.
              if (isStarting) return;
              // The keeper tells the player.
              start(choice).catch((error: unknown) =>
                console.error('Could not open the save.', error),
              );
            },
            async land(system, planet, at) {
              const chosen = system.planets[planet];
              const problem = chosen && placeProblem(chosen, at);
              if (problem) return problem;
              await start({ kind: 'new', ground: groundIn(system, planet, at) });
              return null;
            },
            check: (key) => keeper.check(key),
            randomSystem: randomNumber,
          }}
          saves={keeper}
          volume={volume}
          settings={settings}
          pictureOf={pictureOf}
          sky={sky}
        />
      </StrictMode>,
    );
  });
}

const simulation = benchmark
  ? new Simulation((await import('./benchmarkFactory')).benchmarkFactory(benchmark === 'belt'))
  : carried
    ? await keeper.start({ kind: 'carry_on', ...carried })
    : requested
      ? await keeper.start({ kind: 'load', key: requested })
      : await askInMenu();
// If it was not stored, not before it is open: until then, starting the page once more has to find it.
if (carried) forgetCarried();
/** What is seen of the end of a planet, once it has come. */
let farewell: Farewell | null = null;
let isChoosing = false;
const viewed = new ViewedPlanet(simulation, () => {
  tools.leave();
  loop.publishNow();
});
const loop = new GameLoop(
  simulation,
  () => tools.selected?.id ?? null,
  (hud) => useHudStore.setState(hud),
  () => viewed.id,
  () => tools.pointedField,
  leavePlanet,
);
const research: ResearchControls = {
  research(technologyId) {
    simulation.enqueue({ type: 'research', technologyId }, ({ ok }) => {
      sound.play(ok ? 'place' : 'refuse', 0.7);
      loop.publishNow();
    });
  },
};
const tools: Tools = new Tools(
  viewed,
  (model) => {
    useToolStore.setState(model);
    loop.publishNow();
  },
  () => sound.play('refuse', 0.6),
  () => keeper.saveBeforeLeaving(),
);

const world = requireElement('world');
useWorldStore.setState({ isBall: viewed.world.grid.wraps });
const worldView = createWorldView({
  element: world,
  source: viewed,
  sound,
  tools,
  togglePause: () => loop.togglePause(),
  switchPlanet: () => viewed.showOther(),
  tickFraction: () => loop.tickFraction,
  settings: () => useSettingsStore.getState(),
  onPicturesMissing: () => useWorldStore.setState({ arePicturesMissing: true }),
  isCountingDown: () => simulation.state.journey?.countdown != null,
  farewell: () => farewell?.now ?? null,
});
root.render(
  <StrictMode>
    <Hud
      clock={loop}
      view={viewed}
      tools={tools}
      saves={keeper}
      volume={volume}
      settings={settings}
      research={research}
      pictureOf={pictureOf}
      sky={sky}
      whereabouts={whereabouts()}
      summary={keeper.hasCarriedOn ? summaryOf(simulation.state) : null}
    />
  </StrictMode>,
);

function whereabouts(): Whereabouts | null {
  const { journey } = simulation.state;
  // A copy, as the game changes its own.
  return (
    journey && {
      system: structuredClone(journey.system) as StarSystem,
      planet: journey.planet,
      map: simulation.state.map === 'belt' ? 'belt' : 'round',
      leadsOn: !!PLACES[journey.place + 1],
    }
  );
}

/** The planet is no more. The page starts again on the one that the player chooses. */
function chooseNext(): void {
  const where = whereabouts();
  if (!where) return;
  // At once, so that no frame shows neither the world nor what comes after it.
  flushSync(() =>
    root.render(
      <StrictMode>
        <NextPlanet
          system={where.system}
          planet={where.planet}
          sky={sky}
          saves={keeper}
          land={(planet, at) => keeper.carryOn(planet, at)}
        />
      </StrictMode>,
    ),
  );
  worldView.stop();
}

/** The countdown is over: the planet breaks up, and then the player chooses the next one. */
function leavePlanet(): void {
  farewell = new Farewell(useSettingsStore.getState().calmEffects);
  tools.leave();
  // Whoever closes the page now gets here again.
  void keeper.autosave();
  root.render(
    <StrictMode>
      <FarewellScreen name={useHudStore.getState().journey?.name ?? ''} saves={keeper} />
    </StrictMode>,
  );
}

setInterval(() => void keeper.autosave(), AUTOSAVE_MS);
document.addEventListener('visibilitychange', () => {
  loop.setHidden(document.hidden);
  farewell?.hold();
  sound.setHidden(document.hidden);
  // Also happens when the tab or the browser is closed.
  if (document.hidden) void keeper.autosave();
});
loop.setHidden(document.hidden);
sound.setHidden(document.hidden);

function onFrame(nowMs: number): void {
  loop.frame(nowMs);
  // Not before the scene can show it.
  if (world.ariaBusy === 'false') farewell?.frame(nowMs);
  if (farewell?.isOver && !isChoosing) {
    isChoosing = true;
    chooseNext();
  }
  requestAnimationFrame(onFrame);
}
requestAnimationFrame(onFrame);
