import { expect, test } from '@playwright/test';
import { giveBack, loseContexts, zoom } from './graphics';
import { changedBox, leaveWorld, photo } from './helpers';
import { boxOf, firstCamera, openBelt } from './savedBelt';

test('a game on a belt marks the tile under the pointer on both sides of the line', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const { view } = firstCamera();
  const before = await photo(page);
  // Bare ground.
  for (const [x, y] of [
    [382, 28],
    [6, 31],
  ] as const) {
    const tile = boxOf(view, x, y);
    await page.mouse.move((tile.left + tile.right) / 2, (tile.top + tile.bottom) / 2);
    const box = await changedBox(page, before, await photo(page));
    if (!box) throw new Error(`Nothing is marked at ${x}, ${y}`);
    for (const side of ['left', 'top', 'right', 'bottom'] as const)
      expect(Math.abs(box[side] - tile[side])).toBeLessThan(2.5);
    await leaveWorld(page);
  }
  expect(problems).toEqual([]);
});

test('a game on a belt goes on from the ground to the whole planet, also with a new context', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const near = await photo(page);
  await zoom(page, -12);
  const afar = await photo(page);
  // No tile is marked there, though the pointer is on the planet.
  await page.mouse.move(640, 360);
  expect(await photo(page)).toBe(afar);
  await leaveWorld(page);
  expect(await loseContexts(page)).toBeGreaterThan(0);
  await giveBack(page);
  await expect.poll(() => photo(page)).toBe(afar);
  await zoom(page, 12);
  await expect.poll(() => photo(page)).not.toBe(afar);
  expect(near).not.toBe(afar);
  expect(problems).toEqual([]);
});
