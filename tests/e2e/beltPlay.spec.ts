import { expect, test, type Page } from '@playwright/test';
import type { BallCamera } from '../../src/game/ballCamera';
import { nearnessOf } from '../../src/game/relief';
import { altitudeAt, toScreen, underPoint } from '../../src/game/render/projection';
import { parseSave } from '../../src/saves/saveGame';
import { holdTime, ownTime, passTime, pretendCard } from './graphics';
import { leaveWorld, nextFrames, photo } from './helpers';
import { BELT, boxOf, firstCamera, openBelt } from './savedBelt';
import { database } from './savedGame';
import { RELIEF } from '../unit/relief';
import { TILE_SIZE } from '../../src/shared/grid';

// A game on a ball, played with the mouse and the keys of a player. The game stands still, unless said
// otherwise, but what is built is built.

/** From here to the edge, the planet fills the screen but for its corners, and tools still work. */
const NOT_YET_AFAR = 0.14;
const FROM_AFAR = 'From afar, tools rest';

const hint = (page: Page) => page.getByRole('status').filter({ hasText: /./ }).first();
const inspector = (page: Page) => page.getByLabel('Selected building');
const world = (page: Page) => page.locator('#world');

/** Where the middle of a tile is on the screen. */
function middleOf(camera: BallCamera, x: number, y: number) {
  const { left, top, right, bottom } = boxOf(camera.view, x, y);
  const at = { x: (left + right) / 2, y: (top + bottom) / 2 };
  if (!Number.isFinite(at.x)) throw new Error(`${x}, ${y} is not in view`);
  return at;
}
const pointAt = async (page: Page, camera: BallCamera, x: number, y: number, steps = 1) => {
  const at = middleOf(camera, x, y);
  await page.mouse.move(at.x, at.y, { steps });
};
const clickOn = async (page: Page, camera: BallCamera, x: number, y: number) => {
  const at = middleOf(camera, x, y);
  await page.mouse.click(at.x, at.y);
};
/** Turns the wheel over the middle of the screen, in the game and in the camera of the test. */
async function scroll(page: Page, camera: BallCamera, pixels: number, at = { x: 640, y: 360 }) {
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, pixels);
  camera.scroll(pixels, at.x, at.y);
  await nextFrames(page);
}
/** To where tiles have this zoom. */
const scrollTo = async (page: Page, camera: BallCamera, zoom: number) => {
  while (camera.view.altitude < altitudeAt(zoom, 720) * 0.999) {
    const left = Math.log(altitudeAt(zoom, 720) / camera.view.altitude) / 0.0017;
    await scroll(page, camera, Math.min(left, 100));
  }
};

type Buildings = ReturnType<typeof parseSave>['state']['planets']['home']['buildings'];

/** Holds a key for so long in the time of the game. */
async function hold(page: Page, key: string, ms: number) {
  await page.keyboard.down(key);
  await passTime(page, ms);
  await page.keyboard.up(key);
}

/** What the game saves now, in a free slot. */
async function buildingsOf(page: Page): Promise<Buildings> {
  await page.getByRole('button', { name: 'Saves' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  const slot = async () => (await database(page)).find(({ key }) => key === 'slot-1')?.text;
  await expect.poll(slot).toBeTruthy();
  await page.getByRole('button', { name: 'Saves' }).click();
  return parseSave((await slot()) ?? '').state.planets.home.buildings;
}
const before = parseSave(BELT).state.planets.home.buildings;
const at = (buildings: Buildings, x: number, y: number) =>
  buildings.find((building) => building.x === x && building.y === y);

/** Which buildings stand where. Their items moved on until the game was stopped. */
const placesOf = (buildings: Buildings) =>
  buildings.map(({ id, type, x, y, rotation }) => `${id} ${type} ${x},${y} ${rotation}`);

test('a conveyor drawn over the line where the belt meets itself carries items across', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const camera = firstCamera();
  await page.keyboard.press('1');
  await pointAt(page, camera, 380, 31);
  await page.mouse.down();
  await pointAt(page, camera, 4, 31, 6);
  // Eight tiles, and not 377 the other way around.
  await expect(hint(page)).toContainText('Costs 8 Iron Plate');
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await clickOn(page, camera, 4, 31);
  await expect(inspector(page)).toContainText('Empty');
  // Copper ore and coal came from the south to 380, 31.
  await page.getByRole('button', { name: '4x' }).click();
  await expect(inspector(page)).toContainText(/Copper Ore|Coal/, { timeout: 30_000 });

  const after = await buildingsOf(page);
  for (const x of [380, 381, 382, 383, 0, 1, 2, 3, 4])
    expect(at(after, x, 31)).toMatchObject({ type: 'conveyor', rotation: 0 });
  // One was there before.
  expect(after).toHaveLength(before.length + 8);
  const last = at(after, 4, 31);
  expect(last?.type === 'conveyor' && last.items.map(({ item }) => item)).toEqual(
    expect.arrayContaining([expect.stringMatching(/copper_ore|coal/)]),
  );
  expect(problems).toEqual([]);
});

test('demolishing by a drag over the line takes all that lies under it, and nothing else', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const camera = firstCamera();
  await page.keyboard.press('x');
  await pointAt(page, camera, 382, 26);
  await page.mouse.down();
  await pointAt(page, camera, 3, 26);
  await page.mouse.up();
  const after = await buildingsOf(page);
  const gone = before.filter(({ id }) => !after.some((building) => building.id === id));
  expect(gone.map(({ x, y }) => `${x},${y}`).sort()).toEqual(
    ['0,26', '1,26', '2,26', '3,26', '382,26', '383,26'].sort(),
  );
  expect(problems).toEqual([]);
});

