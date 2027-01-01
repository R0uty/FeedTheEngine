import { expect, test, type Page } from '@playwright/test';
import { BallCamera } from '../../src/game/ballCamera';
import { toScreen, type BallView } from '../../src/game/render/projection';
import { startView } from '../../src/game/startView';
import type { Tile } from '../../src/shared/building';
import { TILE_SIZE } from '../../src/shared/grid';
import type { Verdict } from '../../src/shared/planet';
import { placeLines, problemText } from '../../src/ui/planetText';
import { landOn, makePlanet } from '../../src/world/belt';
import { gridOf } from '../../src/world/grid';
import { choosePlace, judge } from '../../src/world/landing';
import { makeSystem } from '../../src/world/system';
import {
  CANVAS,
  DEVELOPMENT,
  firstView,
  openApproach,
  planet,
  pointed,
  pointedNow,
  screenOf,
  viewNow,
  type Shown,
} from './approach';
import { calmly, giveBack, holdTime, loseContexts, ownTime, passTime } from './graphics';
import { changedBox, nextFrames, openGame, photo, untilRunning, VIEW } from './helpers';
import { database } from './savedGame';

// The player chooses where to land. Only the address for development leads here.
test.use({ baseURL: DEVELOPMENT });

const GRID = gridOf('belt');
/** A planet of a system, counted as the address does. */
function planetOf(system: number, place: number) {
  const entry = makeSystem(system).planets[place - 1];
  if (!entry) throw new Error('No such planet');
  const map = makePlanet(entry.seed, entry.kind);
  return {
    entry,
    map,
    query: `?planet=${system}&place=${place}`,
    on: (at: Tile) => judge(map, at),
  };
}
type Judged = ReturnType<typeof planetOf>;
/** Of ash, with room and lava. */
const ORDINARY = planetOf(4, 4);

const NEAR_MIDDLE = 24;
/** The tile nearest to the middle of the first view with such a verdict. */
function find({ on }: Judged, isMeant: (verdict: Verdict) => boolean, within = 192): Tile {
  const all: Tile[] = [];
  for (let y = 0; y < GRID.height; y++)
    for (let dx = -within; dx < within; dx++) all.push({ x: GRID.column(dx), y });
  const far = ({ x, y }: Tile) => GRID.across(0, x) ** 2 + (y - 62) ** 2;
  const found = all.sort((a, b) => far(a) - far(b)).find((at) => isMeant(on(at)));
  if (!found) throw new Error('No such place');
  return found;
}
const isAllowed = ({ ok }: Verdict) => ok;
const isRefused = (verdict: Verdict) => !verdict.ok;

const place = (page: Page) => page.getByRole('region', { name: 'Marked place' });
const told = (page: Page) => page.getByTestId('pointed');
const landHere = (page: Page) => page.getByRole('button', { name: 'Land here' });
const said = (page: Page) => page.getByRole('status');

const moveTo = async (page: Page, { x, y }: Tile, view = firstView()) => {
  const at = screenOf(view, x, y);
  await page.mouse.move(at.x, at.y);
  expect(await pointed(page)).toEqual({ x, y });
};
const clickOn = async (page: Page, at: Tile, view = firstView()) => {
  await moveTo(page, at, view);
  await page.mouse.down();
  await page.mouse.up();
};

/** The words on the screen are those that the judge has for this place. */
async function expectMarked(page: Page, { on, entry }: Judged, at: Tile): Promise<void> {
  const verdict = on(at);
  if (!verdict.ok) throw new Error(`${at.x}, ${at.y} is refused`);
  const lines = placeLines(verdict, entry.look);
  await expect(place(page).locator('dt')).toHaveText(lines.map(([label]) => label));
  await expect(place(page).locator('dd')).toHaveText(lines.map(([, value]) => value));
  await expect(landHere(page)).toBeEnabled();
}

