import { expect, test, type Page } from '@playwright/test';
import { LANDING as LANDING_RULES } from '../../src/data/landing';
import { CALM_FAREWELL_MS, FAREWELL_MS } from '../../src/game/farewell';
import { toScreen } from '../../src/game/render/projection';
import type { Tile } from '../../src/shared/building';
import { TILE_SIZE } from '../../src/shared/grid';
import {
  calmly,
  compiled,
  countDraws,
  drawnNow,
  giveBack,
  hide,
  holdTime,
  loseContexts,
  ownTime,
  passTime,
  refuseShader,
  type Lost,
} from './graphics';
import { changedBox, nextFrames, photo, type Box } from './helpers';
import { bring } from './leavingGame';
import { leavingBelt, viewOfWhole } from './savedBelt';

// The end of a planet that is a belt: the ball that was played on breaks up.

// Without a graphics card, and with other tests beside them, these take long.
test.describe.configure({ timeout: 180_000 });

const NAME = 'Ossery';
const LANDING = { x: 2, y: 38 };
/** How far something may be from where it should be, in pixels. A tile is 6 wide. */
const NEAR = 4;
/** When the first crack opens, and when the planet bursts. */
const [CRACKS, BURSTS] = [2250, 6100];

let games = 0;
/** Opens the factory on the belt a moment before its planet is gone, and stops at the end of it. Needs `ownTime`. */
async function openEnd(page: Page, game = leavingBelt(100)): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', ({ message }) => problems.push(message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  // Each a game of its own, or the saves of an earlier page would count as later ones of it.
  await bring(page, game, `game-${(games += 1)}`);
  await page.goto('/');
  await expect(page.locator('#world')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  await holdTime(page);
  const gone = page.getByText(`${NAME} is written off.`);
  // The countdown is 5 seconds, so that none of the farewell is over before the time is held.
  expect(await gone.isVisible()).toBe(false);
  for (let i = 0; i < 60 && !(await gone.isVisible()); i++) await passTime(page, 100);
  await expect(gone).toBeVisible();
  return problems;
}

/** Whether all contexts that `loseContexts` took away are lost now. */
const areLost = (page: Page) =>
  page.evaluate(() => (window as Lost).lost?.every(({ gl }) => gl.isContextLost()));

/** When the camera rests with calmer effects. The first crack opens right after it. */
const RESTS = CRACKS * (CALM_FAREWELL_MS / FAREWELL_MS);

