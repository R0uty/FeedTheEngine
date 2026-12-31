import { expect, test, type Page } from '@playwright/test';
import { BallCamera } from '../../src/game/ballCamera';
import { toScreen, type BallView } from '../../src/game/render/projection';
import { TILE_SIZE } from '../../src/shared/grid';
import { gridOf } from '../../src/world/grid';
import { calmly, compiled, giveBack, loseContexts, refuse, refuseShader } from './graphics';
import { changedBox, nextFrames, photo, VIEW } from './helpers';

// A planet to spin, without a game. Its address is there during development only.
test.use({ baseURL: 'http://localhost:4174' });

const SYSTEM = 4;
const grid = gridOf('belt');

/** What the page shows at first. */
function firstView(): BallView {
  const camera = new BallCamera();
  camera.resize(VIEW.width, VIEW.height);
  return camera.view;
}
function screenOf(view: BallView, x: number, y: number) {
  const at = toScreen(view, (x + 0.5) * TILE_SIZE, (y + 0.5) * TILE_SIZE);
  if (!at) throw new Error(`${x}, ${y} is not in view`);
  return at;
}

async function openPlanet(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.setViewportSize(VIEW);
  await page.goto(`/?planet=${SYSTEM}`);
  await expect(page.locator('#world')).toHaveAttribute('aria-busy', 'false');
  return problems;
}
const line = (page: Page) => page.getByText('Pointed:');
/** The tile that the page says lies under the pointer. */
async function pointed(page: Page): Promise<{ x: number; y: number }> {
  await nextFrames(page);
  const [, x, y] = /Pointed: (\d+), (\d+)\./.exec((await line(page).textContent()) ?? '') ?? [];
  if (!x || !y) throw new Error(`No tile: ${await line(page).textContent()}`);
  return { x: Number(x), y: Number(y) };
}

test('draws a planet and finds the tile under the pointer, also across the meeting line', async ({
  page,
}) => {
  const problems = await openPlanet(page);
  const view = firstView();
  const shown = await photo(page);
  await page.locator('#world canvas').evaluate((canvas) => (canvas.style.opacity = '0'));
  const box = await changedBox(page, shown, await photo(page));
  // The ball fills 86% of the height, and the stars reach the borders.
  expect((box?.bottom ?? 0) - (box?.top ?? 0)).toBeGreaterThan(600);
  for (const [x, y] of [
    [3, 62],
    [380, 62],
    [30, 20],
    [360, 110],
  ] as const) {
    const at = screenOf(view, x, y);
    await page.mouse.move(at.x, at.y);
    expect(await pointed(page)).toEqual({ x, y });
    await page.mouse.click(at.x, at.y);
    await expect(line(page)).toContainText(`Clicked: ${x}, ${y}.`);
  }
  expect(problems).toEqual([]);
});

test('a drag turns the planet with the ground under the pointer, and is no click', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openPlanet(page);
  const from = screenOf(firstView(), 10, 60);
  await page.mouse.move(from.x, from.y);
  const before = await photo(page);
  await page.mouse.down();
  await page.mouse.move(from.x - 150, from.y + 40, { steps: 5 });
  await nextFrames(page);
  await page.mouse.up();
  const now = await pointed(page);
  // A pixel of the screen is a fifth of a tile here.
  expect(Math.abs(grid.across(10, now.x))).toBeLessThanOrEqual(1);
  expect(Math.abs(now.y - 60)).toBeLessThanOrEqual(1);
  const after = await photo(page);
  expect(after).not.toBe(before);
  await expect(line(page)).toContainText('Clicked: none.');
  // With calmer effects it stays where it was left.
  await nextFrames(page);
  expect(await photo(page)).toBe(after);
  expect(problems).toEqual([]);
});

test('a planet that is let go spins on and comes to rest', async ({ page }) => {
  await openPlanet(page);
  await page.mouse.move(700, 360);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(700 - 25 * i, 360);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await page.mouse.up();
  const atOnce = await pointed(page);
  await expect
    .poll(async () => Math.abs(grid.across(atOnce.x, (await pointed(page)).x)))
    .toBeGreaterThan(3);
  await expect
    .poll(
      async () => {
        const before = await pointed(page);
        await page.waitForTimeout(400);
        return grid.across(before.x, (await pointed(page)).x);
      },
      { timeout: 20_000 },
    )
    .toBe(0);
});