/** The game runs, and its Engine stands with its middle there. */
async function expectLanded(page: Page, { map, entry }: Judged, at: Tile): Promise<void> {
  await untilRunning(page);
  await expect(planet(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('This game is only to try out.');
  const camera = new BallCamera(startView(landOn(map, at), VIEW));
  camera.resize(VIEW.width, VIEW.height);
  const middle = toScreen(camera.view, at.x * TILE_SIZE, at.y * TILE_SIZE);
  if (!middle) throw new Error('The Engine is not in view');
  await expect(page.locator('header')).toContainText(entry.name);
  await page.mouse.click(middle.x, middle.y);
  await expect(page.getByLabel('Selected building')).toContainText('The Engine');
}

/** What somebody could learn who looks at the page itself, too. */
const SECRET = /crystal|grave|soul|corruption|iron|copper|coal|stone|\bore\b|in sight|\bnear\b/i;

test('the whole way with the mouse', async ({ context, page }) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  const allowed = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  await expect(landHere(page)).toBeDisabled();
  await moveTo(page, allowed);
  // Pointing tells only that the Engine can land there. The rest would give hidden fields away.
  await expect(told(page)).toHaveText('✓ The Engine can land here.');
  const written = await page.locator('main').evaluate((main) => main.outerHTML);
  // Names of colours, such as bg-iron, are no secret.
  expect(written.replaceAll(/ class="[^"]*"/g, '')).not.toMatch(SECRET);
  await expect(landHere(page)).toBeDisabled();
  await clickOn(page, allowed);
  await expectMarked(page, ORDINARY, allowed);
  await expect(said(page)).toContainText('Marked. Nearest crystal: ');
  await landHere(page).click();
  await expectLanded(page, ORDINARY, allowed);
  expect(problems).toEqual([]);
});

test('the whole way with the keys', async ({ context, page }) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  // From the middle of the view, over the line where the belt meets itself.
  await page.keyboard.press('ArrowLeft');
  expect(await pointed(page)).toEqual({ x: 383, y: 62 });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowDown');
  expect(await pointed(page)).toEqual({ x: 8, y: 63 });
  // The planet turns along.
  const { x, y } = await viewNow(page);
  expect({ x, y }).toEqual({ x: 8 * TILE_SIZE, y: 63 * TILE_SIZE });
  // Never off the belt.
  for (const [key, row] of [
    ['ArrowUp', 4],
    ['ArrowDown', 120],
  ] as const) {
    for (let i = 0; i < 17; i++) await page.keyboard.press(`Shift+${key}`);
    expect(await pointed(page)).toEqual({ x: 8, y: row });
    await expect(told(page)).toContainText('too near a pole');
  }
  const goal = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  for (let i = 0; i < 120 - goal.y; i++) await page.keyboard.press('ArrowUp');
  const east = GRID.across(8, goal.x);
  for (let i = 0; i < Math.abs(east); i++)
    await page.keyboard.press(east > 0 ? 'ArrowRight' : 'ArrowLeft');
  expect(await pointed(page)).toEqual(goal);

  await page.keyboard.down('Enter');
  await expectMarked(page, ORDINARY, goal);
  // Held, it only repeats itself.
  await page.keyboard.down('Enter');
  await nextFrames(page);
  await expect(planet(page)).toBeVisible();
  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await expectLanded(page, ORDINARY, goal);
  // The keys of the landing screen are gone with it.
  await page.keyboard.press('Escape');
  await nextFrames(page);
  await expect(page.locator('header')).toContainText('Feed The Engine');
  expect(problems).toEqual([]);
});

test('buttons keep their own Enter, and arrows lead back to the planet', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  await page.keyboard.press('Tab');
  await expect(planet(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  await page.keyboard.press('Tab');
  const choose = page.getByRole('button', { name: 'Choose for me' });
  await expect(choose).toBeFocused();
  // What cannot be used yet is left out.
  await expect(landHere(page)).toBeDisabled();
  await page.keyboard.press('Enter');
  const chosen = choosePlace(ORDINARY.map);
  await expectMarked(page, ORDINARY, chosen);
  await page.keyboard.press('Enter');
  await nextFrames(page);
  // It chose once more, and did not land.
  await expect(choose).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(planet(page)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  expect(await pointed(page)).toEqual(chosen);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(landHere(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await untilRunning(page);
  expect(problems).toEqual([]);
});

for (const [name, judged] of [
  ['water', planetOf(7, 2)],
  ['lava', planetOf(6, 3)],
  ['lava', planetOf(9, 5)],
] as const)
  test(`says why the Engine cannot land, on ${judged.entry.name} (${name})`, async ({
    context,
    page,
  }) => {
    await calmly(context);
    const problems = await openApproach(page, judged.query);
    const { look, kind } = judged.entry;
    const reasons = ['lava', 'near_pole', 'cut_off', 'no_room'] as const;
    const seen: string[] = [];
    for (const reason of [...reasons, ...(kind === 'rich' ? (['old_corruption'] as const) : [])]) {
      const at = find(judged, (verdict) => !verdict.ok && verdict.reason === reason);
      await page.evaluate((at) => (window as unknown as Shown).orbitView.show(at), at);
      expect(await pointed(page)).toEqual(at);
      const words = problemText(reason, look);
      await expect(told(page)).toHaveText(`✕ The Engine cannot land here. ${words}`);
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('refused')).toHaveText(
        `✕ The Engine cannot land there. ${words}`,
      );
      await expect(said(page)).toContainText(words);
      await expect(place(page)).toContainText('None yet.');
      await expect(landHere(page)).toBeDisabled();
      seen.push(words);
    }
    expect(seen[0]).toContain(look === 'green' ? 'water' : 'lava');
    expect(new Set(seen).size).toBe(seen.length);
    expect(problems).toEqual([]);
  });

test('a click on a refused place says why and keeps the mark, another moves it', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  const first = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  const refused = find(ORDINARY, isRefused, NEAR_MIDDLE);
  const next = find(
    ORDINARY,
    (verdict) => verdict.ok && JSON.stringify(verdict) !== JSON.stringify(ORDINARY.on(first)),
    50,
  );
  await clickOn(page, first);
  await expectMarked(page, ORDINARY, first);
  await clickOn(page, refused);
  await expect(page.getByTestId('refused')).toContainText('The marked place stays.');
  await expectMarked(page, ORDINARY, first);
  await moveTo(page, next);
  await expect(page.getByTestId('refused')).toHaveCount(0);
  await expectMarked(page, ORDINARY, first);
  await clickOn(page, next);
  await expectMarked(page, ORDINARY, next);
  // Beside the belt there is nothing to say.
  await page.mouse.click(640, 5);
  await expect(told(page)).toContainText('Point at the planet');
  await expectMarked(page, ORDINARY, next);
  expect(problems).toEqual([]);
});

test('a drag, the sky, and a press that catches the planet mark nothing', async ({ page }) => {
  await ownTime(page);
  const problems = await openApproach(page, ORDINARY.query);
  await holdTime(page);
  const none = () => expect(place(page)).toContainText('None yet.');
  await page.mouse.click(250, 360);
  await none();
  const at = screenOf(firstView(), 0, 62);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 60, at.y, { steps: 3 });
  await nextFrames(page);
  await page.mouse.up();
  await none();
  // On its way to the place that was chosen, it can be caught like one that spins.
  await page.getByRole('button', { name: 'Choose for me' }).click();
  const chosen = choosePlace(ORDINARY.map);
  await expectMarked(page, ORDINARY, chosen);
  const goal = chosen.x * TILE_SIZE;
  const left = async () => Math.abs(GRID.across((await viewNow(page)).x, goal, TILE_SIZE));
  const far = await left();
  await passTime(page, 100);
  expect(await left()).toBeLessThan(far);
  expect(await left()).toBeGreaterThan(far / 4);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.up();
  const caught = await viewNow(page);
  await passTime(page, 500);
  expect(await viewNow(page)).toEqual(caught);
  await expect(page.getByTestId('refused')).toHaveCount(0);
  await expectMarked(page, ORDINARY, chosen);
  // Undisturbed, it arrives.
  await page.getByRole('button', { name: 'Choose for me' }).click();
  await passTime(page, 4000);
  const { x, y } = await viewNow(page);
  expect({ x, y }).toEqual({ x: goal, y: chosen.y * TILE_SIZE });
  await expect(planet(page)).toBeVisible();
  expect(problems).toEqual([]);
});

/** Around these tiles on the screen. */
function boxAround(view: BallView, { x, y }: Tile, half: number) {
  const corners = [-half, half].flatMap((dx) =>
    [-half, half].map((dy) => toScreen(view, (x + dx) * TILE_SIZE, (y + dy) * TILE_SIZE)),
  );
  const [xs, ys] = [corners.map((at) => at?.x ?? NaN), corners.map((at) => at?.y ?? NaN)];
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

test('the outline is as large as the Engine, and lies where that would stand', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  for (const isMeant of [isAllowed, isRefused]) {
    const at = find(ORDINARY, isMeant, NEAR_MIDDLE);
    await page.mouse.move(400, 5);
    expect(await pointedNow(page)).toBeNull();
    const before = await photo(page);
    await moveTo(page, at);
    const box = await changedBox(page, before, await photo(page));
    const expected = boxAround(firstView(), at, 4);
    for (const side of ['left', 'top', 'right', 'bottom'] as const)
      expect(Math.abs((box?.[side] ?? NaN) - expected[side])).toBeLessThanOrEqual(4);
  }
  expect(problems).toEqual([]);
});

test('the picture and the mark come back after a lost graphics context', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  const empty = await photo(page);
  const at = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  await clickOn(page, at);
  await page.mouse.move(400, 5);
  const before = await photo(page);
  // The mark is in it.
  expect(await changedBox(page, empty, before)).not.toBeNull();
  expect(await loseContexts(page, CANVAS)).toBe(1);
  await nextFrames(page);
  expect(await photo(page)).not.toBe(before);
  await expectMarked(page, ORDINARY, at);
  await giveBack(page);
  await nextFrames(page);
  expect(await photo(page)).toBe(before);
  await landHere(page).click();
  await expectLanded(page, ORDINARY, at);
  expect(problems).toEqual([]);
});

test('asks the judge once more before the landing, and says no in words', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  const verdict = ORDINARY.on(find(ORDINARY, isAllowed));
  // As if the place had been allowed when it was marked.
  await page.evaluate((verdict) => {
    (window as unknown as Shown).approaching.judge = () => verdict;
  }, verdict);
  await clickOn(page, find(ORDINARY, isRefused, NEAR_MIDDLE));
  await landHere(page).click();
  await expect(page.getByTestId('refused')).toContainText('✕ The Engine cannot land there.');
  await expect(place(page)).toContainText('None yet.');
  await expect(landHere(page)).toBeDisabled();
  await expect(planet(page)).toBeVisible();
  expect(problems).toEqual([]);
});