/** The brightest spot, which is the middle of the Engine. Nothing else is so large and so bright. */
const brightest = (page: Page, photo: string) =>
  page.evaluate(async (base64) => {
    const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const { width, height } = await createImageBitmap(blob);
    const context = new OffscreenCanvas(width, height).getContext('2d');
    if (!context) throw new Error('No 2D context');
    context.filter = 'blur(4px)';
    context.drawImage(await createImageBitmap(blob), 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    let [best, most] = [0, -1];
    for (let i = 0; i < data.length; i += 4) {
      const sum = (data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0);
      if (sum > most) [best, most] = [i / 4, sum];
    }
    return { x: (best % width) + 0.5, y: Math.floor(best / width) + 0.5 };
  }, photo);

/** The camera rests and nothing has cracked yet. Lets the first crack open where the Engine landed. */
async function expectFirstCrack(page: Page, whole: string, landing: Tile): Promise<void> {
  const at = toScreen(viewOfWhole(landing), landing.x * TILE_SIZE, landing.y * TILE_SIZE);
  if (!at) throw new Error('On the far side');
  // The view goes by the landing too. If both were wrong in the same way, the crack would seem right.
  const engine = await brightest(page, whole);
  let box: Box | null = null;
  // Of its very first pixels only some can be seen. Then it is still short and thin.
  for (let i = 0; i < 20 && !(box && box.right - box.left > 12 && box.bottom - box.top > 12); i++) {
    await passTime(page, 20);
    box = await changedBox(page, whole, await photo(page));
  }
  if (!box) throw new Error('No crack');
  expect(Math.hypot(engine.x - at.x, engine.y - at.y)).toBeLessThan(NEAR);
  expect(box.right - box.left).toBeLessThan(120);
  expect(box.bottom - box.top).toBeLessThan(120);
  expect(at.x).toBeGreaterThan(box.left - NEAR);
  expect(at.x).toBeLessThan(box.right + NEAR);
  expect(at.y).toBeGreaterThan(box.top - NEAR);
  expect(at.y).toBeLessThan(box.bottom + NEAR);
}

/** The mean of all colours from 0 to 255, or how far they are from those of another picture. */
const meanOf = (page: Page, photo: string, other?: string) =>
  page.evaluate(
    async (photos) => {
      const [one, two] = await Promise.all(
        photos.map(async (base64) => {
          const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
          const bitmap = await createImageBitmap(blob);
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          if (!context) throw new Error('No 2D context');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      if (!one) throw new Error('No picture');
      let sum = 0;
      for (let i = 0; i < one.length; i++)
        if (i % 4 < 3) sum += Math.abs((one[i] ?? 0) - (two?.[i] ?? 0));
      return sum / (one.length * 0.75);
    },
    other === undefined ? [photo] : [photo, other],
  );

type Gated = Window & { heldAt: number; letThrough: number };
/** Lets a test decide which frames the game gets. To be called after `ownTime`. */
const ownFrames = (page: Page) =>
  page.addInitScript(() => {
    const gated = window as unknown as Gated;
    gated.letThrough = Infinity;
    const real = window.requestAnimationFrame.bind(window);
    let isOpen = true;
    // Asked for before anything else, so it comes first in every frame.
    const count = () => {
      isOpen = gated.letThrough > 0;
      if (isOpen) gated.letThrough -= 1;
      real(count);
    };
    real(count);
    window.requestAnimationFrame = (draw) => {
      const ask = (nowMs: number) => {
        if (isOpen) draw(nowMs);
        else real(ask);
      };
      return real(ask);
    };
  });
/** One frame in which so much time passes, and what is seen then. */
async function oneFrame(page: Page, ms: number): Promise<string> {
  await page.evaluate((ms) => {
    const gated = window as unknown as Gated;
    gated.heldAt += ms;
    gated.letThrough = 1;
  }, ms);
  await page.waitForFunction(() => (window as unknown as Gated).letThrough === 0, null, {
    polling: 20,
  });
  return (await page.screenshot()).toString('base64');
}

test('the pieces take over the ball that was played on without a trace', async ({
  context,
  page,
}) => {
  // Without lurching, so that only the cracks change anything.
  await calmly(context);
  await ownTime(page);
  await ownFrames(page);
  const problems = await openEnd(page);
  await expect(page.locator('#world [data-globe]')).toHaveCount(0);
  await passTime(page, RESTS - 130);
  await page.evaluate(() => void ((window as unknown as Gated).letThrough = 0));
  // Where the camera rests, the first frame shows the whole ball and the second one its pieces. Until
  // then, both show the same.
  let whole = await oneFrame(page, 0);
  const takenOver: number[] = [];
  for (let i = 0; i < 16; i++) {
    const first = await oneFrame(page, 10);
    whole = first;
    takenOver.push(await meanOf(page, first, await oneFrame(page, 0)));
  }
  expect(Math.max(...takenOver)).toBeGreaterThan(0);
  expect(Math.max(...takenOver)).toBeLessThan(0.02);
  await page.evaluate(() => void ((window as unknown as Gated).letThrough = Infinity));
  await expectFirstCrack(page, whole, LANDING);
  await passTime(page, 1200);
  const all = await changedBox(page, whole, await photo(page));
  expect((all?.right ?? 0) - (all?.left ?? 0)).toBeGreaterThan(450);
  expect(problems).toEqual([]);
});

test('the cracks begin where the Engine landed, wherever that is', async ({ context }) => {
  await calmly(context);
  // The outermost rows where it can land in the north and in the south, and where the belt meets itself.
  for (const at of [
    { x: 200, y: LANDING_RULES.rows.first },
    { x: 200, y: LANDING_RULES.rows.last },
    { x: 0, y: 45 },
  ]) {
    const page = await context.newPage();
    await ownTime(page);
    await openEnd(page, leavingBelt(100, at));
    await passTime(page, RESTS);
    await expectFirstCrack(page, await photo(page), at);
    await page.close();
  }
});

test('what breaks up survives a lost graphics context and a hidden tab, and is gone at the end', async ({
  page,
}) => {
  await ownTime(page);
  await ownFrames(page);
  const problems = await openEnd(page);
  let passed = 0;
  // While it cracks, in the flash, and while it falls apart.
  for (const ms of [4500, BURSTS + 200, BURSTS + 900]) {
    await passTime(page, ms - passed);
    passed = ms;
    const broken = await photo(page);
    expect(await loseContexts(page)).toBe(1);
    await nextFrames(page);
    expect(await photo(page)).not.toBe(broken);
    await giveBack(page);
    expect((await photo(page)) === broken, 'the same picture as before').toBe(true);
  }
  await page.evaluate(() => void ((window as unknown as Gated).letThrough = 0));
  const before = await oneFrame(page, 0);
  // A hidden tab gets no frames, but time passes.
  await hide(page, true);
  await page.evaluate(() => void ((window as unknown as Gated).heldAt += 1000));
  await hide(page, false);
  expect((await oneFrame(page, 0)) === before, 'goes on where it was').toBe(true);
  expect((await oneFrame(page, 100)) === before, 'goes on').toBe(false);
  await page.evaluate(() => void ((window as unknown as Gated).letThrough = Infinity));

  await countDraws(page);
  expect(await drawnNow(page)).toBeGreaterThan(0);
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('#world canvas')) return;
      const isCovered = document.querySelector('main[aria-label="Next planet"]') !== null;
      document.body.dataset.covered ??= String(isCovered);
    }).observe(document.body, { childList: true, subtree: true });
  });
  await passTime(page, FAREWELL_MS - passed + 100);
  await expect(page.getByRole('main', { name: 'Next planet' })).toBeVisible();
  // Never a moment without either.
  await expect(page.locator('body')).toHaveAttribute('data-covered', 'true');
  await expect(page.locator('#world canvas')).toHaveCount(0);
  expect(await areLost(page)).toBe(true);
  await page.setViewportSize({ width: 1000, height: 600 });
  // The planets of the map are drawn once.
  await expect.poll(() => drawnNow(page)).toBe(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the shaders of the pieces are made during the countdown, not when the planet breaks', async ({
  page,
}) => {
  // Only the pieces look at a picture of the ball.
  await refuseShader(page, 'uniform sampler2D photo', false);
  await bring(page, leavingBelt(1200));
  await page.goto('/');
  await expect(page.locator('#world')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 });
  await expect.poll(() => compiled(page)).toBe(1);
  await expect(page.getByTestId('countdown')).toBeVisible();
  await expect(page.getByText(`${NAME} is written off.`)).toHaveCount(0);
});

