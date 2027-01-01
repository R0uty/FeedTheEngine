import { expect, test, type Page } from '@playwright/test';
import { BUILDINGS } from '../../src/data/buildings';
import { firstOre } from '../../src/data/engine';
import { ITEMS, type DepositResource } from '../../src/data/resources';
import { STARTER_KIT } from '../../src/data/journey';
import { BallCamera } from '../../src/game/ballCamera';
import { altitudeAt, toScreen } from '../../src/game/render/projection';
import { startView } from '../../src/game/startView';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { BUILD_KEYS, BUILDABLE_TYPES, type Placement, type Tile } from '../../src/shared/building';
import { TILE_SIZE } from '../../src/shared/grid';
import { ITEM_IDS } from '../../src/shared/items';
import type { StarSystem } from '../../src/shared/planet';
import { Simulation } from '../../src/simulation/simulation';
import { makePlanet } from '../../src/world/belt';
import { choosePlace } from '../../src/world/landing';
import { gridOf } from '../../src/world/grid';
import { groundIn, makeSystem } from '../../src/world/system';
import { buildAcrossTheLine, landingAtTheLine } from '../unit/beltLanding';
import { editState, PLENTY } from '../unit/factory';
import { firstView, screenOf } from './approach';
import { calmly, pause } from './graphics';
import { goNear, landOn, nextFrames, openMenu, untilRunning, VIEW } from './helpers';
import { bring } from './leavingGame';
import { leavingBelt } from './savedBelt';
import { database, prepare, stage4 } from './savedGame';

// Whole games on planets with a belt, with the mouse. Every tile is found on the screen as the renderer
// puts it there.

const GRID = gridOf('belt');

/** What the game shows after a landing. It has to be moved as the game is. */
function cameraOf(simulation: Simulation, window: typeof VIEW = VIEW): BallCamera {
  const camera = new BallCamera(startView(simulation.world, window));
  camera.resize(window.width, window.height);
  return camera;
}

/** Turns the wheel until tiles are half as large, in the game and in the camera of the test. */
async function showMore(page: Page, camera: BallCamera): Promise<void> {
  const pixels = Math.log(altitudeAt(0.25, VIEW.height) / camera.view.altitude) / 0.0017;
  await page.mouse.move(640, 360);
  for (let left = pixels; left > 0; left -= 100) {
    await page.mouse.wheel(0, Math.min(left, 100));
    camera.scroll(Math.min(left, 100), 640, 360);
  }
  await nextFrames(page);
}

async function press(page: Page, camera: BallCamera, { x, y }: Tile, and?: Tile): Promise<void> {
  const from = screenOf(camera.view, x, y);
  // Under a panel, the press would do nothing.
  expect(
    await page.evaluate(
      ([left, top]) => !!document.elementFromPoint(left, top)?.closest('#world'),
      [from.x, from.y] as const,
    ),
    `${x}, ${y} is in the open`,
  ).toBe(true);
  await page.mouse.move(from.x, from.y);
  await nextFrames(page);
  await page.mouse.down();
  if (and) {
    const to = screenOf(camera.view, and.x, and.y);
    await page.mouse.move(to.x, to.y, { steps: 3 });
    await nextFrames(page);
  }
  await page.mouse.up();
  await nextFrames(page);
}

/** Builds with the keys and the mouse. Conveyors of one direction are drawn in one go. */
async function build(page: Page, camera: BallCamera, all: readonly Placement[]): Promise<void> {
  let [type, rotation] = ['', 0];
  const runs: Placement[][] = [];
  for (const placement of all) {
    const last = runs.at(-1)?.at(-1);
    const goesOn =
      last?.type === 'conveyor' &&
      placement.type === 'conveyor' &&
      placement.rotation === last.rotation &&
      Math.abs(GRID.across(last.x, placement.x)) + Math.abs(last.y - placement.y) === 1;
    if (goesOn) runs.at(-1)?.push(placement);
    else runs.push([placement]);
  }
  for (const run of runs) {
    const [first, last] = [run[0], run.at(-1)];
    if (!first || !last) continue;
    if (type !== first.type)
      await page.keyboard.press(
        BUILD_KEYS[BUILDABLE_TYPES.findIndex((one) => one === first.type)]?.toLowerCase() ?? '',
      );
    type = first.type;
    for (; rotation !== first.rotation; rotation = (rotation + 1) % 4)
      await page.keyboard.press('r');
    // The pointer holds a building by this tile.
    const offset = Math.floor((BUILDINGS[first.type].size - 1) / 2);
    const held = ({ x, y }: Tile) => ({ x: GRID.column(x + offset), y: y + offset });
    await press(page, camera, held(first), run.length > 1 ? held(last) : undefined);
  }
  await page.keyboard.press('Escape');
}