test('can be opened again and again, and Escape leads back', async ({ context, page }) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  await page.mouse.move(400, 5);
  const before = await photo(page);
  for (let i = 0; i < 10; i++) {
    if (i % 2) await page.keyboard.press('Escape');
    else await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('canvas')).toHaveCount(0);
    await page.getByRole('button', { name: `Approach ${ORDINARY.entry.name}` }).click();
    await expect(planet(page)).toHaveAttribute('aria-busy', 'false');
  }
  await page.mouse.move(400, 5);
  await expect(page.locator('canvas')).toHaveCount(1);
  expect(await photo(page)).toBe(before);
  expect(problems).toEqual([]);
});

test('a view that is stopped before its first picture does not say that the next one is ready', async ({
  page,
}) => {
  // Frames wait until the test lets them come.
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    const waiting: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (draw) => waiting.push(draw);
    Object.assign(window, {
      waiting,
      go: () => {
        window.requestAnimationFrame = real;
        waiting.forEach((draw) => real(draw));
      },
    });
  });
  await page.goto(`/${ORDINARY.query}`);
  type Held = Shown & { waiting: FrameRequestCallback[]; go: () => void };
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Held).waiting.length))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(async () => {
      const held = window as unknown as Held;
      held.orbitView.stop();
      held.go();
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return document.querySelector('[role=application]')?.ariaBusy;
    }),
  ).toBe('true');
});