test('there is one flash, and nothing flickers', async ({ page }) => {
  // Many pictures, of which only the brightness counts.
  await page.setViewportSize({ width: 480, height: 270 });
  await ownTime(page);
  await openEnd(page);
  await passTime(page, CRACKS);
  const seen: number[] = [];
  for (let ms = CRACKS; ms < FAREWELL_MS - 300; ms += 100) {
    seen.push(await meanOf(page, await photo(page)));
    await passTime(page, 100);
  }
  const peak = seen.indexOf(Math.max(...seen));
  expect(Math.abs(CRACKS + peak * 100 - BURSTS)).toBeLessThan(400);
  // Up to it, and down from it. What is smaller than this, nobody can see.
  seen.slice(1).forEach((now, i) => {
    const change = now - (seen[i] ?? 0);
    expect(i < peak ? change : -change).toBeGreaterThan(-1.5);
  });
});

test('the departure goes on without a graphics context, and with calmer effects', async ({
  context,
  page,
}) => {
  await calmly(context);
  await ownTime(page);
  await openEnd(page);
  await passTime(page, CALM_FAREWELL_MS / 2);
  await loseContexts(page);
  await passTime(page, CALM_FAREWELL_MS / 2 + 100);
  await expect(page.getByRole('main', { name: 'Next planet' })).toBeVisible();
  // The browser gives it back once, whoever still wants it.
  await countDraws(page);
  await page.evaluate(() =>
    (window as Lost).lost?.forEach(({ gl, extension }) => {
      gl.canvas.addEventListener('webglcontextrestored', () =>
        document.body.setAttribute('data-restored', ''),
      );
      extension.restoreContext();
    }),
  );
  await expect(page.locator('body')).toHaveAttribute('data-restored', '');
  await expect.poll(() => areLost(page)).toBe(true);
  // The planets of the map are drawn once.
  await expect.poll(() => drawnNow(page)).toBe(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
