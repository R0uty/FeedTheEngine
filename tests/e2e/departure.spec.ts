import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { startView } from '../../src/game/startView';
import { parseSave } from '../../src/saves/saveGame';
import type { SaveRecord } from '../../src/saves/saveStore';
import type { Simulation } from '../../src/simulation/simulation';
import { generateWorld } from '../../src/world/generateWorld';
import { editState, leaveFor, PLENTY, ticks } from '../unit/factory';
import { gateOf } from '../unit/gateSite';
import { contextsNow, countContexts, countDraws, drawnNow, hide } from './graphics';
import {
  continueGame,
  goNear,
  nextFrames,
  openGame,
  openMenu,
  TILE,
  untilRunning,
} from './helpers';
import { bring, choose, leaving, NEXT, ready, SEED, textOf } from './leavingGame';
import { database, openQuietPage, prepare, tickOf } from './savedGame';

const record = (simulation: Simulation): SaveRecord => ({
  ...{ key: 'auto-1', order: 100, savedAt: 0, tick: 0, stage: 6, place: 0, problem: null },
  game: 'the-one',
  text: textOf(simulation),
});

/** With calmer effects, the end of a planet takes less than half the time. */
const calm = (context: BrowserContext) =>
  context.addInitScript(() => {
    if (location.protocol.startsWith('http') && !localStorage.getItem('settings'))
      localStorage.setItem('settings', JSON.stringify({ calmEffects: true }));
  });

const withoutDatabase = (page: Page) =>
  page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));

/** Selects what covers a corner of tiles. The view has to be the one that a game begins with. */
async function select(page: Page, x: number, y: number): Promise<void> {
  const start = startView(generateWorld(SEED, 'home', 'round'));
  const size = TILE * start.zoom;
  // From the middle of the view, which is pulled over if the place is too far out.
  let [right, down] = [x * size - start.x * start.zoom, y * size - start.y * start.zoom];
  while (Math.abs(right) > 380 || Math.abs(down) > 200) {
    const [dx, dy] = [right, down].map((way) => Math.max(-200, Math.min(200, way))) as [
      number,
      number,
    ];
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(640 - dx, 360 - dy, { steps: 4 });
    await page.mouse.up({ button: 'middle' });
    [right, down] = [right - dx, down - dy];
  }
  await page.mouse.click(640 + right, 360 + down);
  await nextFrames(page);
}
const selectEngine = (page: Page) => select(page, 128, 128);

const overload = (page: Page) => page.getByRole('button', { name: 'Overload the Engine' });
const question = (page: Page) => page.getByRole('button', { name: /The planet will not remain/ });
const place = (page: Page) => page.getByTestId('place');
const countdown = (page: Page) => page.getByTestId('countdown');
const report = (page: Page) => page.getByRole('region', { name: 'Departure report' });
const stock = (page: Page) => page.getByRole('region', { name: /stock/ });

/** Overloads the Engine and has time run fast. */
async function leave(page: Page): Promise<void> {
  await selectEngine(page);
  await overload(page).click();
  await expect(question(page)).toContainText('640 items in the Gate');
  await question(page).click();
  await expect(countdown(page)).toContainText('Overload in');
  await page.getByRole('button', { name: '4x' }).click();
}

async function expectNext(page: Page): Promise<void> {
  await expect(place(page)).toHaveText(NEXT, { timeout: 60_000 });
  await untilRunning(page);
  // The starter kit and the cargo.
  await expect(stock(page)).toContainText('Steel 540');
  await expect(stock(page)).toContainText('Relay 350');
  await expect(page.getByRole('button', { name: 'The Engine', exact: true })).toContainText(
    'Exhumation',
  );
}