/** Of the lines from the first ores to the Core, the shortest that crosses the meeting line. */
function cheapestAcross(landed: Simulation): { placements: Placement[]; ore: DepositResource } {
  const rich = editState(new Simulation(structuredClone(landed.state)), ({ planets }) => {
    for (const building of planets.home.buildings)
      if (building.type === 'core') building.stock = { ...PLENTY };
  });
  const nothing = rich.state.planets.home.buildings.length;
  buildAcrossTheLine(rich);
  const lines: Placement[][] = [];
  for (const { type, x, y, rotation } of rich.state.planets.home.buildings.slice(nothing)) {
    if (type === 'extractor') lines.push([]);
    if (type === 'extractor' || type === 'conveyor') lines.at(-1)?.push({ type, x, y, rotation });
  }
  const [placements] = lines
    .filter((line) => line.some(({ x }) => x === 0) && line.some(({ x }) => x === GRID.width - 1))
    .sort((a, b) => a.length - b.length);
  const [drill] = placements ?? [];
  const ore = drill && landed.world.depositAt(drill.x, drill.y);
  if (!placements || !ore) throw new Error('Nothing crosses the line');
  return { placements, ore };
}

/** What the game saves now, in the free first slot. */
async function saved(page: Page): Promise<ReturnType<typeof parseSave>['state']> {
  const text = async () => (await database(page)).find(({ key }) => key === 'slot-1')?.text;
  await page.getByRole('button', { name: 'Saves' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect.poll(text).toBeTruthy();
  await page.getByRole('button', { name: 'Saves' }).click();
  return parseSave((await text()) ?? '').state;
}
type Buildings = ReturnType<typeof parseSave>['state']['planets']['home']['buildings'];
const placesOf = (buildings: readonly Pick<Buildings[number], 'type' | 'x' | 'y' | 'rotation'>[]) =>
  buildings.map(({ type, x, y, rotation }) => `${type} ${x},${y} ${rotation}`).sort();

test('a new game with the mouse: the star map, a place by the line, and a factory across it', async ({
  context,
  page,
}) => {
  test.setTimeout(120_000);
  await calmly(context);
  const { system, planet, at } = landingAtTheLine();
  const landed = new Simulation(groundIn(system, planet, at));
  const { placements, ore } = cheapestAcross(landed);

  const problems = await openMenu(page);
  await page.setViewportSize(VIEW);
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByLabel('System number').fill(String(system.number));
  await goNear(page, system.planets[planet]?.name ?? '');
  const there = screenOf(firstView(), at.x, at.y);
  await page.mouse.click(there.x, there.y);
  await page.getByRole('button', { name: 'Land here' }).click();
  await untilRunning(page);
  await pause(page);

  const camera = cameraOf(landed);
  await showMore(page, camera);
  await build(page, camera, placements);
  const state = await saved(page);
  expect(state.landing).toEqual(at);
  expect(placesOf(state.planets.home.buildings)).toEqual(
    placesOf([...landed.state.planets.home.buildings, ...placements]),
  );
  await page.screenshot({ path: 'test-results/ball-game-first.png' });

  // The ore comes to the Core from beyond the line.
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByRole('button', { name: '4x' }).click();
  const stock = page.getByRole('region', { name: /stock/ });
  await expect(stock).toContainText(ITEMS[ore].name, { timeout: 60_000 });
  expect(problems).toEqual([]);
});

test('a game on a ball with the mouse: overload the Engine, land on a second ball and build', async ({
  context,
}) => {
  test.setTimeout(150_000);
  await calmly(context);
  const late = editState(leavingBelt(1), ({ journey, planets }) => {
    if (journey) journey.countdown = null;
    for (const building of planets.home.buildings) {
      if (building.type === 'gate') building.kit = {};
      if (building.type === 'core') building.stock = { ...building.stock, ...STARTER_KIT };
    }
  });
  await prepare(context, [stage4(100, 'auto-1', serializeSave(late.state, 0))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await untilRunning(page);
  await press(page, cameraOf(late), late.state.landing ?? { x: 0, y: 0 });
  await page.getByRole('button', { name: 'Overload the Engine' }).click();
  await page.getByRole('button', { name: /The planet will not remain/ }).click();
  await expect(page.getByTestId('countdown')).toBeVisible();
  await page.getByRole('button', { name: '4x' }).click();
  await expect(page.getByRole('main', { name: 'Next planet' })).toBeVisible({ timeout: 90_000 });

  const { system, planet } = late.state.journey ?? {};
  if (!system) throw new Error('No journey');
  const next = system.planets.findIndex((_, i) => i !== planet);
  const { name, seed, kind } = system.planets[next] ?? {};
  if (!name || seed === undefined || !kind) throw new Error('No planet');
  await landOn(page, name);
  await untilRunning(page);
  await expect(page.getByTestId('place')).toHaveText(name);
  await page
    .getByRole('region', { name: 'Departure report' })
    .getByRole('button', { name: 'Close' })
    .click();
  const at = choosePlace(makePlanet(seed, kind));
  const second = new Simulation(groundIn(structuredClone(system) as StarSystem, next, at));
  const ore = second.world.startDeposits[firstOre()];
  if (!ore) throw new Error('No ore');
  await pause(page);
  const extractor: Placement = { type: 'extractor', ...ore, rotation: 0 };
  const camera = cameraOf(second);
  await showMore(page, camera);
  await build(page, camera, [extractor]);
  const state = await saved(page);
  expect(state).toMatchObject({ map: 'belt', landing: at, journey: { place: 1, planet: next } });
  expect(placesOf(state.planets.home.buildings)).toContain(placesOf([extractor])[0]);
  expect(problems).toEqual([]);
});

/** The smallest window, with the largest interface. */
const SMALL = { width: 1024, height: 640, interfaceSize: 130 };
const largeInterface = () =>
  localStorage.setItem('settings', JSON.stringify({ calmEffects: true, interfaceSize: 130 }));

/** Nothing lies over the Engine in the first view. */
async function expectWholeEngine(page: Page, game: Simulation): Promise<void> {
  const { view } = cameraOf(game, SMALL);
  const { x, y } = game.world.engineSite;
  const points = [0.1, 4, 7.9].flatMap((right) =>
    [0.1, 4, 7.9].map((down) => toScreen(view, (x + right) * TILE_SIZE, (y + down) * TILE_SIZE)),
  );
  const covered = await page.evaluate(
    (all) => all.filter((at) => !at || !document.elementFromPoint(at.x, at.y)?.closest('#world')),
    points,
  );
  expect.soft(covered, `seed ${game.state.seed}`).toEqual([]);
}

test('the first view after a landing shows the whole Engine, also in a small window', async ({
  context,
}) => {
  test.setTimeout(120_000);
  await context.addInitScript(largeInterface);
  for (const number of [1, 2, 4, 5]) {
    const page = await context.newPage();
    await openMenu(page);
    await page.setViewportSize(SMALL);
    await page.getByRole('button', { name: /^New game/ }).click();
    await page.getByLabel('System number').fill(String(number));
    const system = makeSystem(number);
    const planet = number % 6;
    const { name = '', seed = 0, kind = 'ordinary' } = system.planets[planet] ?? {};
    await landOn(page, name);
    await untilRunning(page);
    const game = new Simulation(groundIn(system, planet, choosePlace(makePlanet(seed, kind))));
    await expectWholeEngine(page, game);
    await page.close();
  }
});

test('behind the departure report, the Engine is clear of all items and of a notice', async ({
  context,
}) => {
  test.setTimeout(180_000);
  await context.addInitScript(largeInterface);
  const late = editState(leavingBelt(1), ({ planets }) => {
    for (const building of planets.home.buildings)
      if (building.type === 'gate')
        building.cargo = Object.fromEntries(ITEM_IDS.map((item) => [item, 10]));
  });
  const { system, planet } = late.state.journey ?? {};
  if (!system) throw new Error('No journey');
  const all = system.planets.map(({ name, seed, kind }, i) => {
    const at = choosePlace(makePlanet(seed, kind));
    const game = new Simulation(groundIn(structuredClone(system) as StarSystem, i, at));
    const ore = game.world.startDeposits[firstOre()];
    return { i, name, game, south: (ore?.y ?? 0) - at.y };
  });
  const others = all.filter(({ i }) => i !== planet).sort((a, b) => a.south - b.south);
  // Where the ore lies farthest to the north, and to the south.
  for (const next of [others[0], others.at(-1)]) {
    if (!next) throw new Error('No planet');
    const page = await context.newPage();
    // So that there is a notice.
    await page.addInitScript(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('Full', 'QuotaExceededError');
      };
    });
    await page.setViewportSize(SMALL);
    // Each a game of its own, or the second would be an older save of the first.
    await bring(page, late, next.name);
    await page.goto('/');
    await expect(page.getByRole('main', { name: 'Next planet' })).toBeVisible({ timeout: 60_000 });
    await landOn(page, next.name);
    await untilRunning(page);
    await page
      .getByRole('region', { name: 'Departure report' })
      .getByRole('button', { name: 'Close' })
      .click();
    await expect(page.getByRole('alert')).toContainText('could not be saved');
    await page.screenshot({ path: `test-results/first-view-${next.name}.png` });
    await expectWholeEngine(page, next.game);
    await page.close();
  }
});