/** Collects what a screen reader is told from now on. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const heard: string[] = [];
    const status = document.querySelector('[role=status]');
    if (!status) throw new Error('Nothing to hear');
    new MutationObserver(() => heard.push(status.textContent)).observe(status, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    Object.assign(window, { heard });
  });
const heardOn = (page: Page) =>
  page.evaluate(() => (window as unknown as { heard: string[] }).heard);
/** From now on, time passes only when the test says so. */
const holdClock = async (page: Page) => {
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
};

test('a screen reader hears where the marker rests, not every tile', async ({ context, page }) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  await listen(page);
  const heard = () => heardOn(page);
  const show = (at: Tile) =>
    page.evaluate((at) => (window as unknown as Shown).orbitView.show(at), at);
  await holdClock(page);
  const allowed = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  const lava = find(ORDINARY, isRefused, NEAR_MIDDLE);
  for (const at of [allowed, lava, allowed]) {
    await show(at);
    await page.clock.runFor(400);
  }
  expect(await heard()).toEqual([]);
  await page.clock.runFor(400);
  await expect.poll(heard).toEqual(['✓ The Engine can land here.']);
  // The words of a mark come at once, and those for pointing do not follow them.
  await show(lava);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await heard()).length).toBe(2);
  await page.clock.runFor(2000);
  // Heard again, though the words are the same.
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await heard()).length).toBe(3);
  const [, first, second] = await heard();
  expect(first).toContain('✕ The Engine cannot land there.');
  expect(second).toBe(first);
  expect(problems).toEqual([]);
});

