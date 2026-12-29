import { expect, test } from '@playwright/test';
import { generateWorld } from '../../src/world/generateWorld';
import { startView } from '../../src/game/startView';
import {
  changedBox,
  photo,
  continueGame,
  dragWorld,
  leaveWorld,
  nextFrames,
  openMenu,
  startPlanet,
  TILE,
} from './helpers';
import { LEFT_SLOTS, MANUAL_SLOTS } from '../../src/shared/savesModel';
import { serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { ALL_SEEN, editState } from '../unit/factory';
import { database, prepare, stage4, tickOf } from './savedGame';

test('the menu starts nothing, and a number always gives the same planet', async ({ page }) => {
  const problems = await openMenu(page);
  await expect(page.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load', exact: true })).toBeDisabled();
  await expect(page.locator('#world canvas')).toHaveCount(0);

  await page.getByRole('button', { name: /^New game/ }).click();
  const number = page.getByLabel('Planet number');
  const offered = await number.inputValue();
  await page.getByRole('button', { name: 'Another' }).click();
  await expect(number).not.toHaveValue(offered);
  await number.fill('4');
  const form = page.getByRole('form', { name: 'New game' });
  await expect(form).toContainText('Seas of lava, few but large ore fields');
  await number.fill('5');
  await expect(form).not.toContainText('Seas of lava, few but large ore fields');
  await number.fill('4');
  await expect(form).toContainText('Seas of lava, few but large ore fields');

  for (const wrong of ['', '0', '1.5', 'abc']) {
    await number.fill(wrong);
    await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
  }
  expect(await database(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test('the way to the menu saves the game, and Continue goes on with it', async ({ page }) => {
  const problems = await openMenu(page);
  await startPlanet(page, 4);
  // New games are journeys.
  await expect(page.getByTestId('place')).toHaveText('Cinder');
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  const lastSeen = await tickOf(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  const goOn = page.getByRole('button', { name: /^Continue/ });
  await expect(goOn).toContainText('Planet 4');
  await goOn.click();
  await expect.poll(() => tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await page.getByRole('button', { name: 'Saves' }).click();
  await expect(page.getByRole('region', { name: 'Saves' })).toContainText('Planet 4');
  expect(problems).toEqual([]);
});

test('the globe turns, and stands still with calmer effects', async ({ page }) => {
  const problems = await openMenu(page);
  await startPlanet(page, 4);
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 100);
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  const before = await photo(page);
  await page.waitForTimeout(500);
  expect(await photo(page)).not.toBe(before);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Calmer effects/ }).check();
  await page.getByRole('button', { name: 'Settings' }).click();
  await leaveWorld(page);
  const calm = await photo(page);
  await page.waitForTimeout(500);
  expect(await photo(page)).toBe(calm);
  expect(problems).toEqual([]);
});

test('zooming far out shows the globe, where nothing can be built, and zooming in leads back', async ({
  page,
}) => {
  const problems = await openMenu(page);
  await startPlanet(page, 4);
  const globe = page.locator('#world [data-globe]');
  await page.keyboard.press('1');
  await page.mouse.move(640, 300);
  await expect(globe).toBeHidden();
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 100);
  await expect(globe).toBeVisible();
  await page.mouse.click(640, 300);
  await dragWorld(page, 300, 100);
  await expect(page.getByText('Iron Plate 100', { exact: true })).toBeVisible();
  await page.mouse.wheel(0, -100);
  await expect(globe).toBeHidden();
  expect(problems).toEqual([]);
});

test('settings are open in the menu too', async ({ page }) => {
  await openMenu(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('slider', { name: 'Everything' }).fill('35');
  await page.getByRole('button', { name: 'Back' }).click();
  await startPlanet(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('slider', { name: 'Everything' })).toHaveValue('35');
});

test('the menu fits in a small window with the largest text and many saves', async ({
  context,
}) => {
  const slots = [...MANUAL_SLOTS, 'auto-1', 'auto-2', 'auto-3', ...LEFT_SLOTS];
  await prepare(
    context,
    slots.map((key, i) => stage4(100 + i, key)),
  );
  const page = await context.newPage();
  await page.setViewportSize({ width: 1024, height: 640 });
  await openMenu(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Largest' }).click();
  await expect(page.getByRole('button', { name: 'Back' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load' })).toHaveCount(slots.length);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back' }).click();
});

test('nothing can be built beyond the edge of the planet', async ({ context }) => {
  // Someone has been there already.
  const explored = editState(new Simulation({ seed: 4, map: 'round' }), (state) => {
    state.planets.home.seen = ALL_SEEN;
  });
  await prepare(context, [stage4(100, 'auto-1', serializeSave(explored.state, 0))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  const start = startView(generateWorld(4, 'home', 'round'));
  const size = TILE * start.zoom;
  // The planet begins with the fifth tile from the west. The camera cannot go much further.
  const [x0, y0] = [20, 128];
  await dragWorld(page, (start.x / TILE - x0) * size, (start.y / TILE - y0) * size);
  await page.keyboard.press('1');
  const click = async (x: number) => {
    await page.mouse.move(640 + (x + 0.5 - x0) * size, 360 + 0.5 * size);
    await nextFrames(page);
    await page.mouse.down();
    await page.mouse.up();
    await nextFrames(page);
  };
  const plates = (count: number) => page.getByText(`Iron Plate ${count}`, { exact: true });
  await click(1);
  await click(3);
  await leaveWorld(page);
  await expect(plates(100)).toBeVisible();
  await click(4);
  await expect(plates(99)).toBeVisible();
  expect(problems).toEqual([]);
});

test('the ground is dark until something is built near it', async ({ page }) => {
  const problems = await openMenu(page);
  await startPlanet(page, 4);
  const start = startView(generateWorld(4, 'home', 'round'));
  const size = TILE * start.zoom;
  // The last tile in sight west of the Engine is in the middle of the view.
  const [x0, y0] = [94, 128];
  await dragWorld(page, (start.x / TILE - x0) * size, (start.y / TILE - y0) * size);
  await page.keyboard.press('1');
  const aim = async (x: number) => {
    await page.mouse.move(640 + (x + 0.5 - x0) * size, 360 + 0.5 * size);
    await nextFrames(page);
  };
  const status = page.getByRole('status');
  await aim(90);
  await expect(status).toContainText('Not explored yet');
  await leaveWorld(page);
  const before = await photo(page);
  await aim(94);
  await page.mouse.down();
  await page.mouse.up();
  await aim(90);
  await expect(status).not.toContainText('Not explored yet');
  await leaveWorld(page);
  const changed = await changedBox(page, before, await photo(page));
  // Six tiles or more to the west came out of the dark.
  expect(changed?.left).toBeLessThan(640 - 6 * size);
  expect(problems).toEqual([]);
});

test('a green planet has water instead of lava, and the menu says so', async ({ context }) => {
  // Someone has been everywhere already.
  const explored = editState(new Simulation({ seed: 13, map: 'round' }), (state) => {
    state.planets.home.seen = ALL_SEEN;
  });
  await prepare(context, [stage4(100, 'auto-1', serializeSave(explored.state, 0))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByLabel('Planet number').fill('13');
  await expect(page.getByRole('form', { name: 'New game' })).toContainText('wide lakes');
  await page.getByRole('button', { name: 'Back' }).click();
  await continueGame(page);
  const start = startView(generateWorld(13, 'home', 'round'));
  const size = TILE * start.zoom;
  // The nearest water. It would be lava on another planet.
  const [x0, y0] = [127, 90];
  await dragWorld(page, (start.x / TILE - x0) * size, (start.y / TILE - y0) * size);
  await page.keyboard.press('1');
  await page.mouse.move(640 + 0.5 * size, 360 + 0.5 * size);
  await expect(page.getByRole('status')).toContainText('Cannot build on water');
  expect(problems).toEqual([]);
});
