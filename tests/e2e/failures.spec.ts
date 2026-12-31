import { expect, test } from '@playwright/test';
import { calmly, giveBack, loseContexts, pause, zoom } from './graphics';
import {
  changedBox,
  leaveWorld,
  nextFrames,
  openGame,
  openMenu,
  photo,
  startPlanet,
} from './helpers';
import { tickOf } from './savedGame';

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

type Broken = Window & { broken: { isOn: boolean; compiled: number } };

test('says so once if the driver refuses the ground, and the game can be saved', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const broken = { isOn: true, compiled: 0 };
    Object.assign(window, { broken });
    const gl = WebGL2RenderingContext.prototype;
    const { shaderSource } = gl;
    gl.shaderSource = function (this: WebGL2RenderingContext, shader, source) {
      // Only the ground looks up tiles.
      const isGround = source.includes('usampler2D tiles');
      if (isGround) broken.compiled += 1;
      shaderSource.call(this, shader, isGround && broken.isOn ? `${source} broken` : source);
    };
  });
  const problems = await openGame(page);
  const notice = page.locator('#world').getByRole('alert');
  await expect(notice).toContainText('cannot be drawn');
  for (let i = 0; i < 5; i++) await nextFrames(page);
  expect(await page.evaluate(() => (window as unknown as Broken).broken.compiled)).toBe(1);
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
  await leaveWorld(page);
  const without = await photo(page);

  // With another context it may work again.
  await page.evaluate(() => ((window as unknown as Broken).broken.isOn = false));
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
  const problems = await openMenu(page);
  await startPlanet(page, 4);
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
