import { expect, test, type Locator, type Page } from '@playwright/test';
import { makeSystem } from '../../src/world/system';
import {
  calmly,
  compiled,
  giveBack,
  loseContexts,
  pause,
  refuse,
  refuseShader,
  zoom,
} from './graphics';
import {
  changedBox,
  continueGame,
  landOn,
  leaveWorld,
  nextFrames,
  openGame,
  openMenu,
  photo,
  openRound,
  untilRunning,
} from './helpers';
import { bring, choose, leaving, NEXT } from './leavingGame';
import { BELT } from './savedBelt';
import { FACTORY, prepare, stage4, tickOf } from './savedGame';

// The world, or a part of it, cannot be drawn. The game goes on all the same.

test('says so if the world cannot be drawn, and does not wait for it', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      return this.closest('#world') ? null : (Reflect.apply(original, this, args) as unknown);
    } as typeof original;
  });
  const problems = await openGame(page);
  await expect(page.getByRole('alert')).toContainText('cannot be drawn');
  expect(problems.join()).toContain('WebGL 2 is not available');
});

test('says so once if the driver refuses the ground, and the game can be saved', async ({
  page,
}) => {
  // Only the ground looks up tiles.
  await refuseShader(page, 'usampler2D tiles');
  const problems = await openRound(page);
  const notice = page.locator('#world').getByRole('alert');
  await expect(notice).toContainText('cannot be drawn');
  for (let i = 0; i < 5; i++) await nextFrames(page);
  expect(await compiled(page)).toBe(1);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain('Could not draw the world. Error: Shader:');

  const tick = await tickOf(page);
  await expect.poll(() => tickOf(page)).toBeGreaterThan(tick);
  await page.getByRole('button', { name: 'Saves' }).click();
  const slot = page.getByRole('listitem').filter({ hasText: 'Slot 1' });
  await expect(slot).toContainText('Empty');
  await slot.getByRole('button', { name: 'Save' }).click();
  await expect(slot).not.toContainText('Empty');
  await page.getByRole('button', { name: 'Saves' }).click();
  await pause(page);
  // From afar there is a planet, but the notice is still over it.
  await zoom(page, -2);
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  const inTheMiddle = () =>
    page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.role);
  expect(await inTheMiddle()).toBe('alert');
  await zoom(page, 2);
  const without = await photo(page);

  // With another context it may work again.
  await refuse(page, false);
  await loseContexts(page);
  await giveBack(page);
  await expect(notice).toHaveCount(0);
  const box = await changedBox(page, without, await photo(page));
  expect((box?.right ?? 0) - (box?.left ?? 0)).toBeGreaterThan(1000);
  expect(problems).toHaveLength(1);
});

test('a planet that could not be drawn from afar is tried again the next time', async ({
  context,
  page,
}) => {
  await calmly(context);
  await page.addInitScript(() => {
    const asked = { count: 0 };
    Object.assign(window, { asked });
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      const isRefused = args[0] === 'webgl2' && this.closest('[data-globe]') && ++asked.count === 1;
      return isRefused ? null : (Reflect.apply(original, this, args) as unknown);
    } as typeof original;
  });
  const askedFor = () =>
    page.evaluate(() => (window as unknown as { asked: { count: number } }).asked.count);
  const problems = await openRound(page);
  await pause(page);
  await zoom(page, -2);
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  const onlyStars = await photo(page);
  expect(await askedFor()).toBe(1);

  await zoom(page, 1);
  await expect(page.locator('#world [data-globe]')).toBeHidden();
  await zoom(page, -1);
  const planet = await changedBox(page, onlyStars, await photo(page));
  expect((planet?.right ?? 0) - (planet?.left ?? 0)).toBeGreaterThan(400);
  expect(await askedFor()).toBe(2);
  expect(problems).toEqual([]);
});

/** Only the globe has cracks. */
const GLOBE = 'uniform float crack';
const NO_PLANET = 'Could not draw the planet. Error: ';