test('a move and a click before the next frame are told once', async ({ context, page }) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  await listen(page);
  await holdClock(page);
  const tile = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  await page.evaluate(
    ({ x, y }) => {
      const at = { clientX: x, clientY: y, button: 0, bubbles: true };
      const place = document.elementFromPoint(x, y);
      for (const type of ['mousemove', 'mousedown', 'mouseup'])
        place?.dispatchEvent(new MouseEvent(type, at));
    },
    screenOf(firstView(), tile.x, tile.y),
  );
  await page.clock.runFor(2000);
  await expect(told(page)).toHaveText('✓ The Engine can land here.');
  await expectMarked(page, ORDINARY, tile);
  expect(await heardOn(page)).toEqual([expect.stringContaining('Marked.')]);
  expect(problems).toEqual([]);
});

test('a marker of the keys never gets out of sight', async ({ page }) => {
  await ownTime(page);
  const problems = await openApproach(page, ORDINARY.query);
  await holdTime(page);
  const elsewhere = { x: 850, y: 300 };
  const inMiddle = async (size = VIEW) => {
    const [at, view] = [await pointed(page), await viewNow(page)];
    const seen = toScreen(view, at.x * TILE_SIZE, at.y * TILE_SIZE);
    expect(Math.abs((seen?.x ?? NaN) - size.width / 2)).toBeLessThan(1);
    expect(Math.abs((seen?.y ?? NaN) - size.height / 2)).toBeLessThan(1);
    return at;
  };
  await page.mouse.move(elsewhere.x, elsewhere.y);
  await nextFrames(page);
  await page.keyboard.press('ArrowUp');
  const placed = await pointed(page);
  // Before the planet has turned there, and after.
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
  await passTime(page, 4000);
  expect(await inMiddle()).toEqual(placed);
  const { altitude } = await viewNow(page);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -100);
  await nextFrames(page);
  expect(await inMiddle()).toEqual(placed);
  expect((await viewNow(page)).altitude).toBeLessThan(altitude);
  // Tilted as far as it goes, and the way out again.
  await page.keyboard.down('PageUp');
  await passTime(page, 1000);
  await page.keyboard.up('PageUp');
  expect((await viewNow(page)).tilt).toBeGreaterThan(0.5);
  expect(await inMiddle()).toEqual(placed);
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 100);
  await nextFrames(page);
  expect(await inMiddle()).toEqual(placed);
  const small = { width: 700, height: 500 };
  await page.setViewportSize(small);
  await expect.poll(async () => (await viewNow(page)).width).toBe(small.width);
  expect(await inMiddle(small)).toEqual(placed);
  await page.setViewportSize(VIEW);
  await expect.poll(async () => (await viewNow(page)).width).toBe(VIEW.width);

  // A press takes the marker back to the pointer, and it is there again after the drag.
  await page.mouse.down();
  expect(await pointed(page)).not.toEqual(placed);
  await page.mouse.move(elsewhere.x - 300, elsewhere.y + 100, { steps: 3 });
  expect(await pointedNow(page)).toBeNull();
  await page.mouse.up();
  const after = await pointed(page);
  const seen = screenOf(await viewNow(page), after.x, after.y);
  expect(Math.hypot(seen.x - elsewhere.x + 300, seen.y - elsewhere.y - 100)).toBeLessThan(64);
  expect(problems).toEqual([]);
});

