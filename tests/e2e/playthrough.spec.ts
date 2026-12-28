import { expect, test, type Page } from '@playwright/test';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { TECHNOLOGIES } from '../../src/data/technologies';
import {
  BUILD_KEYS,
  BUILDABLE_TYPES,
  type BuildableType,
  type Rotation,
} from '../../src/shared/building';
import { TO_DOMINION, TO_RESONANCE, TO_SOULSTEEL, type Action, type Chapter } from '../playthrough';
import { dragWorld, openGame, START, TILE } from './helpers';
import { prepare, RESONANCE, SOULSTEEL, stage4 } from './savedGame';

interface View {
  width: number;
  height: number;
  centre: { x: number; y: number };
}

/** Plays chapters at 4x speed. Afterwards `finished` stands on the Engine's panel. */
async function playWithMouse(
  page: Page,
  chapters: readonly Chapter[],
  view: View,
  finished: string,
) {
  const problems = await openGame(page);
  const { centre } = view;
  await page.setViewportSize(view);
  await page.getByRole('button', { name: '4x' }).click();

  // Show the whole area at once.
  const size = TILE * 0.25;
  await page.mouse.move(view.width / 2, view.height / 2);
  await page.mouse.wheel(0, 120);
  await dragWorld(page, (START.x - centre.x) * size, (START.y - centre.y) * size);
  const moveTo = async (x: number, y: number) => {
    await page.mouse.move(
      view.width / 2 + (x + 0.5 - centre.x) * size,
      view.height / 2 + (y + 0.5 - centre.y) * size,
    );
  };

  const status = page.getByRole('status');
  let tool: BuildableType | null = null;
  let rotation: Rotation = 0;
  const choose = async (what: BuildableType) => {
    if (tool !== what)
      await page.keyboard.press(BUILD_KEYS[BUILDABLE_TYPES.indexOf(what)]?.toLowerCase() ?? '');
    tool = what;
  };
  /** Drags, or tries again a little later while the Core cannot pay. */
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    for (;;) {
      await moveTo(...from);
      await page.mouse.down();
      await moveTo(...to);
      await page.waitForTimeout(60);
      const text = (await status.textContent()) ?? '';
      if (!text.startsWith('✕')) break;
      expect(text, `${tool} from ${from} to ${to}`).toContain('The Core does not hold enough');
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await page.waitForTimeout(500);
    }
    await page.mouse.up();
    await page.waitForTimeout(60);
  };

  const act = async (action: Action) => {
    if (action.do === 'draw') {
      await choose('conveyor');
      for (const [i, to] of action.points.entries()) {
        const from = action.points[i - 1];
        if (from) await drag(from, to);
      }
    } else if (action.do === 'place') {
      await choose(action.what);
      for (; rotation !== action.rotation; rotation = ((rotation + 1) % 4) as Rotation)
        await page.keyboard.press('r');
      const offset = Math.floor((BUILDINGS[action.what].size - 1) / 2);
      const tile = [action.at[0] + offset, action.at[1] + offset] as const;
      await drag(tile, tile);
    } else if (action.do === 'research') {
      const insight = page.getByRole('button', { name: /^Insight/ });
      await insight.click();
      const { name } = TECHNOLOGIES[action.technology];
      await page.getByRole('button', { name: `${name} for` }).click();
      await insight.click();
    } else {
      await page.keyboard.press('Escape');
      tool = null;
      await drag(action.at, action.at);
      await page.getByRole('button', { name: action.name }).click();
    }
  };

  const engine = page.getByRole('button', { name: 'The Engine', exact: true });
  const started = Date.now();
  const log = (text: string) => {
    console.log(`${((Date.now() - started) / 1000).toFixed(0)} s: ${text}`);
  };
  for (const { name, stage, actions } of chapters) {
    // Chapters start at a stage or later.
    const later = [...ENGINE_STAGES.slice(stage).map((entry) => entry.name), 'not satisfied'];
    await expect(engine).toContainText(new RegExp(later.join('|')), { timeout: 600_000 });
    for (const action of actions) await act(action);
    log(`${name}: built`);
    await page.screenshot({ path: `test-results/playthrough-${name.replaceAll(' ', '-')}.png` });
  }
  await expect(engine).toContainText(finished, { timeout: 900_000 });
  log(`${finished}: reached`);
  await page.screenshot({ path: `test-results/playthrough-end-${chapters.length}.png` });
  expect(problems).toEqual([]);
}

// At 4x speed this takes many minutes, so it only runs with `npm run test:playthrough`. Each
// part starts from the save that the one before would end with, so that they can run at the same time.
test('a game with the mouse, from the start to the end of stage 6 @slow', async ({ page }) => {
  test.setTimeout(30 * 60_000);
  const view = { width: 1600, height: 1000, centre: { x: 128.5, y: 127 } };
  await playWithMouse(page, TO_RESONANCE, view, 'Exhumation');
});

test('a game with the mouse, from stage 7 to the end of stage 9 @slow', async ({ context }) => {
  test.setTimeout(30 * 60_000);
  await prepare(context, [stage4(100, 'auto-1', RESONANCE)]);
  const view = { width: 1600, height: 1400, centre: { x: 145.5, y: 158 } };
  await playWithMouse(await context.newPage(), TO_SOULSTEEL, view, 'The Binding');
});

test('a game with the mouse, from stage 10 to the end of the last stage @slow', async ({
  context,
}) => {
  test.setTimeout(30 * 60_000);
  await prepare(context, [stage4(100, 'auto-1', SOULSTEEL)]);
  const view = { width: 2300, height: 1200, centre: { x: 100, y: 130 } };
  await playWithMouse(await context.newPage(), TO_DOMINION, view, 'not satisfied');
});