test('a game starts although the driver refuses the globe', async ({ page }) => {
  await refuseShader(page, GLOBE);
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  const planets = page.getByRole('list', { name: 'Planets' }).getByRole('button');
  await page.getByLabel('System number').fill('4');
  const { planets: expected } = makeSystem(4);
  await expect(planets).toHaveCount(expected.length);
  for (const [i, { name }] of expected.entries()) {
    await expect(planets.nth(i)).toContainText(name);
    await expect(planets.nth(i).getByText(name)).toBeVisible();
  }
  await landOn(page, expected[0]?.name ?? '');
  await untilRunning(page);
  // New planets do without it.
  expect(await compiled(page)).toBe(0);
  expect(problems).toEqual([]);
});

test('an older game goes on although the driver refuses the globe', async ({ page }) => {
  await refuseShader(page, GLOBE);
  const problems = await openRound(page);
  const map = page.getByRole('region', { name: 'Star map' });
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Star map' }).click();
    await expect(map.getByText('You are here')).toBeVisible();
    // Once, however often the map is shown.
    await expect.poll(() => compiled(page)).toBe(1);
    await page.keyboard.press('Escape');
  }

  // From afar there are only the stars.
  await zoom(page, -2);
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  for (let i = 0; i < 5; i++) await nextFrames(page);
  expect(await compiled(page)).toBe(2);
  expect(problems).toHaveLength(2);
  for (const problem of problems) expect(problem).toContain(NO_PLANET);
});

test('the next planet can be chosen although the driver refuses the globe', async ({
  context,
  page,
}) => {
  test.setTimeout(90_000);
  await calmly(context);
  await refuseShader(page, GLOBE);
  await bring(page, leaving(20));
  const problems: string[] = [];
  page.on('pageerror', ({ message }) => problems.push(message));
  await page.goto('/');
  const map = page.getByRole('main', { name: 'Next planet' });
  await expect(map).toBeVisible({ timeout: 60_000 });
  await expect(map.getByText(NEXT)).toBeVisible();
  // For the farewell.
  expect(await compiled(page)).toBe(1);
  await choose(page);
  await expect(page.getByTestId('place')).toHaveText(NEXT, { timeout: 60_000 });
  await untilRunning(page);
  expect(problems).toEqual([]);
});

test('says once if the globe cannot be made anew, and tries again the next time', async ({
  page,
}) => {
  await refuseShader(page, GLOBE, false);
  const problems = await openRound(page);
  await zoom(page, -2);
  const globe = page.locator('#world [data-globe] canvas').nth(1);
  await expect(globe).toBeVisible();
  await refuse(page, true);
  await loseContexts(page);
  await giveBack(page);
  for (let i = 0; i < 5; i++) await nextFrames(page);
  await expect(globe).toBeHidden();
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(NO_PLANET);

  await refuse(page, false);
  await loseContexts(page);
  await giveBack(page);
  await expect(globe).toBeVisible();
  expect(problems).toHaveLength(1);
});

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Nothing there');
  return box;
};
const lacking = (page: Page) => page.getByText('Some pictures could not be loaded.');
/** The browser reports each request that failed, too. */
const ours = (problems: string[]) =>
  problems.filter((problem) => !problem.startsWith('Failed to load resource'));

for (const file of ['sprites-5.png', 'sprites.json', 'deposits.png'])
  test(`says so if ${file} cannot be loaded`, async ({ page }) => {
    await page.route(`**/${file}`, (route) => route.abort());
    const problems = await openRound(page);
    await expect(lacking(page)).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText(
      'Some pictures could not be loaded. Loading the page again may bring them back, but what is not saved is lost.',
    );
    await zoom(page, -2);
    await expect(page.locator('#world [data-globe]')).toBeVisible();
    await expect(lacking(page)).toBeVisible();
    expect(ours(problems).filter((problem) => problem.includes(`Could not load ${file}.`))).toEqual(
      [expect.any(String)],
    );
  });