test('the wheel comes closer, towards the pointer', async ({ page }) => {
  const problems = await openPlanet(page);
  const at = screenOf(firstView(), 20, 50);
  await page.mouse.move(at.x, at.y);
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -100);
  const here = await pointed(page);
  expect(Math.abs(here.x - 20)).toBeLessThanOrEqual(1);
  expect(Math.abs(here.y - 50)).toBeLessThanOrEqual(1);
  // Tiles have 128 pixels now, less towards the poles.
  await page.mouse.move(at.x + 256, at.y);
  const { x } = await pointed(page);
  expect(x - here.x).toBeGreaterThanOrEqual(2);
  expect(x - here.x).toBeLessThanOrEqual(3);
  await page.mouse.move(at.x, at.y);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 100);
  expect(Math.abs((await pointed(page)).x - here.x)).toBeLessThanOrEqual(1);
  // Less than half the distance on the screen is more tiles now.
  await page.mouse.move(at.x + 100, at.y);
  expect((await pointed(page)).x - here.x).toBeGreaterThan(5);
  expect(problems).toEqual([]);
});

test('Page Up tilts the view, and Page Down back', async ({ page }) => {
  await openPlanet(page);
  await page.mouse.move(640, 360);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.mouse.move(640, 120);
  const straight = await pointed(page);
  await page.keyboard.down('PageUp');
  // Farther to the north, or even beyond the horizon.
  await expect(line(page)).not.toContainText(`Pointed: ${straight.x}, ${straight.y}.`);
  await page.keyboard.up('PageUp');
  await page.keyboard.down('PageDown');
  await expect(line(page)).toContainText(`Pointed: ${straight.x}, ${straight.y}.`);
  await page.keyboard.up('PageDown');
});

test('clicks in space and on a cap do nothing', async ({ context, page }) => {
  await calmly(context);
  const problems = await openPlanet(page);
  const view = firstView();
  // Until the north lies in the middle.
  await page.mouse.move(640, 200);
  await page.mouse.down();
  await page.mouse.move(640, 690, { steps: 8 });
  await nextFrames(page);
  await page.mouse.up();
  const north = { ...view, y: 0 };
  const cap = toScreen(north, 0, -20 * TILE_SIZE);
  if (!cap) throw new Error('No cap in view');
  await page.mouse.move(640, 500);
  expect((await pointed(page)).y).toBeLessThan(60);
  for (const at of [cap, { x: 15, y: 15 }, { x: 1265, y: 700 }]) {
    await page.mouse.move(at.x, at.y);
    await nextFrames(page);
    const before = await photo(page);
    await expect(line(page)).toContainText('Pointed: none.');
    await page.mouse.click(at.x, at.y);
    await nextFrames(page);
    await expect(line(page)).toContainText('Clicked: none.');
    expect(await photo(page)).toBe(before);
  }
  expect(problems).toEqual([]);
});

test('the planet comes back after a lost graphics context', async ({ context, page }) => {
  await calmly(context);
  const problems = await openPlanet(page);
  const before = await photo(page);
  expect(await loseContexts(page)).toBe(1);
  await nextFrames(page);
  expect(await photo(page)).not.toBe(before);
  await giveBack(page);
  await nextFrames(page);
  expect(await photo(page)).toBe(before);
  expect(problems).toEqual([]);
});

test('says so if the planet cannot be drawn, and tries again', async ({ page }) => {
  await refuseShader(page, 'uniform sampler2D plates');
  const problems = await openPlanet(page);
  await expect(page.getByRole('alert')).toContainText('planet cannot be drawn');
  expect(await compiled(page)).toBeGreaterThan(0);
  expect(problems).toHaveLength(1);
  await refuse(page, false);
  await loseContexts(page);
  await giveBack(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('neither loads nor saves', async ({ page }) => {
  await openPlanet(page);
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(names).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
});

test('without WebGL 2 there is the usual notice, and the address needs a number', async ({
  page,
}) => {
  await page.goto('/?planet=none');
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible();
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto(`/?planet=${SYSTEM}`);
  await expect(page.getByRole('alert')).toContainText('needs WebGL 2');
});
