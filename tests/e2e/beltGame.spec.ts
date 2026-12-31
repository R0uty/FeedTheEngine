import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BallCamera } from '../../src/game/ballCamera';
import { toScreen, type BallView } from '../../src/game/render/projection';
import { startView } from '../../src/game/startView';
import { parseSave } from '../../src/saves/saveGame';
import { TILE_SIZE } from '../../src/shared/grid';
import { Simulation } from '../../src/simulation/simulation';
import { calmly, giveBack, loseContexts, pause, zoom } from './graphics';
import { changedBox, leaveWorld, openGame, photo, VIEW } from './helpers';
import { prepare, stage4 } from './savedGame';

/** A small factory on a belt. The line where the belt meets itself runs through it. */
const BELT = readFileSync('tests/fixtures/save-v12.json', 'utf8');

/** Opens it as a player does, and stops it. */
async function openBelt(context: BrowserContext): Promise<{ page: Page; problems: string[] }> {
  await calmly(context);
  await prepare(context, [stage4(100, 'manual-belt', BELT)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  await pause(page);
  await leaveWorld(page);
  return { page, problems };
}

/** What the game shows at first. */
function firstView(): BallView {
  const world = new Simulation(parseSave(BELT).state).planet('home')?.world;
  if (!world) throw new Error('No home');
  const camera = new BallCamera(startView(world));
  camera.resize(VIEW.width, VIEW.height);
  return camera.view;
}

/** Where the corners of a tile are on the screen. */
function boxOf(view: BallView, x: number, y: number) {
  const corners = [0, 1].flatMap((right) =>
    [0, 1].map((down) => toScreen(view, (x + right) * TILE_SIZE, (y + down) * TILE_SIZE)),
  );
  const [xs, ys] = [corners.map((at) => at?.x ?? NaN), corners.map((at) => at?.y ?? NaN)];
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

test('a game on a belt marks the tile under the pointer on both sides of the line', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const view = firstView();
  const before = await photo(page);
  // Bare ground.
  for (const [x, y] of [
    [382, 24],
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
