import { expect, test, type Page } from '@playwright/test';
import { CALM_FAREWELL_MS, FAREWELL_MS } from '../../src/game/farewell';
import { calmly, giveBack, holdTime, loseContexts, ownTime, passTime } from './graphics';
import { changedBox, nextFrames, photo } from './helpers';
import { bring } from './leavingGame';
import { leavingBelt } from './savedBelt';

// The end of a planet that is a belt: the ball that was played on breaks up.

// Without a graphics card, and with other tests beside them, these take long.
test.describe.configure({ timeout: 180_000 });

const NAME = 'Ossery';
/** When the first crack opens, and when the planet bursts. */
const [CRACKS, BURSTS] = [2250, 6100];

/** Opens the factory on the belt a moment before its planet is gone, and stops at the end of it. Needs `ownTime`. */
async function openEnd(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', ({ message }) => problems.push(message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await bring(page, leavingBelt(100));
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
  const rests = CRACKS * (CALM_FAREWELL_MS / FAREWELL_MS);
  await passTime(page, rests - 130);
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
  // A crack that begins is short and thin.
  let box = null;
  for (let i = 0; i < 20 && !box; i++) {
    await passTime(page, 20);
    box = await changedBox(page, whole, await photo(page));
  }
  if (!box) throw new Error('No crack');
  expect(box.right - box.left).toBeLessThan(120);
  expect(box.bottom - box.top).toBeLessThan(120);
  await passTime(page, 1200);
  const all = await changedBox(page, whole, await photo(page));
  expect((all?.right ?? 0) - (all?.left ?? 0)).toBeGreaterThan(450);
  expect(problems).toEqual([]);
});

test('a planet that breaks up comes back after a lost graphics context', async ({ page }) => {
  await ownTime(page);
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
  await passTime(page, FAREWELL_MS - passed + 100);
  await expect(page.getByRole('main', { name: 'Next planet' })).toBeVisible();
  expect(problems).toEqual([]);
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
});