test('Page Up tilts the view, and an Extractor stands where the pointer is', async ({
  context,
}) => {
  await ownTime(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  const camera = firstCamera();
  // The ore lies too far north to be in view at first.
  for (let i = 0; i < 4; i++) await scroll(page, camera, 100);
  const flat = await photo(page);
  await hold(page, 'PageUp', 1500);
  // As far as it goes, which is told by the camera itself.
  camera.tiltBy(10);
  expect(await photo(page)).not.toBe(flat);
  // In the manual, the same keys scroll.
  await page.keyboard.press('F1');
  await expect(page.getByLabel('Page', { exact: true })).toBeFocused();
  const scrolled = () => page.getByLabel('Page', { exact: true }).evaluate((e) => e.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(scrolled).toBeGreaterThan(0);
  await page.keyboard.press('Escape');

  await page.keyboard.press('2');
  await clickOn(page, camera, 9, 18);
  await page.keyboard.press('Escape');
  await clickOn(page, camera, 10, 19);
  await expect(inspector(page).getByTestId('position')).toHaveText('9, 18');
  await inspector(page).getByTestId('position').hover();
  await page.keyboard.press('Escape');

  await hold(page, 'PageDown', 1500);
  camera.tiltBy(-10);
  await clickOn(page, camera, 9, 18);
  await expect(inspector(page).getByTestId('position')).toHaveText('9, 18');
  expect(at(await buildingsOf(page), 9, 18)).toMatchObject({ type: 'extractor' });
  expect(problems).toEqual([]);
});

test('from afar tools rest, a drag spins, and only a click on the planet leads there', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const camera = firstCamera();
  await expect(hint(page)).toContainText('Page Up or Page Down to tilt');
  // A tool in hand, and one that would do harm.
  await page.keyboard.press('x');
  for (let i = 0; i < 20; i++) await scroll(page, camera, 100);
  expect(camera.isAfar).toBe(true);
  await expect(hint(page)).toContainText(FROM_AFAR);
  await expect(hint(page)).toContainText('Drag to spin the planet');
  await expect(hint(page)).toContainText('Click a place to go there');
  const afar = await photo(page);

  // Beside the ball, and on the cap in the north.
  const cap = { x: 640, y: 80 };
  expect(camera.toWorld(cap.x, cap.y)?.y).toBeLessThan(0);
  for (const { x, y } of [{ x: 60, y: 360 }, cap]) {
    await page.mouse.click(x, y);
    expect(await photo(page)).toBe(afar);
  }

  const [from, to] = [
    { x: 640, y: 360 },
    { x: 500, y: 390 },
  ];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  camera.spin(from, to);
  camera.update(16);
  const spun = await photo(page);
  expect(spun).not.toBe(afar);
  // With calmer effects it stays there.
  expect(await photo(page)).toBe(spun);
  await expect(hint(page)).toContainText(FROM_AFAR);

  // On the Core, which nothing selects from here. The other clicks would build where the first one led.
  await page.keyboard.press('1');
  const core = middleOf(camera, 379, 28);
  const place = camera.toWorld(core.x, core.y);
  if (!place) throw new Error('The Core is not in view');
  await page.mouse.click(core.x, core.y, { clickCount: 3 });
  camera.goTo(place.x, place.y, altitudeAt(1, 720));
  await expect(hint(page)).toContainText('Drag to draw');
  await page.keyboard.press('Escape');
  await expect(inspector(page)).toBeHidden();
  // A conveyor that has to be where a zoom of 1 shows it.
  await clickOn(page, camera, 380, 30);
  await expect(inspector(page).getByTestId('position')).toHaveText('380, 30');
  expect(placesOf(await buildingsOf(page))).toEqual(placesOf(before));
  expect(problems).toEqual([]);
});

test('a drag ends as what it began as, whatever the zoom does meanwhile', async ({ context }) => {
  const { page, problems } = await openBelt(context);
  const camera = firstCamera();
  await page.keyboard.press('1');
  await scrollTo(page, camera, NOT_YET_AFAR);
  expect(camera.isAfar).toBe(false);
  await pointAt(page, camera, 4, 20);
  await page.mouse.down();
  const pointer = middleOf(camera, 4, 20);
  await scroll(page, camera, 200, pointer);
  expect(camera.isAfar).toBe(true);
  await pointAt(page, camera, 381, 20);
  await expect(hint(page)).toContainText('Costs 8 Iron Plate');
  await page.mouse.up();
  await expect(hint(page)).toContainText(FROM_AFAR);

  // The other way around.
  await pointAt(page, camera, 4, 23);
  await page.mouse.down();
  const next = middleOf(camera, 4, 23);
  await scroll(page, camera, -900, next);
  expect(camera.isAfar).toBe(false);
  await page.mouse.move(next.x + 100, next.y, { steps: 3 });
  await nextFrames(page);
  await expect(hint(page)).not.toContainText('Costs');
  await page.mouse.up();

  const after = await buildingsOf(page);
  const added = after.filter(({ id }) => !before.some((building) => building.id === id));
  expect(added.map(({ x, y, rotation }) => `${x},${y},${rotation}`).sort()).toEqual(
    [381, 382, 383, 0, 1, 2, 3, 4].map((x) => `${x},20,2`).sort(),
  );
  expect(problems).toEqual([]);
});

test('a conveyor that ends in the sky, or whose drag breaks off, is not built', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const camera = firstCamera();
  await page.keyboard.press('1');
  await scrollTo(page, camera, NOT_YET_AFAR);
  const begin = async () => {
    await pointAt(page, camera, 4, 20);
    await page.mouse.down();
    await pointAt(page, camera, 381, 20);
    await expect(hint(page)).toContainText('Costs 8 Iron Plate');
  };

  await begin();
  await page.mouse.move(3, 200, { steps: 4 });
  await expect(hint(page)).not.toContainText('Costs');
  await page.mouse.up();

  await begin();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();

  // The button was let go where the page could not hear it.
  await begin();
  await world(page).evaluate((element) =>
    element.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, clientX: 640, clientY: 300, buttons: 0 }),
    ),
  );
  await page.mouse.up();
  expect(placesOf(await buildingsOf(page))).toEqual(placesOf(before));
  expect(problems).toEqual([]);
});