type Slow = Shown & { starts: number; finish: () => void; fail: () => void };
/** The landing waits until the test ends it. */
const landSlowly = (page: Page) =>
  page.evaluate(() => {
    const slow = window as unknown as Slow;
    slow.starts = 0;
    slow.landing.start = () => {
      slow.starts += 1;
      return new Promise((resolve, reject) => {
        slow.finish = resolve;
        slow.fail = () => reject(new Error('No room on the disk'));
      });
    };
  });

test('while the Engine lands, nothing else counts, and a failure can be tried again', async ({
  context,
  page,
}) => {
  await calmly(context);
  const problems = await openApproach(page, ORDINARY.query);
  await landSlowly(page);
  const tile = find(ORDINARY, isAllowed, NEAR_MIDDLE);
  const other = find(ORDINARY, ({ ok }) => !ok, NEAR_MIDDLE);
  const starts = () => page.evaluate(() => (window as unknown as Slow).starts);
  const back = page.getByRole('button', { name: 'Back' });
  const landing = page.getByTestId('landing');
  await clickOn(page, tile);
  await expectMarked(page, ORDINARY, tile);
  const marked = await place(page).locator('dd').allTextContents();
  // Frames come only with the time, too.
  await holdClock(page);
  await landHere(page).focus();
  await page.keyboard.press('Enter');
  await page.clock.runFor(200);
  await expect(landing).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(landing).toHaveText('The Engine is landing.');
  await expect(said(page)).toHaveText('The Engine is landing.');

  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  for (const button of [
    landHere(page),
    back,
    page.getByRole('button', { name: 'Choose for me' }),
  ]) {
    await expect(button).toHaveAttribute('aria-disabled', 'true');
    // Playwright would wait until it is enabled.
    await button.click({ force: true });
  }
  const at = screenOf(firstView(), other.x, other.y);
  await page.mouse.move(at.x, at.y);
  await page.clock.runFor(100);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.clock.runFor(2000);
  expect(await page.evaluate(() => (window as unknown as Shown).orbitView.pointed)).toEqual(other);
  await expect(planet(page)).toBeVisible();
  await expect(page.getByTestId('refused')).toHaveCount(0);
  await expect(place(page).locator('dd')).toHaveText(marked);
  await expect(said(page)).toHaveText('The Engine is landing.');
  expect(await starts()).toBe(1);

  await page.evaluate(() => (window as unknown as Slow).fail());
  await expect(landing).toContainText('✕ The landing failed.');
  await expect(said(page)).toContainText('✕ The landing failed.');
  await expect(back).toHaveAttribute('aria-disabled', 'false');
  // It can be used again.
  await page.clock.resume();
  await clickOn(page, other);
  await expect(page.getByTestId('refused')).toBeVisible();
  await expect(landing).toHaveCount(0);
  await expectMarked(page, ORDINARY, tile);
  await landHere(page).click();
  await expect.poll(starts).toBe(2);
  await page.evaluate(() => (window as unknown as Slow).finish());
  await expectLanded(page, ORDINARY, tile);
  // Only what the failure itself has written.
  expect(problems).toEqual([expect.stringContaining('Could not land.')]);
});

