import { chromium, expect, test } from '@playwright/test';
import { parseSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { nextFrames, openGame, openMenu, reload, startPlanet, untilRunning } from './helpers';
import { database, openQuietPage, prepare, STAGE_4, stage4, tickOf } from './savedGame';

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
  // Now and then the browser drops the write of a closing page. Then the copy put aside has to be
  // there, which the next start stores.
  const saved = async () => {
    const aside = await watcher.evaluate(() => localStorage.getItem('leaving-save'));
    const { tick } = JSON.parse(aside ?? '{"tick":0}') as { tick: number };
    return Math.max((await database(watcher))[0]?.tick ?? 0, tick);
  };
  await expect.poll(saved, { timeout: 3000 }).toBeGreaterThanOrEqual(lastSeen);
  await context.close();

  context = await launch();
  page = await context.newPage();
  const problems = await openGame(page);
  expect(await tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await expect(page.getByRole('button', { name: 'The Engine', exact: true })).toContainText(
    'The Deep',
  );
  await page.waitForTimeout(2000);
  await page.getByRole('button', { name: 'Saves' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Slot 1' })).toContainText('min');
  expect(problems).toEqual([]);

  const quiet = await openQuietPage(context);
  const slot = (await database(quiet)).find(({ key }) => key === 'slot-1');
  await context.close();
  const continued = parseSave(slot?.text ?? '').state;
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
    await expect(page.getByRole('button', { name: 'The Engine', exact: true })).toContainText(
      'The Deep',
    );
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
  const engine = page.getByRole('button', { name: 'The Engine', exact: true });
  const saves = page.getByRole('button', { name: 'Saves' });
  await saves.click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  const slot = page.getByRole('listitem').filter({ hasText: 'Slot 1' });
  await expect(slot).toContainText('The Deep');

  await page.getByRole('button', { name: 'Menu' }).click();
  const { name } = await startPlanet(page, 4);
  await expect(engine).toContainText('Ignition');

  // The game to continue is the new one.
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  await reload(page);
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  await expect(engine).toContainText('Ignition');

  // Loading works inside a game, and in the menu, where the game that was left has its own place.
  await saves.click();
  await expect(
    page
      .getByRole('listitem')
      .filter({ hasText: `${name}, system 4` })
      .first(),
  ).toBeVisible();
  await slot.getByRole('button', { name: 'Load' }).click();
  await slot.getByRole('button', { name: 'Leave this game?' }).click();
  await expect(engine).toContainText('The Deep');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  const left = page.getByRole('listitem').filter({ hasText: 'Last autosave' });
  await expect(left).toHaveCount(1);
  await left.getByRole('button', { name: 'Load' }).click();
  await untilRunning(page);
  await expect(engine).toContainText('The Deep');
  expect(problems).toEqual([]);
});

test('a save is deleted after a question, in a game and in the menu', async ({ context }) => {
  const quiet = await prepare(context, [stage4(100, 'slot-1'), stage4(101, 'slot-2')]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  const slot = (number: number) => page.getByRole('listitem').filter({ hasText: `Slot ${number}` });
  const keys = async () => (await database(quiet)).map(({ key }) => key);
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  // Nobody has read the question by the second click of a double click.
  await slot(1).getByRole('button', { name: 'Delete' }).dblclick();
  await expect(slot(1)).toContainText('The Deep');
  await page.mouse.move(0, 0);
  await slot(1).getByRole('button', { name: 'Delete' }).click();
  await slot(1).getByRole('button', { name: 'Delete for good?' }).click();
  await expect(slot(1)).toContainText('Empty');
  expect(await keys()).not.toContain('slot-1');
  expect(await keys()).toContain('slot-2');

  await page.getByRole('button', { name: 'Back' }).click();
  await startPlanet(page);
  await page.getByRole('button', { name: 'Saves' }).click();
  await slot(2).getByRole('button', { name: 'Delete' }).click();
  await slot(2).getByRole('button', { name: 'Delete for good?' }).click();
  await expect(slot(2)).toContainText('Empty');
  expect(await keys()).not.toContain('slot-2');
  expect(problems).toEqual([]);
});

test('a second tab says that it does not save', async ({ context }) => {
  const first = await context.newPage();
  await openGame(first);
  const second = await context.newPage();
  await openMenu(second);
  await expect(second.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  await startPlanet(second);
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
  await reload(page);
  await expect.poll(() => tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await expect(page.getByRole('alert')).toBeHidden();
  // It is an ordinary autosave now, and is not picked up again.
  expect(await database(page)).toHaveLength(2);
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
    await openMenu(page);
    await startPlanet(page);
    await expect(page.getByRole('alert')).toContainText('does not allow the game to store');
  });
}
