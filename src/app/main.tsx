import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createWorldView } from '../game/createWorldView';
import { pictureOf } from '../game/look';
import { Sound } from '../game/sound';
import { Tools } from '../game/tools';
import { openSaveStore, type SaveStore } from '../saves/saveStore';
import type { Choice } from '../shared/menu';
import type { SaveNotice } from '../shared/savesModel';
import { PLANET_NUMBERS } from '../shared/planet';
import type { Settings, SettingsControls } from '../shared/settings';
import type { ResearchControls } from '../shared/technology';
import type { VolumeControls } from '../shared/volume';
import { Simulation } from '../simulation/simulation';
import { characterOf, lookOf } from '../world/character';
import { Hud } from '../ui/Hud';
import { Menu } from '../ui/Menu';
import { useHudStore } from '../ui/hudStore';
import { useSavesStore } from '../ui/savesStore';
import { useSettingsStore } from '../ui/settingsStore';
import { useToolStore } from '../ui/toolStore';
import { useVolumeStore } from '../ui/volumeStore';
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

if (!document.createElement('canvas').getContext('webgl')) {
  const message = document.createElement('p');
  message.role = 'alert';
  message.className = 'p-8 text-bone';
  message.textContent =
    'Feed The Engine needs WebGL. Turn on hardware acceleration or try another browser.';
  requireElement('hud').append(message);
  throw new Error('WebGL is not available');
}

/** Benchmarks always run on the same square map. */
const BENCHMARK_SEED = 1;

const randomPlanet = () => {
  const { least, most } = PLANET_NUMBERS;
  return least + Math.floor(Math.random() * (most - least + 1));
};

const AUTOSAVE_MS = 60_000;
/** Which save to open after the page starts again. */
const OPEN_KEY = 'open-save';

/** During development only. Benchmarks neither load nor save, or they would replace a real game. */
const benchmark = import.meta.env.DEV && location.search.startsWith('?benchmark');

let store: SaveStore | null = null;
let reason: SaveNotice = { kind: 'unavailable' };
if (!benchmark) {
  if (await isOnlyTab()) store = await openSaveStore().catch(() => null);
  else reason = { kind: 'open_elsewhere' };
}
const keeper = new SaveKeeper({
  store,
  reason,
  fresh: () => ({ seed: randomPlanet(), map: 'round' }),
  now: Date.now,
  newId: () => `${Date.now()}-${randomPlanet()}`,
  publish: (model) => useSavesStore.setState(model),
  leave: (target) => {
    if (target) sessionStorage.setItem(OPEN_KEY, target);
    location.reload();
  },
});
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

/** Nothing of a game exists while the menu is open. */
async function askInMenu(): Promise<Choice> {
  await keeper.list();
  return new Promise((resolve) => {
    root.render(
      <StrictMode>
        <Menu
          controls={{
            start: resolve,
            check: (key) => keeper.check(key),
            randomPlanet,
            describe: (seed) => ({ ...characterOf(seed, 'home'), look: lookOf(seed) }),
          }}
          saves={keeper}
          volume={volume}
          settings={settings}
          pictureOf={pictureOf}
        />
      </StrictMode>,
    );
  });
}

/** `?benchmark=factory` opens the large factory of the benchmark. */
const simulation = !benchmark
  ? await keeper.start(requested ? { kind: 'load', key: requested } : await askInMenu())
  : new Simulation(
      location.search === '?benchmark=factory'
        ? (await import('./benchmarkFactory')).benchmarkFactory()
        : BENCHMARK_SEED,
    );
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
);

const game = createWorldView({
  element: requireElement('world'),
  source: viewed,
  sound,
  tools,
  togglePause: () => loop.togglePause(),
  switchPlanet: () => viewed.showOther(),
  tickFraction: () => loop.tickFraction,
  settings: () => useSettingsStore.getState(),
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
    />
  </StrictMode>,
);

if (import.meta.env.DEV && location.search === '?benchmark') {
  void import('../game/spriteBenchmark').then(({ startSpriteBenchmark }) =>
    startSpriteBenchmark(game),
  );
}

setInterval(() => void keeper.autosave(), AUTOSAVE_MS);
document.addEventListener('visibilitychange', () => {
  loop.setHidden(document.hidden);
  sound.setHidden(document.hidden);
  // Also happens when the tab or the browser is closed.
  if (document.hidden) void keeper.autosave();
});
loop.setHidden(document.hidden);
sound.setHidden(document.hidden);

function onFrame(nowMs: number): void {
  loop.frame(nowMs);
  requestAnimationFrame(onFrame);
}
requestAnimationFrame(onFrame);
