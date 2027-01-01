import { expect, type Locator, type Page } from '@playwright/test';
import { BallCamera } from '../../src/game/ballCamera';
import type { OrbitView } from '../../src/game/OrbitView';
import { toScreen, type BallView } from '../../src/game/render/projection';
import type { Tile } from '../../src/shared/building';
import { TILE_SIZE } from '../../src/shared/grid';
import type { Approaching } from '../../src/shared/planet';
import { nextFrames, VIEW } from './helpers';

// The screen on which the player chooses where to land.

/** Only what is built for development shows a test what is behind the screen. */
export const DEVELOPMENT = 'http://localhost:4174';
export const planet = (page: Page) => page.getByRole('application');
export const CANVAS = '[role=application] canvas';

/** What the page shows a test. It tells the player none of this. */
export type Shown = Window & {
  approaching: Approaching;
  orbitView: OrbitView;
  clicked: Tile | null;
};

/** Which planet of a system, by its place from 1 to 6. */
export interface Where {
  readonly system: number;
  readonly place: number;
}

/** Selects it on the star map of a new game, which is opened first. Returns the button that leads there. */
export async function selectPlanet(page: Page, { system, place }: Where): Promise<Locator> {
  await page.goto('/');
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByLabel('System number').fill(String(system));
  const planets = page.getByRole('list', { name: 'Planets' });
  await planets
    .getByRole('button')
    .nth(place - 1)
    .click();
  return page.getByRole('button', { name: /^Approach / });
}

/** Opens it for a new game and collects errors, which the test should expect to be empty at the end. */
export async function openApproach(page: Page, where: Where, size = VIEW): Promise<string[]> {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    // The browser only warns of too many graphics contexts.
    if (message.type() === 'error' || /WebGL contexts|INVALID_/.test(message.text()))
      problems.push(message.text());
  });
  await page.setViewportSize(size);
  await (await selectPlanet(page, where)).click();
  await expect(planet(page)).toHaveAttribute('aria-busy', 'false');
  await page.evaluate(() => {
    const shown = window as unknown as Shown;
    shown.clicked = null;
    const { onClick } = shown.approaching;
    shown.approaching.onClick = (at) => {
      shown.clicked = at;
      onClick?.(at);
    };
  });
  return problems;
}

/** What it shows at first. */
export function firstView({ width, height } = VIEW): BallView {
  const camera = new BallCamera();
  camera.resize(width, height);
  return camera.view;
}

/** Where the middle of a tile is on the screen. */
export function screenOf(view: BallView, x: number, y: number) {
  const at = toScreen(view, (x + 0.5) * TILE_SIZE, (y + 0.5) * TILE_SIZE);
  if (!at) throw new Error(`${x}, ${y} is not in view`);
  return at;
}

export const viewNow = (page: Page): Promise<BallView> =>
  page.evaluate(() => (window as unknown as Shown).orbitView.camera.view);

/** The tile under the marker. */
export async function pointedNow(page: Page): Promise<Tile | null> {
  await nextFrames(page);
  return page.evaluate(() => (window as unknown as Shown).orbitView.pointed);
}
export async function pointed(page: Page): Promise<Tile> {
  const at = await pointedNow(page);
  if (!at) throw new Error('No tile');
  return at;
}
/** The tile that was clicked last. */
export const clicked = (page: Page) => page.evaluate(() => (window as unknown as Shown).clicked);
