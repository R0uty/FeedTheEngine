import { expect, type Page } from '@playwright/test';
import { serializeSave } from '../../src/saves/saveGame';
import type { SaveRecord } from '../../src/saves/saveStore';
import type { SystemPlanet } from '../../src/shared/planet';
import { makeSystem } from '../../src/world/system';
import { Simulation } from '../../src/simulation/simulation';
import { openGame as onOpenGround, roundIn } from '../unit/factory';

export const VIEW = { width: 1280, height: 720 };
export const TILE = 64;

/** Untouched, on the old square map, which the tests know their way on. All of it is in sight. */
const FRESH: SaveRecord = {
  key: 'auto-1',
  order: 1,
  savedAt: 0,
  tick: 0,
  stage: 0,
  problem: null,
  text: serializeSave(onOpenGround(1).state, 0),
};

const ORDINARY = ({ kind }: SystemPlanet) => kind === 'ordinary';
/** A journey as it began before there were belts, on the ordinary planet of system 4. */
const onRoundMap = (): SaveRecord => {
  const system = makeSystem(4);
  const { state } = new Simulation(roundIn(system, system.planets.findIndex(ORDINARY)));
  return { ...FRESH, text: serializeSave(state, 0) };
};

/** Stores the game if there is no save at all, before the game itself is opened. */
async function ensureSave(page: Page, record = FRESH): Promise<void> {
  await page.route('**/empty', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Empty</p>' }),
  );
  await page.goto('/empty');
  await page.evaluate(
    (record) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('feed-the-engine', 1);
        opening.onupgradeneeded = () =>
          opening.result.createObjectStore('saves', { keyPath: 'key' });
        opening.onerror = () => reject(new Error('Cannot open'));
        opening.onsuccess = () => {
          const change = opening.result.transaction('saves', 'readwrite');
          const saves = change.objectStore('saves');
          const count = saves.count();
          count.onsuccess = () => {
            if (count.result === 0 && !localStorage.getItem('leaving-save')) saves.put(record);
          };
          change.oncomplete = () => {
            opening.result.close();
            resolve();
          };
        };
      }),
    record,
  );
}

/** Goes on with the newest save, or with a fresh game on the old square map if there is none. */
export async function openGame(page: Page): Promise<string[]> {
  await ensureSave(page);
  const problems = await openMenu(page);
  await continueGame(page);
  return problems;
}

/** Goes on with an older journey, whose planet has a round map. */
export async function openRound(page: Page): Promise<string[]> {
  await ensureSave(page, onRoundMap());
  const problems = await openMenu(page);
  await continueGame(page);
  return problems;
}

/** The same again after a reload, which leads to the menu. */
export async function reload(page: Page): Promise<void> {
  await page.reload();
  await continueGame(page);
}

/** From the menu that is open. */
export async function continueGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Continue/ }).click();
  await untilRunning(page);
}

/** Starts a new game on the ordinary planet of a system, from the menu that is open. */
export async function startPlanet(page: Page, number?: number): Promise<SystemPlanet> {
  await page.getByRole('button', { name: /^New game/ }).click();
  const field = page.getByLabel('System number');
  if (number) await field.fill(String(number));
  const planet = makeSystem(Number(await field.inputValue())).planets.find(ORDINARY);
  if (!planet) throw new Error('No ordinary planet');
  await landOn(page, planet.name);
  await untilRunning(page);
  return planet;
}

/** Goes from the star map that is open to the landing screen of a planet. */
export async function goNear(page: Page, name: string): Promise<void> {
  await page.getByRole('list', { name: 'Planets' }).getByRole('button', { name }).click();
  await page.getByRole('button', { name: `Approach ${name}`, exact: true }).click();
  await expect(page.getByRole('application')).toHaveAttribute('aria-busy', 'false');
}

/** Lands on a planet of the star map that is open, where the game itself would. */
export async function landOn(page: Page, name: string): Promise<void> {
  await goNear(page, name);
  await page.getByRole('button', { name: 'Choose for me' }).click();
  await page.getByRole('button', { name: 'Land here' }).click();
}

