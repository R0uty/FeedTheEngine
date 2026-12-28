import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { parseSave } from '../../src/saves/saveGame';
import type { SaveRecord } from '../../src/saves/saveStore';
import { Simulation } from '../../src/simulation/simulation';
import { nextFrames, openGame } from './helpers';

const STAGE_4 = readFileSync('tests/fixtures/save-v1.json', 'utf8');
const URL = 'http://localhost:4173/';

/** A page of the same site without the game, which would autosave while the test changes things. */
async function openQuietPage(context: BrowserContext): Promise<Page> {
  await context.route('**/quiet', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Quiet</p>' }),
  );
  const page = await context.newPage();
  await page.goto(`${URL}quiet`);
  return page;
}

/** Reads all saves, newest first, and stores the given ones. The game has to have run before. */
async function database(page: Page, put: SaveRecord[] = []): Promise<SaveRecord[]> {
  return page.evaluate(
    (records) =>
      new Promise<SaveRecord[]>((resolve, reject) => {
        const opening = indexedDB.open('feed-the-engine');
        opening.onerror = () => reject(new Error('Cannot open'));
        opening.onsuccess = () => {
          const saves = opening.result.transaction('saves', 'readwrite').objectStore('saves');
          for (const record of records) saves.put(record);
          const all = saves.getAll();
          all.onsuccess = () => {
            opening.result.close();
            resolve((all.result as SaveRecord[]).sort((a, b) => b.order - a.order));
          };
        };
      }),
    put,
  );
}

const stage4 = (order: number, key: string, text = STAGE_4): SaveRecord => {
  const { state } = parseSave(STAGE_4);
  return { key, order, savedAt: 0, tick: state.tick, stage: 4, problem: null, text };
};
const tickOf = async (page: Page) => Number(await page.getByTestId('tick').textContent());

/** Runs the game once, so that its database exists, and closes it. */
async function prepare(context: BrowserContext, records: SaveRecord[]): Promise<Page> {
  const game = await context.newPage();
  await openGame(game);
  await game.close();
  const quiet = await openQuietPage(context);
  await database(quiet, records);
  return quiet;
}

test('a stage 4 factory survives a restart of the browser and continues identically', async ({
  headless,
}, info) => {
  test.setTimeout(60_000);
  const profile = info.outputPath('profile');
  const launch = () => chromium.launchPersistentContext(profile, { headless });
  const { state } = parseSave(STAGE_4);

  let context = await launch();
  await prepare(context, [stage4(100, 'auto-1')]);
  await context.close();

  context = await launch();
  let page = await context.newPage();
  await openGame(page);
  expect(await tickOf(page)).toBeGreaterThanOrEqual(state.tick);
  await page.waitForTimeout(3000);
  // Nothing is saved by hand: closing the page has to be enough. `context.close()` alone would end
  // the browser like a crash, without telling the page.
  const lastSeen = await tickOf(page);
  const watcher = await openQuietPage(context);
  await page.close({ runBeforeUnload: true });
  await expect
    .poll(async () => (await database(watcher))[0]?.tick, { timeout: 3000 })
    .toBeGreaterThanOrEqual(lastSeen);
  await context.close();

  context = await launch();
  page = await context.newPage();
  const problems = await openGame(page);
  expect(await tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await expect(page.getByRole('button', { name: 'The Engine' })).toContainText('not satisfied');
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Saves' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Slot 1' })).toContainText('min');
  expect(problems).toEqual([]);

  const quiet = await openQuietPage(context);
  const saved = (await database(quiet)).find(({ key }) => key === 'slot-1');
  await context.close();
  const continued = parseSave(saved?.text ?? '').state;
  expect(continued.tick).toBeGreaterThan(state.tick + 90);
  const uninterrupted = new Simulation(state);
  while (uninterrupted.state.tick < continued.tick) uninterrupted.tick();
  expect(continued).toEqual(uninterrupted.state);
});

for (const [name, damage] of [
  ['cut off', (text: string) => text.slice(0, text.length / 2)],
  ['changed', (text: string) => text.replace('"type":"core"', '"type":"cake"')],
] as const) {
  test(`a save that is ${name} falls back to the previous one and is kept`, async ({ context }) => {
    const damaged = stage4(101, 'auto-2', damage(STAGE_4));
    const quiet = await prepare(context, [stage4(100, 'auto-1'), damaged]);
    const page = await context.newPage();
    await openGame(page);
    await expect(page.getByRole('alert')).toContainText('The last save is damaged');
    await expect(page.getByRole('button', { name: 'The Engine' })).toContainText('not satisfied');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('alert')).toBeHidden();
    await page.getByRole('button', { name: 'Saves' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: '✕ damaged' })).toHaveCount(1);
    await page.close();
    expect((await database(quiet)).map(({ text }) => text)).toContain(damaged.text);
  });
}

test('save, start a new game, and load again', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1')]);
  const page = await context.newPage();
  const problems = await openGame(page);
  const engine = page.getByRole('button', { name: 'The Engine' });
  const saves = page.getByRole('button', { name: 'Saves' });
  await saves.click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  const slot = page.getByRole('listitem').filter({ hasText: 'Slot 1' });
  await expect(slot).toContainText('All stages complete');

  await page.getByRole('button', { name: 'New game' }).click();
  await expect(engine).toContainText('not satisfied');
  await page.getByRole('button', { name: 'Leave this game?' }).click();
  await expect(engine).toContainText('Ignition');

  // Reloading keeps the new game.
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  await page.reload();
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  await expect(engine).toContainText('Ignition');

  await saves.click();
  await slot.getByRole('button', { name: 'Load' }).click();
  await slot.getByRole('button', { name: 'Leave this game?' }).click();
  await expect(engine).toContainText('not satisfied');
  expect(problems).toEqual([]);
});

test('a second tab says that it does not save', async ({ context }) => {
  const first = await context.newPage();
  await openGame(first);
  const second = await context.newPage();
  await openGame(second);
  await expect(second.getByRole('alert')).toContainText('already open in another tab');
  await nextFrames(second);
  await expect(first.getByRole('alert')).toBeHidden();
});

test('a page that ends before its save is written loses nothing', async ({ context }) => {
  const page = await context.newPage();
  await openGame(page);
  await expect.poll(() => tickOf(page)).toBeGreaterThan(40);
  const lastSeen = await tickOf(page);
  // Quitting the whole browser cuts the database off like this.
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new Error('Too late');
    };
  });
  await page.reload();
  await expect(page.locator('#world canvas')).toBeVisible();
  await expect.poll(() => tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await expect(page.getByRole('alert')).toBeHidden();
  // It is an ordinary autosave now, and is not picked up again.
  expect(await database(page)).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

for (const [name, block] of [
  ['without a database', () => Object.defineProperty(window, 'indexedDB', { value: undefined })],
  [
    'with all site data blocked',
    () => {
      const deny = () => {
        throw new DOMException('Denied', 'SecurityError');
      };
      for (const storage of ['indexedDB', 'sessionStorage', 'localStorage'])
        Object.defineProperty(window, storage, { get: deny });
      LockManager.prototype.request = () =>
        Promise.reject(new DOMException('Denied', 'SecurityError'));
    },
  ],
] as const) {
  test(`${name} the game still runs, and says that it cannot save`, async ({ page }) => {
    await page.addInitScript(block);
    await openGame(page);
    await expect(page.getByRole('alert')).toContainText('does not allow the game to store');
  });
}