test('has room for everything in a small window with the largest interface', async ({
  context,
  page,
}) => {
  await context.addInitScript(() => {
    if (location.protocol.startsWith('http'))
      localStorage.setItem('settings', JSON.stringify({ calmEffects: true, interfaceSize: 130 }));
  });
  const size = { width: 1024, height: 640 };
  const judged = planetOf(9, 5);
  const problems = await openApproach(page, judged.query, size);
  const show = (at: Tile) =>
    page.evaluate((at) => (window as unknown as Shown).orbitView.show(at), at);
  await show(find(judged, isAllowed));
  await page.keyboard.press('Enter');
  // The longest reason, in both of its places.
  await show(find(judged, (verdict) => !verdict.ok && verdict.reason === 'cut_off'));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('refused')).toContainText('The marked place stays.');
  const boxes = await Promise.all(
    [
      page.getByRole('heading', { name: 'Where to land' }),
      page.getByText(`${judged.entry.name}, quiet planet`),
      page.getByRole('button', { name: 'Back' }),
      page.locator('footer'),
      page.locator('aside'),
    ].map((part) => part.boundingBox()),
  );
  boxes.forEach((a, i) => {
    if (!a) throw new Error('Cannot be seen');
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.y).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(size.width);
    expect(a.y + a.height).toBeLessThanOrEqual(size.height);
    for (const b of boxes.slice(i + 1)) {
      if (!b) throw new Error('Cannot be seen');
      const isApart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      expect(isApart).toBe(true);
    }
  });
  // Nothing is cut off inside, and the marker in the middle is free.
  for (const part of await page.locator('aside, aside *').all())
    expect(
      await part.evaluate((it) => it.clientWidth === 0 || it.scrollWidth <= it.clientWidth),
    ).toBe(true);
  expect(
    await page.evaluate(
      ({ width, height }) =>
        !!document.elementFromPoint(width / 2, height / 2)?.closest('[role=application]'),
      size,
    ),
  ).toBe(true);
  expect(problems).toEqual([]);
});

test('a game that begins here leaves the saves of the player alone', async ({ context, page }) => {
  await context.route('**/quiet', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>Quiet</p>' }),
  );
  await openGame(page);
  await page.goto('/quiet');
  const stored = async () => ({
    saves: await database(page),
    local: await page.evaluate(() => ({ ...localStorage })),
    session: await page.evaluate(() => ({ ...sessionStorage })),
  });
  const before = await stored();
  expect(before.saves.length).toBeGreaterThan(0);

  await openApproach(page, ORDINARY.query);
  await page.getByRole('button', { name: 'Choose for me' }).click();
  await landHere(page).click();
  await untilRunning(page);
  // Any other game is saved now.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await nextFrames(page);
  // There is no way to do it by hand either, and the menu of the game leads back to the planet.
  await page.getByRole('button', { name: 'Saves' }).click();
  await expect(
    page.getByRole('region', { name: 'Saves' }).getByRole('button', { name: 'Save' }).first(),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Lose this game?' }).click();
  await expect(planet(page)).toBeVisible();
  await page.goto('/quiet');
  expect(await stored()).toEqual(before);
});