test('the line about missing pictures leaves room and clicks to everything else', async ({
  context,
}) => {
  await prepare(context, [stage4(100, 'auto-1', FACTORY)]);
  await context.addInitScript(() => {
    if (location.protocol.startsWith('http'))
      localStorage.setItem('settings', JSON.stringify({ interfaceSize: 130 }));
  });
  const page = await context.newPage();
  await page.route('**/sprites-5.png', (route) => route.abort());
  await openMenu(page);
  await page.setViewportSize({ width: 1024, height: 640 });
  await continueGame(page);
  const line = await boxOf(lacking(page));
  const stock = await boxOf(page.getByRole('region', { name: /stock/ }));
  const footer = await boxOf(page.locator('footer'));
  expect(line.x).toBeGreaterThanOrEqual(0);
  expect(line.x + line.width).toBeLessThanOrEqual(1024);
  expect(line.y).toBeGreaterThanOrEqual(stock.y + stock.height);
  expect(line.y + line.height).toBeLessThan(Math.min(footer.y, 640 / 2));
  const under = await page.evaluate(
    ([x, y]) => !!document.elementFromPoint(x, y)?.closest('#world'),
    [line.x + line.width / 2, line.y + line.height / 2] as const,
  );
  expect(under).toBe(true);
});

test('a picture that comes at the second try is drawn, and nothing is said', async ({
  context,
}) => {
  await calmly(context);
  const seen: string[] = [];
  const asked = new Map<string, number>();
  for (const isBlocked of [false, true]) {
    const page = await context.newPage();
    // Only the world asks for these.
    if (isBlocked)
      await page.route(/\/(ground-cinder|corruption|deposits)\.\w+$/, async (route) => {
        const count = (asked.get(route.request().url()) ?? 0) + 1;
        asked.set(route.request().url(), count);
        await (count === 1 ? route.abort() : route.continue());
      });
    const problems = await openGame(page);
    await pause(page);
    await leaveWorld(page);
    seen.push(await photo(page));
    await expect(lacking(page)).toHaveCount(0);
    expect(ours(problems)).toEqual([]);
    if (isBlocked) {
      expect([...asked.values()]).toEqual([2, 2, 2]);
      expect(await changedBox(page, seen[0] ?? '', seen[1] ?? '')).toBeNull();
    }
    await page.close();
  }
});

test('a save that fails to open is told in the menu, and can be tried again', async ({ page }) => {
  const problems = await openGame(page);
  await page.goto('/');
  const goOn = page.getByRole('button', { name: /^Continue/ });
  await expect(goOn).toBeVisible();
  // The saves are put in order before one is opened.
  await page.evaluate(() => {
    const { sort } = Array.prototype;
    Array.prototype.sort = () => {
      Array.prototype.sort = sort;
      throw new Error('Out of order');
    };
  });
  await goOn.click();
  await expect(page.getByRole('alert')).toContainText('The save could not be opened.');
  await goOn.click();
  await untilRunning(page);
  await expect(page.getByText('The save could not be opened.')).toHaveCount(0);
  expect(problems).toEqual([expect.stringContaining('Could not open the save.')]);
});

test('on a ball too, what cannot be drawn or loaded is told, and the game goes on', async ({
  context,
}) => {
  await prepare(context, [stage4(100, 'auto-1', BELT)]);
  const page = await context.newPage();
  await page.route('**/sprites-5.png', (route) => route.abort());
  await refuseShader(page, 'usampler2D tiles');
  const problems = await openGame(page);
  const notice = page.locator('#world').getByRole('alert');
  await expect(notice).toContainText('cannot be drawn');
  await expect(lacking(page)).toBeVisible();
  const tick = await tickOf(page);
  await expect.poll(() => tickOf(page)).toBeGreaterThan(tick);
  await pause(page);
  const without = await photo(page);

  await refuse(page, false);
  await loseContexts(page);
  await giveBack(page);
  await expect(notice).toHaveCount(0);
  await expect(lacking(page)).toBeVisible();
  const box = await changedBox(page, without, await photo(page));
  expect((box?.right ?? 0) - (box?.left ?? 0)).toBeGreaterThan(1000);
  const told = ours(problems);
  expect(told.filter((problem) => problem.includes('Could not draw the world.'))).toHaveLength(1);
  expect(told.filter((problem) => problem.includes('Could not load sprites-5.png.'))).toHaveLength(
    1,
  );
});