test('the middle button and the keys turn the planet, and it stops when the window is left', async ({
  context,
}) => {
  await ownTime(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  const camera = firstCamera();
  const [from, to] = [
    { x: 300, y: 300 },
    { x: 900, y: 340 },
  ];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  camera.spin(from, to);
  // Ground that was beyond the left edge of the screen, in the west of the line.
  await clickOn(page, camera, 365, 33);
  await expect(inspector(page).getByTestId('position')).toHaveText('364, 32');
  await page.keyboard.press('Escape');

  await leaveWorld(page);
  const middle = await photo(page);
  await page.keyboard.down('d');
  await passTime(page, 300);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const still = await photo(page);
  expect(still).not.toBe(middle);
  await passTime(page, 300);
  expect(await photo(page)).toBe(still);
  await page.keyboard.up('d');
  expect(problems).toEqual([]);
});

test('the guide counts the shorter way, over the line', async ({ context }) => {
  // Nothing brings stone, and there is hardly any left.
  const save = JSON.parse(BELT) as {
    state: {
      planets: {
        home: { buildings: { type: string; x: number; stock?: Record<string, number> }[] };
      };
    };
  };
  const { home } = save.state.planets;
  home.buildings = home.buildings.filter(({ type, x }) => type !== 'extractor' || x !== 364);
  for (const { stock } of home.buildings) if (stock) stock.stone = 5;
  const { page, problems } = await openBelt(context, JSON.stringify(save));
  await expect(page.getByRole('note', { name: 'Next step' })).toContainText(
    'Place an Extractor on Stone, about 23 tiles west of the Engine.',
  );
  expect(problems).toEqual([]);
});

test('a planet that spins on is stopped by a press', async ({ context }) => {
  await ownTime(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel(/calm/i).uncheck();
  await page.getByRole('button', { name: 'Settings' }).click();
  const camera = firstCamera();
  for (let i = 0; i < 20; i++) await scroll(page, camera, 100);
  await page.mouse.move(400, 360);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(400 + 40 * i, 360);
    await passTime(page, 16);
  }
  await page.mouse.up();
  const isMoving = async () => {
    const first = await photo(page);
    await passTime(page, 200);
    return first !== (await photo(page));
  };
  // By itself it would go on for seconds.
  expect(await isMoving()).toBe(true);
  await page.mouse.down();
  expect(await isMoving()).toBe(false);
  const caught = await photo(page);
  await page.mouse.up();
  // It was no click, so it leads nowhere.
  expect(await photo(page)).toBe(caught);
  await expect(hint(page)).toContainText(FROM_AFAR);
  await page.mouse.click(640, 360);
  await expect(hint(page)).not.toContainText(FROM_AFAR);
  expect(problems).toEqual([]);
});

test('Page Up and Page Down belong to a panel with the focus that scrolls', async ({ context }) => {
  await ownTime(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  // Low, so that the panel has to scroll.
  await page.setViewportSize({ width: 1280, height: 300 });
  const before = await photo(page);
  const press = (key: string) => hold(page, key, 500);
  // Research covers the planet, so nobody would see it tilt.
  await page.getByRole('button', { name: /^Research/ }).click();
  await press('PageUp');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Research' })).toBeHidden();
  expect(await photo(page)).toBe(before);

  const saves = page.getByRole('button', { name: 'Saves' });
  const panel = page.getByRole('region', { name: 'Saves' });
  await saves.click();
  await panel.getByRole('button').first().focus();
  const scrolled = () => panel.evaluate((element) => element.scrollTop);
  await panel.evaluate((element) => element.scrollTo(0, 0));
  expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
  await press('PageDown');
  await expect.poll(scrolled).toBeGreaterThan(0);
  await press('PageUp');
  await expect.poll(scrolled).toBe(0);
  await saves.click();
  await expect(panel).toBeHidden();
  expect(await photo(page)).toBe(before);
  // A button of the bar does not scroll, so with the focus on it the view tilts.
  await saves.focus();
  await press('PageUp');
  expect(await photo(page)).not.toBe(before);
  expect(problems).toEqual([]);
});

test('lost over ground that nobody has seen, a hint names the key that leads back to the Engine', async ({
  context,
}) => {
  const { page, problems } = await openBelt(context);
  const LOST = 'Nothing is uncovered here · Home leads back to the Engine';
  const camera = firstCamera();
  await expect(hint(page)).not.toContainText('Home');
  for (let i = 0; i < 20; i++) await scroll(page, camera, 100);
  // From afar a click leads there, and the key does too.
  await expect(hint(page)).toContainText('Home for the Engine');
  await page.mouse.click(900, 360);
  await expect(hint(page)).toHaveText(LOST);
  // Also with a tool in hand, which could do nothing here.
  await page.keyboard.press('1');
  await expect(hint(page)).toHaveText(LOST);
  await page.keyboard.press('Escape');

  await page.keyboard.press('Home');
  await expect(hint(page)).not.toContainText('Home');
  const { x, y } = parseSave(BELT).state.landing ?? { x: NaN, y: NaN };
  camera.goTo(x * TILE_SIZE, y * TILE_SIZE, altitudeAt(1, 720));
  const atEngine = await photo(page);
  // A conveyor beside the Engine, which has to be where the key has led.
  await clickOn(page, camera, x, y);
  await expect(inspector(page)).toContainText('Engine');
  await page.keyboard.press('Escape');

  // From closer by, the zoom stays.
  await scroll(page, camera, 200);
  const nearer = camera.view.altitude;
  await page.keyboard.press('Home');
  camera.goTo(x * TILE_SIZE, y * TILE_SIZE, nearer);
  await nextFrames(page);
  expect(await photo(page)).not.toBe(atEngine);
  await clickOn(page, camera, x + 3, y + 3);
  await expect(inspector(page)).toContainText('Engine');
  await page.keyboard.press('Escape');

  // From afar, as a click does.
  for (let i = 0; i < 20; i++) await scroll(page, camera, 100);
  await page.keyboard.press('Home');
  await page.mouse.move(640, 8);
  await expect(hint(page)).not.toContainText(FROM_AFAR);
  camera.goTo(x * TILE_SIZE, y * TILE_SIZE, altitudeAt(1, 720));
  await clickOn(page, camera, x, y);
  await expect(inspector(page)).toContainText('Engine');
  expect(problems).toEqual([]);
});

/** A point on a horn of the north-western tower of the Engine, as it is seen when the Engine stands up. */
function hornOf(camera: BallCamera) {
  const engine = before.find(({ type }) => type === 'engine');
  const height = RELIEF.at('engine', 106, 35);
  if (!engine || !height) throw new Error('No tower');
  // Not at their full height in so small a window.
  const lift = height * nearnessOf(camera.view);
  const at = toScreen(camera.view, engine.x * TILE_SIZE + 106, engine.y * TILE_SIZE + 35, lift);
  if (!at) throw new Error('Out of view');
  return at;
}
/** More than buildings take to sink or to rise. */
const MOVED = 300;
const switchRaised = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Raised buildings/ }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await leaveWorld(page);
};

