import { expect, test, type Page } from '@playwright/test';
import { BallCamera } from '../../src/game/ballCamera';
import { toScreen, type BallView } from '../../src/game/render/projection';
import { TILE_SIZE } from '../../src/shared/grid';
import { gridOf } from '../../src/world/grid';
import type { OrbitView } from '../../src/game/OrbitView';
import {
  calmly,
  compiled,
  giveBack,
  holdTime,
  loseContexts,
  ownTime,
  passTime,
  refuse,
  refuseShader,
  type Lost,
} from './graphics';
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

async function openPlanet(page: Page, query = ''): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.setViewportSize(VIEW);
  await page.goto(`/?planet=${SYSTEM}${query}`);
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
  const problems = await openPlanet(page);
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
  expect(problems).toEqual([]);
});

test('a press catches a planet that spins and is no click, but the next one is', async ({
  page,
}) => {
  await ownTime(page);
  const problems = await openPlanet(page);
  await holdTime(page);
  await page.evaluate(() => {
    const { camera } = (window as unknown as { orbitView: OrbitView }).orbitView;
    // As fast as a quick hand.
    camera.spin({ x: 800, y: 360 }, { x: 500, y: 360 });
    camera.update(16);
  });
  // Near the edge of the ball, where a tile is narrower than a hand is still.
  await page.mouse.move(920, 360);
  const before = await pointed(page);
  await passTime(page, 100);
  expect((await pointed(page)).x).not.toBe(before.x);
  await page.mouse.down();
  const caught = await pointed(page);
  // A planet that still turned would be elsewhere by now.
  await passTime(page, 300);
  expect(await pointed(page)).toEqual(caught);
  await page.mouse.move(917, 360);
  expect(await pointed(page)).not.toEqual(caught);
  await page.mouse.up();
  await page.mouse.move(920, 360);
  await passTime(page, 300);
  expect(await pointed(page)).toEqual(caught);
  // That was no click. The next press is one, and means what was pressed.
  await expect(line(page)).toContainText('Clicked: none.');
  await page.mouse.down();
  await page.mouse.move(917, 360);
  await page.mouse.up();
  await expect(line(page)).toContainText(`Clicked: ${caught.x}, ${caught.y}.`);
  expect(problems).toEqual([]);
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
  const problems = await openPlanet(page);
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
  expect(problems).toEqual([]);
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
  expect(problems[0]).toContain('Could not draw the planet. Error: Shader:');
  await refuse(page, false);
  await loseContexts(page);
  await giveBack(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

type Watched = Window & { orbitView: OrbitView; gl: WebGL2RenderingContext | null; draws: number };

/** Counts what is drawn, and keeps the context of the planet within reach after it is gone. */
async function watch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const watched = window as unknown as Watched;
    watched.draws = 0;
    const prototype = WebGL2RenderingContext.prototype;
    for (const name of ['drawArrays', 'drawElements', 'clear'] as const) {
      const original = prototype[name] as (...args: unknown[]) => void;
      Object.assign(prototype, {
        [name](this: WebGL2RenderingContext, ...args: unknown[]) {
          watched.draws += 1;
          original.apply(this, args);
        },
      });
    }
    watched.gl =
      document.querySelector<HTMLCanvasElement>('#world canvas')?.getContext('webgl2') ?? null;
  });
}
const stop = (page: Page) =>
  page.evaluate(() => {
    const watched = window as unknown as Watched;
    watched.orbitView.stop();
    watched.draws = 0;
  });

/** Nothing is left of a view that was stopped, and nothing wakes it. */
async function expectGone(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Watched).gl?.isContextLost()))
    .toBe(true);
  await expect(page.locator('#world canvas')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  const said = await line(page).textContent();
  await page.evaluate(() => (window as unknown as Watched).orbitView.camera.goTo(9000, 3000));
  await page.mouse.move(600, 300);
  await page.mouse.click(660, 340);
  await page.mouse.wheel(0, -300);
  await nextFrames(page);
  expect(await line(page).textContent()).toBe(said);
  expect(await page.evaluate(() => (window as unknown as Watched).draws)).toBe(0);
}

test('a planet that is stopped leaves nothing behind', async ({ page }) => {
  const problems = await openPlanet(page);
  await watch(page);
  // Otherwise the end would prove nothing.
  await page.mouse.move(640, 360);
  await pointed(page);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => page.evaluate(() => (window as unknown as Watched).draws)).not.toBe(0);
  await stop(page);
  await expectGone(page);
  expect(problems).toEqual([]);
});

test('nor does one that could not be drawn', async ({ page }) => {
  await refuseShader(page, 'uniform sampler2D plates');
  const problems = await openPlanet(page);
  await expect(page.getByRole('alert')).toBeVisible();
  await watch(page);
  await stop(page);
  await expectGone(page);
  expect(problems).toHaveLength(1);
});

test('nor one that is stopped while its context is lost', async ({ page }) => {
  const problems = await openPlanet(page);
  await watch(page);
  await loseContexts(page);
  await nextFrames(page);
  await stop(page);
  await page.evaluate(() => {
    const { lost } = window as Lost;
    lost?.forEach(({ gl, extension }) => {
      // The browser gives it back once, whoever still wants it.
      gl.canvas.addEventListener('webglcontextrestored', () =>
        document.body.setAttribute('data-restored', ''),
      );
      extension.restoreContext();
    });
  });
  await expect(page.locator('body')).toHaveAttribute('data-restored', '');
  await expectGone(page);
  expect(problems).toEqual([]);
});

test('ore stays a secret: its pictures are not even loaded', async ({ page }) => {
  const files: string[] = [];
  page.on('request', (request) =>
    files.push(new URL(request.url()).pathname.split('/').pop() ?? ''),
  );
  // It has old corruption, which is shown.
  const problems = await openPlanet(page, '&place=3');
  await expect(line(page)).toContainText('scarred');
  expect(files).toContain('corruption.png');
  expect(files).not.toContain('deposits.png');
  expect(problems).toEqual([]);
});

test('the game itself does not know the address', async ({ page }) => {
  await page.goto(`http://localhost:4173/?planet=${SYSTEM}`);
  await expect(page.getByRole('button', { name: 'New Game' })).toBeVisible();
  await expect(line(page)).toHaveCount(0);
});

test('neither loads nor saves', async ({ page }) => {
  const problems = await openPlanet(page);
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(names).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  expect(problems).toEqual([]);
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