/** Opens the page and collects errors, which the test should expect to be empty at the end. */
export async function openMenu(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('console', (message) => {
    // The browser only warns when WebGL refuses a call.
    if (message.type() === 'error' || message.text().includes('INVALID_'))
      problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.setViewportSize(VIEW);
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  return problems;
}

export async function untilRunning(page: Page): Promise<void> {
  await expect(page.locator('#world canvas')).toBeVisible();
  await expect
    .poll(async () => Number(await page.getByTestId('tick').textContent()))
    .toBeGreaterThan(0);
  // A saved game has ticks from the start. The world takes input once its pictures are there.
  await expect(page.locator('#world')).toHaveAttribute('aria-busy', 'false');
  await nextFrames(page);
}

/** Waits until the game has drawn what happened so far. */
export async function nextFrames(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
}

/** Moves the pointer onto the HUD, where it highlights nothing in the world. */
export async function leaveWorld(page: Page): Promise<void> {
  await page.mouse.move(400, 10);
  await nextFrames(page);
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A picture of the world without the HUD. */
export async function photo(page: Page): Promise<string> {
  await nextFrames(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  // Keep the coordinates: the HUD is masked, not cropped.
  const image = await page.screenshot({
    mask: [
      page.locator('header'),
      page.locator('footer'),
      page.locator('aside'),
      page.locator('[data-hud]'),
    ],
    clip: { x: 0, y: 0, width, height },
  });
  return image.toString('base64');
}

/** The smallest box around all pixels that differ between two pictures. */
export async function changedBox(page: Page, before: string, after: string): Promise<Box | null> {
  return page.evaluate(
    async ([a, b]) => {
      const pixels = async (base64: string) => {
        const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
        if (!context) throw new Error('No 2D context');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [one, two] = [await pixels(a), await pixels(b)];
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      for (let i = 0; i < one.data.length; i += 4) {
        const difference = [0, 1, 2].reduce(
          (sum, c) => sum + Math.abs((one.data[i + c] ?? 0) - (two.data[i + c] ?? 0)),
          0,
        );
        if (difference < 24) continue;
        const x = (i / 4) % one.width;
        const y = Math.floor(i / 4 / one.width);
        box.left = Math.min(box.left, x);
        box.top = Math.min(box.top, y);
        box.right = Math.max(box.right, x + 1);
        box.bottom = Math.max(box.bottom, y + 1);
      }
      return box.left === Infinity ? null : box;
    },
    [before, after] as const,
  );
}

/** Drags the world with the middle button, by any number of screen pixels. */
export async function dragWorld(page: Page, dx: number, dy: number): Promise<void> {
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 400);
  let [doneX, doneY] = [0, 0];
  for (let i = 1; i <= steps; i++) {
    const [toX, toY] = [Math.round((dx * i) / steps), Math.round((dy * i) / steps)];
    await page.mouse.move(640, dy > 0 ? 100 : 600);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(640 + toX - doneX, (dy > 0 ? 100 : 600) + toY - doneY);
    await page.mouse.up({ button: 'middle' });
    [doneX, doneY] = [toX, toY];
  }
  await nextFrames(page);
}

/** What the game shows at first with seed 1: halfway between the Engine and the iron. */
export const START = { x: 129.5, y: 118, zoom: 0.5 };

/** The same after the landing on Rime: halfway between the pad and the Core. */
export const RIME_START = { x: 128, y: 128, zoom: 0.5 };

/** The tile in the middle of the view after `moveToOpenGround`. */
export const OPEN_GROUND = 108;

/** Moves from the starting view, at the given zoom, to empty ground away from the Engine. */
export async function moveToOpenGround(page: Page, zoom: number): Promise<void> {
  const pixels = (tiles: number) => tiles * TILE * zoom;
  await dragWorld(page, pixels(START.x - OPEN_GROUND), pixels(START.y - OPEN_GROUND));
}