test('a click on a tower opens the Engine, and with a tool one builds on the ground behind it', async ({
  context,
}) => {
  // Here the processor draws what is meant for a graphics card.
  test.slow();
  await ownTime(context);
  await pretendCard(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  const camera = firstCamera();
  await hold(page, 'PageUp', 1500);
  camera.tiltBy(10);
  const horn = hornOf(camera);
  const ground = underPoint(camera.view, horn.x, horn.y);
  const [x, y] = [ground?.x, ground?.y].map((way) => Math.floor((way ?? NaN) / TILE_SIZE)) as [
    number,
    number,
  ];
  const column = (x + 384) % 384;
  const engine = before.find(({ type }) => type === 'engine');
  expect(y).toBeLessThan(engine?.y ?? NaN);

  await page.mouse.click(horn.x, horn.y);
  await expect(inspector(page).getByRole('heading')).toHaveText(/Engine/);
  await page.keyboard.press('Escape');
  await leaveWorld(page);
  const standing = await photo(page);

  // The game is paused, and buildings sink all the same.
  await page.keyboard.press('1');
  await passTime(page, MOVED);
  const flat = await photo(page);
  expect(flat).not.toBe(standing);
  await page.mouse.click(horn.x, horn.y);
  await page.keyboard.press('Escape');
  await leaveWorld(page);
  await passTime(page, MOVED);
  expect(at(await buildingsOf(page), column, y)).toMatchObject({ type: 'conveyor' });
  expect(problems).toEqual([]);
});

test('buildings rise again when the tool is put away, and the setting keeps them flat', async ({
  context,
}) => {
  // Here the processor draws what is meant for a graphics card.
  test.slow();
  await ownTime(context);
  await pretendCard(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  await hold(page, 'PageUp', 1500);
  const standing = await photo(page);
  await page.keyboard.press('x');
  await passTime(page, MOVED);
  const flat = await photo(page);
  expect(flat).not.toBe(standing);
  await page.keyboard.press('x');
  await passTime(page, MOVED);
  expect(await photo(page)).toBe(standing);
  await switchRaised(page);
  await passTime(page, MOVED);
  expect(await photo(page)).toBe(flat);
  expect(problems).toEqual([]);
});

test('without a graphics card, buildings are flat and only cast shadows', async ({ context }) => {
  await ownTime(context);
  const { page, problems } = await openBelt(context);
  await holdTime(page);
  const resting = await photo(page);
  await page.keyboard.press('x');
  await passTime(page, MOVED);
  expect(await photo(page)).toBe(resting);
  await page.keyboard.press('x');
  await switchRaised(page);
  await passTime(page, MOVED);
  expect(await photo(page)).toBe(resting);
  expect(problems).toEqual([]);
});
