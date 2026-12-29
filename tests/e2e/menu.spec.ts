import { expect, test, type Page } from '@playwright/test';
import { generateWorld } from '../../src/world/generateWorld';
import { startView } from '../../src/game/startView';
import { dragWorld, leaveWorld, nextFrames, openMenu, startPlanet, TILE } from './helpers';
import { LEFT_SLOTS, MANUAL_SLOTS } from '../../src/shared/savesModel';
import { database, prepare, stage4, tickOf } from './savedGame';

const planetShown = (page: Page) => page.locator('figure');

test('the menu starts nothing, and a number always gives the same planet', async ({ page }) => {
  const problems = await openMenu(page);
  await expect(page.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load', exact: true })).toBeDisabled();
  await expect(page.locator('#world canvas')).toHaveCount(0);

  await page.getByRole('button', { name: /^New game/ }).click();
  const number = page.getByLabel('Planet number');
  const picture = () =>
    page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const offered = await number.inputValue();
  await page.getByRole('button', { name: 'Another' }).click();
  await expect(number).not.toHaveValue(offered);
  await number.fill('4');
  await expect(planetShown(page)).toContainText('Seas of lava, few but large ore fields');
  const four = await picture();
  await number.fill('5');
  await expect(planetShown(page)).toContainText('Planet 5');
  expect(await picture()).not.toBe(four);
  await number.fill('4');
  await expect(planetShown(page)).toContainText('Planet 4');
  expect(await picture()).toBe(four);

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
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  const lastSeen = await tickOf(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(planetShown(page)).toContainText('Planet 4');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect.poll(() => tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await page.getByRole('button', { name: 'Saves' }).click();
  await expect(page.getByRole('region', { name: 'Saves' })).toContainText('Planet 4');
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

test('the planet stays in view in a small window with the largest text and many saves', async ({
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
  await expect(planetShown(page)).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load' })).toHaveCount(slots.length);
  await expect(planetShown(page)).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back' }).click();
});

test('nothing can be built beyond the edge of the planet', async ({ page }) => {
  const problems = await openMenu(page);
  await startPlanet(page, 4);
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