test('the Engine is overloaded, Cinder is gone, and loading brings it back', async ({
  context,
}) => {
  test.setTimeout(120_000);
  await prepare(context, [record(ready())]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  await expect(place(page)).toHaveText('Cinder');
  await leave(page);

  // Nothing of the old planet can be used while it breaks up.
  await expect(page.getByText('Cinder is written off.')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  await expect(page.locator('footer')).toHaveCount(0);

  await choose(page);
  await expectNext(page);
  await expect(report(page)).toContainText('Cinder is written off');
  await expect(report(page)).toContainText('640 items and the starter kit');
  await report(page).getByRole('button', { name: 'Close' }).click();
  await expect(report(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Star map' }).click();
  const map = page.getByRole('region', { name: 'Star map' });
  await expect(map.getByRole('button', { name: 'Cinder' })).toContainText('Written off');
  await expect(map).toContainText('No Gate leads on from this planet.');
  await expect(map).not.toContainText('Once this planet is gone');
  await map.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Saves' }).click();
  const before = page.getByRole('listitem').filter({ hasText: 'Before the departure' });
  await expect(before).toHaveCount(1);
  await before.getByRole('button', { name: 'Load' }).click();
  await before.getByRole('button', { name: 'Leave this game?' }).click();
  await expect(place(page)).toHaveText('Cinder');
  await untilRunning(page);
  await expect(countdown(page)).toHaveCount(0);
  await selectEngine(page);
  await expect(overload(page)).toBeEnabled();

  // Each time the tab is hidden, the old planet is saved. There are three places for that.
  for (let i = 0; i < 4; i++) {
    const tick = await tickOf(page);
    await expect.poll(() => tickOf(page)).toBeGreaterThan(tick);
    await hide(page, true);
    await hide(page, false);
  }

  // The report is for whoever has just arrived, not for whoever loads.
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: 'After the departure' })
    .getByRole('button', { name: 'Load' })
    .click();
  await expect(place(page)).toHaveText(NEXT);
  await expect(report(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a Gate faces nowhere', async ({ context }) => {
  const game = ready();
  await prepare(context, [record(game)]);
  const page = await context.newPage();
  await openMenu(page);
  await continueGame(page);
  const { x, y } = gateOf(game);
  await select(page, x + 3, y + 3);
  const inspector = page.getByRole('complementary', { name: 'Selected building' });
  await expect(inspector).toContainText('Demon Gate');
  await expect(inspector.getByTestId('position')).toHaveText(`${x}, ${y}`);
  await expect(inspector.getByTestId('facing')).toHaveCount(0);
});

test('a double click does not answer the question, and what the Core lacks is named', async ({
  context,
}) => {
  const quiet = await prepare(context, [record(ready({ ...PLENTY, steel: 40, cog: 97 }))]);
  let page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  await selectEngine(page);
  await expect(overload(page)).toBeDisabled();
  await expect(page.getByTestId('overload-problem')).toHaveText(
    '✕ The Core still lacks 3 Cog, 160 Steel.',
  );
  await page.close();

  await database(quiet, [{ ...record(ready()), order: 200 }]);
  page = await context.newPage();
  await openMenu(page);
  await continueGame(page);
  await selectEngine(page);
  await overload(page).dblclick();
  await expect(question(page)).toBeVisible();
  await page.waitForTimeout(700);
  await expect(question(page)).toBeVisible();
  await expect(countdown(page)).toHaveCount(0);
  expect((await database(quiet)).some(({ key }) => key === 'departure')).toBe(false);
  await question(page).click();
  await expect(countdown(page)).toBeVisible();
  // Saved before, and without the countdown.
  const saved = (await database(quiet)).find(({ key }) => key === 'departure');
  expect(parseSave(saved?.text ?? '').state.journey).toMatchObject({ place: 0, countdown: null });
  expect(problems).toEqual([]);
});

test('without a database the next planet is reached all the same', async ({ context, page }) => {
  test.setTimeout(90_000);
  await calm(context);
  await withoutDatabase(page);
  await bring(page, ready());
  const problems: string[] = [];
  page.on('pageerror', ({ message }) => problems.push(message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  await page.goto('/');
  await untilRunning(page);
  await expect(report(page)).toHaveCount(0);
  await leave(page);
  await choose(page);
  await expectNext(page);
  await expect(report(page)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('does not allow the game to store');
  // What was handed over is used once.
  expect(await page.evaluate(() => history.state as unknown)).toBeNull();
  expect(problems).toEqual([]);
});

test('a page closed or hidden while the planet breaks up gets there later', async ({ context }) => {
  await calm(context);
  const quiet = await prepare(context, [record(leaving(20))]);
  let page = await context.newPage();
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  const farewell = () => page.getByText('Cinder is written off.');
  await expect(farewell()).toBeVisible();
  await page.close({ runBeforeUnload: true });
  await expect
    .poll(async () => parseSave((await database(quiet))[0]?.text ?? '').state.journey)
    .toMatchObject({ place: 0, countdown: 0 });

  page = await context.newPage();
  await openMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(farewell()).toBeVisible();
  // A tab in the background draws nothing. Time must not run on without anyone to see it.
  await hide(page, true);
  await hide(page, false);
  await countDraws(page);
  const map = page.getByRole('main', { name: 'Next planet' });
  await expect(map).toBeVisible({ timeout: 40_000 });
  // Nothing goes on behind it.
  await expect(page.locator('#world canvas')).toHaveCount(0);
  // The planets of the map are drawn once.
  await expect.poll(() => drawnNow(page)).toBe(0);
  // The choice can wait, and there is a way out of it.
  await map.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(map).toBeVisible({ timeout: 40_000 });
  await page.close({ runBeforeUnload: true });

  // Closed again before the choice.
  page = await context.newPage();
  await openMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await choose(page);
  await expectNext(page);
  await expect(report(page)).toBeVisible();
  expect(problems).toEqual([]);
});

test('a second tab reaches the next planet too, and leaves the first alone', async ({
  context,
}) => {
  await calm(context);
  const first = await context.newPage();
  await openGame(first);
  const second = await context.newPage();
  await bring(second, leaving(20));
  await second.goto('/');
  await choose(second);
  await expect(place(second)).toHaveText(NEXT, { timeout: 40_000 });
  await expect(second.getByRole('alert')).toContainText('already open in another tab');
  await expect(first.getByRole('alert')).toBeHidden();
  const saves = await database(await openQuietPage(context));
  expect(saves.every((save) => save.place === undefined)).toBe(true);
});

test('says so if the browser keeps nothing at all, and can try again', async ({
  context,
  page,
}) => {
  await calm(context);
  await withoutDatabase(page);
  await bring(page, leaving(20));
  await page.addInitScript(() => {
    const replace = history.replaceState.bind(history);
    let isRefused = true;
    history.replaceState = (state: unknown, title) => {
      if (state && isRefused) {
        isRefused = false;
        throw new DOMException('Too large', 'DataCloneError');
      }
      replace(state, title);
    };
  });
  await page.goto('/');
  await choose(page);
  await expect(page.getByRole('alert')).toContainText('does not open the next planet');
  const landHere = page.getByRole('button', { name: 'Land here' });
  await expect(page.getByTestId('landing')).toContainText('✕ The landing failed.');
  // The screen can be used again, and left.
  await expect(landHere).toHaveAttribute('aria-disabled', 'false');
  await page.keyboard.press('Escape');
  await choose(page);
  await expect(place(page)).toHaveText(NEXT, { timeout: 30_000 });
});

test('without the save before it, the departure needs a second word', async ({ context }) => {
  const quiet = await prepare(context, [record(ready())]);
  const page = await context.newPage();
  await page.addInitScript(() => {
    const store = IDBObjectStore.prototype;
    const put = store.put;
    store.put = function (value: { key: string }, key) {
      if (value.key === 'departure') throw new DOMException('Full', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  const problems = await openMenu(page);
  await continueGame(page);
  await selectEngine(page);
  await overload(page).click();
  await question(page).click();
  const warning = page.getByTestId('overload-unsaved');
  await expect(warning).toContainText('This departure cannot be undone.');
  await expect(countdown(page)).toHaveCount(0);
  // It belongs to the question, whatever becomes of the notice.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Overload the Engine all the same' }).click();
  await question(page).click();
  await expect(countdown(page)).toBeVisible();
  await expect(warning).toHaveCount(0);
  expect((await database(quiet)).some(({ key }) => key === 'departure')).toBe(false);
  expect(problems).toEqual([]);
});

test('a tab brought back with an old arrival does not open it over later progress', async ({
  context,
}) => {
  const quiet = await prepare(context, [record(ready())]);
  const arrival = editState(leaving(1), () => undefined);
  ticks(arrival, 1);
  leaveFor(arrival, 1);
  expect(arrival.state.journey?.place).toBe(1);

  const old = await context.newPage();
  await bring(old, arrival, 'the-one', 99);
  await openMenu(old);
  expect(await old.evaluate(() => history.state as unknown)).toBeNull();
  await continueGame(old);
  await expect(place(old)).toHaveText('Cinder');
  await old.close();
  await database(quiet, [record(ready())]);

  // The same saves, but from before the departure.
  const fresh = await context.newPage();
  await bring(fresh, arrival, 'the-one', 1000);
  await fresh.goto('/');
  await expect(place(fresh)).toHaveText(NEXT);
  await expect(report(fresh)).toBeVisible();
});

test('the question is over when the Core no longer holds the kit', async ({ context }) => {
  await prepare(context, [record(ready({ ...PLENTY, iron_plate: 500 }))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  await selectEngine(page);
  await page.keyboard.press('1');
  await overload(page).click();
  await expect(question(page)).toBeVisible();
  await page.waitForTimeout(700);
  await expect(question(page)).toBeVisible();
  // A lost focus and a pointer that leaves close it too, and Chromium reports both here. Without them
  // only the disabled button is left. The click builds a conveyor for one iron plate.
  await page.locator('#world canvas').evaluate((world) => {
    for (const type of ['focusout', 'pointerout'])
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), true);
    const at = { clientX: 640, clientY: 560, button: 0, bubbles: true };
    for (const type of ['mousemove', 'mousedown', 'mouseup'])
      world.dispatchEvent(new MouseEvent(type, at));
  });
  await expect(page.getByTestId('overload-problem')).toHaveText(
    '✕ The Core still lacks 1 Iron Plate.',
  );
  await expect(question(page)).toHaveCount(0);
  await expect(overload(page)).toBeDisabled();
  expect(problems).toEqual([]);
});

const nextMap = (page: Page) => page.getByRole('main', { name: 'Next planet' });
const landing = (page: Page) => page.getByRole('main', { name: 'Landing place' });
const stateOf = (save: SaveRecord | undefined) => parseSave(save?.text ?? '').state;

test('the landing screen can be left and the page started again, and the choice is still open', async ({
  context,
}) => {
  test.setTimeout(120_000);
  await calm(context);
  await countContexts(context);
  const before = leaving(20);
  const quiet = await prepare(context, [record(before)]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  const goOn = () => page.getByRole('button', { name: /^Continue/ }).click();
  await goOn();
  await expect(nextMap(page)).toBeVisible({ timeout: 40_000 });
  const waiting = await database(quiet);
  expect(stateOf(waiting[0]).journey).toMatchObject({ place: 0, countdown: 0 });

  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 4; j++) {
      await goNear(page, NEXT);
      if (j % 2) await page.keyboard.press('Escape');
      else await page.getByRole('button', { name: 'Back' }).click();
      await expect(nextMap(page)).toBeVisible();
      await expect(nextMap(page)).toContainText('340 Steel');
    }
    // The landing screen's own is given up, and only the one of the star map may be left.
    await expect.poll(() => contextsNow(page)).toBeLessThanOrEqual(1);
    await goNear(page, NEXT);
    await page.getByRole('button', { name: 'Choose for me' }).click();
    await expect(page.getByRole('button', { name: 'Land here' })).toBeEnabled();
    expect(await contextsNow(page)).toBeLessThanOrEqual(2);
    await expect(landing(page)).toBeVisible();
    // Time stands still, so there is nothing to save either.
    await hide(page, true);
    await hide(page, false);
    expect(await database(quiet)).toEqual(waiting);

    await page.reload();
    await goOn();
    await expect(nextMap(page)).toBeVisible({ timeout: 40_000 });
    expect(await database(quiet)).toEqual(waiting);
  }
  await choose(page);
  await expectNext(page);
  const [landed] = await database(quiet);
  const state = stateOf(landed);
  expect(state).toMatchObject({ map: 'belt', journey: { place: 1 } });
  expect(state.journey?.left?.cargo).toEqual(gateOf(before).cargo);
  expect(problems).toEqual([]);
});

test('once the next planet is to be chosen, no key reaches the old game', async ({ context }) => {
  await calm(context);
  const quiet = await prepare(context, [record(leaving(20))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(nextMap(page)).toBeVisible({ timeout: 40_000 });
  const waiting = await database(quiet);
  await page.evaluate(() => {
    const taken: string[] = [];
    Object.assign(window, { taken });
    window.addEventListener('keydown', (event) => {
      if (event.defaultPrevented) taken.push(event.code);
    });
  });
  // The old game would take these two for itself. Which building a number chooses cannot be seen here:
  // input.test.ts covers it.
  const press = async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    for (const key of ['Space', 'w', '1']) await page.keyboard.press(key);
    expect(await page.evaluate(() => (window as unknown as { taken: string[] }).taken)).toEqual([]);
  };
  await press();
  await goNear(page, NEXT);
  await press();
  await expect(landing(page)).toBeVisible();
  expect(await database(quiet)).toEqual(waiting);
  expect(problems).toEqual([]);
});

test('a landing that fails on a slow disk loses nothing, and the next one counts', async ({
  context,
}) => {
  test.setTimeout(90_000);
  await calm(context);
  const quiet = await prepare(context, [record(leaving(1))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(nextMap(page)).toBeVisible({ timeout: 40_000 });
  const waiting = await database(quiet);
  await goNear(page, NEXT);
  await page.getByRole('button', { name: 'Choose for me' }).click();
  await page.evaluate(() => {
    const broken = window as unknown as { heal: () => void };
    const { replaceState } = history;
    const { put } = IDBObjectStore.prototype;
    const refuse = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
    history.replaceState = refuse;
    IDBObjectStore.prototype.put = refuse;
    broken.heal = () => {
      history.replaceState = replaceState;
      IDBObjectStore.prototype.put = put;
    };
  });
  const landHere = page.getByRole('button', { name: 'Land here' });
  await landHere.click();
  await expect(page.getByTestId('landing')).toContainText('✕ The landing failed.');
  await expect(page.getByRole('alert')).toContainText('does not open the next planet');
  // Neither lies over the other, or over a button.
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('alert')).toBeHidden();
  expect(await database(quiet)).toEqual(waiting);

  await page.evaluate(() => (window as unknown as { heal: () => void }).heal());
  await landHere.click();
  await expectNext(page);
  expect(problems.filter((problem) => !problem.includes('Could not land.'))).toEqual([]);
});
