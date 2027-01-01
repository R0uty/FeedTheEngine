import { expect, test, type BrowserContext, type Page } from '@playwright/test';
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

/** Opens the factory on the belt a moment before its planet is gone, and stops at the end of it. */
async function openEnd(context: BrowserContext, page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', ({ message }) => problems.push(message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await ownTime(context);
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

test('the pieces take over the ball that was played on without a trace', async ({
  context,
  page,
}) => {
  // Without lurching, so that only the cracks change anything.
  await calmly(context);
  const problems = await openEnd(context, page);
  await expect(page.locator('#world [data-globe]')).toHaveCount(0);
  const start = await photo(page);
  await passTime(page, CRACKS * (CALM_FAREWELL_MS / FAREWELL_MS) - 150);
  let last = await photo(page);
  const step = async () => {
    await passTime(page, 10);
    const [before, now] = [last, await photo(page)];
    last = now;
    return { box: await changedBox(page, before, now), by: await meanOf(page, before, now) };
  };
  // The camera slows down, so less changes in each step. The pieces take over as soon as it rests: if
  // that could be seen, more would change again.
  let change = await step();
  for (let i = 0; i < 40 && change.box; i++) {
    const next = await step();
    expect(next.by).toBeLessThan(change.by * 1.2);
    change = next;
  }
  expect(change.box, 'the camera has come to rest').toBeNull();
  const whole = last;
  expect(await changedBox(page, start, whole)).not.toBeNull();
  for (let i = 0; i < 40 && !change.box; i++) change = await step();
  const { box } = change;
  if (!box) throw new Error('No crack');
  expect(box.right - box.left).toBeLessThan(120);
  expect(box.bottom - box.top).toBeLessThan(120);
  await passTime(page, 1200);
  const all = await changedBox(page, whole, await photo(page));
  expect((all?.right ?? 0) - (all?.left ?? 0)).toBeGreaterThan(450);
  expect(problems).toEqual([]);
});

test('a planet that breaks up comes back after a lost graphics context', async ({
  context,
  page,
}) => {
  const problems = await openEnd(context, page);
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

test('there is one flash, and nothing flickers', async ({ context, page }) => {
  // Many pictures, of which only the brightness counts.
  await page.setViewportSize({ width: 480, height: 270 });
  await openEnd(context, page);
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
  await openEnd(context, page);
  await passTime(page, CALM_FAREWELL_MS / 2);
  await loseContexts(page);
  await passTime(page, CALM_FAREWELL_MS / 2 + 100);
  await expect(page.getByRole('main', { name: 'Next planet' })).toBeVisible();
});
