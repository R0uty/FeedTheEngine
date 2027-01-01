import { expect, test, type Page } from '@playwright/test';
import { generateWorld } from '../../src/world/generateWorld';
import { startView } from '../../src/game/startView';
import { traitsOf, TERRAINS } from '../../src/ui/planetText';
import { characterOf } from '../../src/world/character';
import { makeSystem } from '../../src/world/system';
import {
  changedBox,
  photo,
  continueGame,
  dragWorld,
  leaveWorld,
  nextFrames,
  landOn,
  openMenu,
  openRound,
  startPlanet,
  TILE,
  untilRunning,
} from './helpers';
import { LEFT_SLOTS, MANUAL_SLOTS } from '../../src/shared/savesModel';
import { serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { ALL_SEEN, editState } from '../unit/factory';
import { countContexts, giveBack, loseUnseen, refuse, refuseShader, type Lost } from './graphics';
import { database, prepare, stage4, tickOf } from './savedGame';

const planets = (page: Page) => page.getByRole('list', { name: 'Planets' });
/** A number for the picture of each planet on the star map. `null` for those that are not drawn yet. */
const discs = (page: Page): Promise<(number | null)[]> =>
  planets(page)
    .locator('canvas')
    .evaluateAll((all) =>
      (all as HTMLCanvasElement[]).map((canvas) => {
        const { width, height } = canvas;
        const pixels = canvas.getContext('2d')?.getImageData(0, 0, width, height).data ?? [];
        let sum = 0;
        for (const value of pixels) sum = (sum * 31 + value) % 1_000_000_007;
        return new Set(pixels).size > 50 ? sum : null;
      }),
    );

test('the menu starts nothing, and a number always gives the same star system', async ({
  page,
}) => {
  const problems = await openMenu(page);
  await expect(page.getByRole('button', { name: /^Continue/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Load', exact: true })).toBeDisabled();
  await expect(page.locator('#world canvas')).toHaveCount(0);

  await page.getByRole('button', { name: /^New game/ }).click();
  const number = page.getByLabel('System number');
  const offered = await number.inputValue();
  await page.getByRole('button', { name: 'Another' }).click();
  await expect(number).not.toHaveValue(offered);
  const names = async (of: number) => {
    await number.fill(String(of));
    await expect(page.getByRole('heading', { name: `System ${of}` })).toBeVisible();
    return planets(page).getByRole('listitem').allTextContents();
  };
  const first = await names(4);
  expect(first).toHaveLength(6);
  expect(await names(5)).not.toEqual(first);
  expect(await names(4)).toEqual(first);

  // What a planet is like is told before anyone lands there.
  const approach = page.getByRole('button', { name: /^Approach/ });
  await expect(approach).toBeDisabled();
  const details = page.getByRole('region', { name: 'Selected planet' });
  for (const { name, kind, seed, look } of makeSystem(4).planets) {
    await planets(page).getByRole('button', { name }).click();
    await expect(details).toContainText(name);
    await expect(details).toContainText(TERRAINS[look][characterOf(seed, 'home').terrain]);
    for (const { text } of traitsOf(kind)) await expect(details).toContainText(text);
    await expect(approach).toHaveText(`Approach ${name}`);
  }
  // The choice does not outlive the system it was made in.
  await names(5);
  await expect(approach).toBeDisabled();

  for (const wrong of ['', '0', '1.5', 'abc']) {
    await number.fill(wrong);
    await expect(page.getByRole('alert')).toContainText('A whole number from 1 to');
    await expect(approach).toHaveCount(0);
  }
  expect(await database(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test('every planet of the star map is drawn, and can be chosen with the keyboard', async ({
  page,
}) => {
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByLabel('System number').fill('4');
  await expect.poll(() => discs(page)).toEqual(Array(6).fill(expect.any(Number)));
  const pictures = await discs(page);
  expect(new Set(pictures).size).toBe(6);
  const [first] = makeSystem(4).planets;
  await planets(page).getByRole('button').first().focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: `Approach ${first?.name}` }).press('Enter');
  await expect(page.getByRole('application')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Choose for me' }).press('Enter');
  await page.getByRole('button', { name: 'Land here' }).press('Enter');
  await untilRunning(page);
  await expect(page.getByTestId('place')).toHaveText(first?.name ?? '');
  expect(problems).toEqual([]);
});

test('of many numbers in a row only the last one is drawn, one planet in each frame', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const copies: number[] = [];
    let frame = 0;
    const count = () => {
      frame += 1;
      requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
    const { drawImage } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      ...args: unknown[]
    ) {
      copies.push(frame);
      Reflect.apply(drawImage, this, args);
    } as typeof drawImage;
    Object.assign(window, { copies });
  });
  const copies = () => page.evaluate(() => (window as unknown as { copies: number[] }).copies);
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  const number = page.getByLabel('System number');
  await number.fill('9');
  await expect.poll(() => discs(page)).not.toContain(null);
  const wanted = await discs(page);
  await number.fill('1');
  await expect.poll(() => discs(page)).not.toContain(null);
  const before = (await copies()).length;

  // As fast as the page takes them, and all within a few frames.
  await number.evaluate((input: HTMLInputElement) => {
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value') ?? {};
    for (let i = 20; i > 0; i--) {
      set?.call(input, String(i === 1 ? 9 : 100 + i));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await expect(page.getByRole('heading', { name: 'System 9' })).toBeVisible();
  await expect.poll(() => discs(page)).toEqual(wanted);
  const frames = (await copies()).slice(before);
  expect(new Set(frames).size).toBe(frames.length);
  // Not the 120 planets of all numbers. A frame may have come in between.
  expect(frames.length).toBeLessThan(12);
  expect(problems).toEqual([]);
});

test('planets that could not be drawn are drawn once there is another graphics context', async ({
  page,
}) => {
  await countContexts(page);
  await refuseShader(page, 'uniform sampler2D plates');
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  await expect.poll(() => problems.length).toBe(1);
  for (let i = 0; i < 5; i++) await nextFrames(page);
  expect(await discs(page)).toEqual(Array(6).fill(null));

  await refuse(page, false);
  await loseUnseen(page);
  await giveBack(page);
  await expect.poll(() => discs(page)).not.toContain(null);
  expect(problems).toHaveLength(1);
});

test('a planet that takes the graphics context away each time is given up, and the others are drawn', async ({
  page,
}) => {
  const TIMES = 3;
  await page.addInitScript((times) => {
    const gl = WebGL2RenderingContext.prototype;
    const { getUniformLocation } = gl;
    let count = 0;
    gl.getUniformLocation = function (this: WebGL2RenderingContext, program, name) {
      const at = getUniformLocation.call(this, program, name);
      // Of the sky, which is drawn last. After it nothing fails any more.
      if (name !== 'space' || count === times) return at;
      const extension = this.getExtension('WEBGL_lose_context');
      if (!extension) throw new Error('Cannot lose a context');
      (window as Lost).lost = [{ gl: this, extension }];
      extension.loseContext();
      count += 1;
      document.documentElement.dataset.lost = String(count);
      return at;
    };
  }, TIMES);
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  for (let time = 1; time <= TIMES; time++) {
    await expect(page.locator('html')).toHaveAttribute('data-lost', String(time));
    await nextFrames(page);
    expect(await discs(page)).toEqual(Array(6).fill(null));
    // Not `giveBack`, which waits for a context that stays.
    await page.evaluate(() =>
      (window as Lost).lost?.forEach(({ extension }) => extension.restoreContext()),
    );
  }
  const undrawn = async () => (await discs(page)).filter((disc) => disc === null).length;
  await expect.poll(undrawn).toBe(1);
  for (let i = 0; i < 5; i++) await nextFrames(page);
  expect(await undrawn()).toBe(1);
  expect(problems).toEqual([]);
});

test('planets for which there was no graphics context at first are drawn with the next one', async ({
  page,
}) => {
  const problems = await openMenu(page);
  await page.evaluate(() => {
    let isRefused = false;
    const canvas = HTMLCanvasElement.prototype;
    const { getContext } = canvas;
    canvas.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      if (args[0] !== 'webgl2' || isRefused)
        return Reflect.apply(getContext, this, args) as unknown;
      isRefused = true;
      return null;
    } as typeof getContext;
  });
  await page.getByRole('button', { name: /^New game/ }).click();
  await expect.poll(() => discs(page)).toEqual(Array(6).fill(expect.any(Number)));
  expect(problems).toHaveLength(1);
});

test('a graphics context that comes back after the star map was closed is given up', async ({
  page,
}) => {
  await countContexts(page);
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^New game/ }).click();
  await expect.poll(() => discs(page)).not.toContain(null);
  await loseUnseen(page);
  await page.getByRole('button', { name: 'Back' }).click();
  // It is kept for a second, for other planets.
  await page.waitForTimeout(1500);
  const isGivenUp = await page.evaluate(async () => {
    const [lost] = (window as Lost).lost ?? [];
    if (!lost) throw new Error('No context');
    const isBack = new Promise((resolve) =>
      lost.gl.canvas.addEventListener('webglcontextrestored', resolve, { once: true }),
    );
    lost.extension.restoreContext();
    await isBack;
    return lost.gl.isContextLost();
  });
  expect(isGivenUp).toBe(true);
  expect(problems).toEqual([]);
});

test('a round planet that cannot be drawn is reported, also while the others wait for a context', async ({
  page,
}) => {
  const problems = await openRound(page);
  const map = page.getByRole('button', { name: 'Star map' });
  await map.click();
  await expect.poll(() => discs(page)).not.toContain(null);
  await page.evaluate(() => {
    const on = CanvasRenderingContext2D.prototype;
    const { drawImage } = on;
    on.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      const gl = (args[0] as HTMLCanvasElement).getContext('webgl2');
      // Only the globe lets the page shine through.
      if (gl?.getContextAttributes()?.alpha) throw new Error('Refused');
      Reflect.apply(drawImage, this, args);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } as typeof drawImage;
  });
  // The first planet takes the context away, and the round one is a later one.
  expect(makeSystem(4).planets[0]?.kind).not.toBe('ordinary');
  await map.click();
  // Within a second, or its pictures are loaded again and the round one comes first.
  await map.click();
  await expect.poll(() => problems.length).toBe(1);
  expect(problems[0]).toContain('Could not draw the planet.');
});

test('an older game shows its own planet round, and all others as they will be', async ({
  page,
}) => {
  await openRound(page);
  await page.getByRole('button', { name: 'Star map' }).click();
  await expect.poll(() => discs(page)).not.toContain(null);
  const old = await discs(page);
  const own = makeSystem(4).planets.findIndex(({ kind }) => kind === 'ordinary');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByLabel('System number').fill('4');
  await expect.poll(() => discs(page)).not.toContain(null);
  const now = await discs(page);
  expect(now.map((disc, i) => disc === old[i])).toEqual(now.map((_, i) => i !== own));
});

test('the star map can be looked at during a game', async ({ page }) => {
  const problems = await openMenu(page);
  const { name } = await startPlanet(page, 4);
  await page.getByRole('button', { name: 'Star map' }).click();
  const map = page.getByRole('region', { name: 'Star map' });
  await expect(map.getByRole('button', { name })).toContainText('You are here');
  await expect(map.getByRole('region', { name: 'Selected planet' })).toContainText(name);
  await expect(map.getByRole('button', { name: /^Approach/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(map).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the star map fits in a small window with the largest text', async ({ page }) => {
  await openMenu(page);
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Largest' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByLabel('System number').fill('4');
  // It has the most to say.
  const scarred = makeSystem(4).planets.find(({ kind }) => kind === 'scarred');
  await planets(page).getByRole('button', { name: scarred?.name }).click();
  const traits = page.getByRole('region', { name: 'Selected planet' }).getByRole('listitem');
  await expect(traits).toHaveCount(4);
  await expect(traits.last()).toBeInViewport({ ratio: 1 });
  await landOn(page, scarred?.name ?? '');
  await untilRunning(page);
  await page.getByRole('button', { name: 'Star map' }).click();
  await expect(traits).toHaveCount(4);
  await expect(traits.last()).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
});

test('the way to the menu saves the game, and Continue goes on with it', async ({ page }) => {
  const problems = await openMenu(page);
  const { name } = await startPlanet(page, 4);
  // New games are journeys.
  await expect(page.getByTestId('place')).toHaveText(name);
  await expect.poll(() => tickOf(page)).toBeGreaterThan(20);
  const lastSeen = await tickOf(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  const goOn = page.getByRole('button', { name: /^Continue/ });
  await expect(goOn).toContainText(`${name}, system 4`);
  await goOn.click();
  await expect.poll(() => tickOf(page)).toBeGreaterThanOrEqual(lastSeen);
  await page.getByRole('button', { name: 'Saves' }).click();
  await expect(page.getByRole('region', { name: 'Saves' })).toContainText(`${name}, system 4`);
  expect(problems).toEqual([]);
});

test('the globe turns, and stands still with calmer effects', async ({ page }) => {
  const problems = await openRound(page);
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 100);
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  const before = await photo(page);
  await page.waitForTimeout(500);
  expect(await photo(page)).not.toBe(before);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Calmer effects/ }).check();
  await page.getByRole('button', { name: 'Settings' }).click();
  await leaveWorld(page);
  const calm = await photo(page);
  await page.waitForTimeout(500);
  expect(await photo(page)).toBe(calm);
  expect(problems).toEqual([]);
});

test('zooming far out shows the globe, where nothing can be built, and zooming in leads back', async ({
  page,
}) => {
  const problems = await openRound(page);
  const globe = page.locator('#world [data-globe]');
  await page.keyboard.press('1');
  await page.mouse.move(640, 300);
  await expect(globe).toBeHidden();
  await page.mouse.wheel(0, 100);
  await page.mouse.wheel(0, 100);
  await expect(globe).toBeVisible();
  await page.mouse.click(640, 300);
  await dragWorld(page, 300, 100);
  await expect(page.getByText('Iron Plate 100', { exact: true })).toBeVisible();
  await page.mouse.wheel(0, -100);
  await expect(globe).toBeHidden();
  expect(problems).toEqual([]);
});

test('settings are open in the menu too', async ({ page }) => {
  await openMenu(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('slider', { name: 'Everything' }).fill('35');
  await page.getByRole('button', { name: 'Back' }).click();
  await startPlanet(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('slider', { name: 'Everything' })).toHaveValue('35');
});

test('the menu fits in a small window with the largest text and many saves', async ({
  context,
}) => {
  const slots = [...MANUAL_SLOTS, 'auto-1', 'auto-2', 'auto-3', ...LEFT_SLOTS];
  await prepare(
    context,
    slots.map((key, i) => stage4(100 + i, key)),
  );
  const page = await context.newPage();
  await page.setViewportSize({ width: 1024, height: 640 });
  await openMenu(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Largest' }).click();
  await expect(page.getByRole('button', { name: 'Back' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load' })).toHaveCount(slots.length);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Back' }).click();
});

test('nothing can be built beyond the edge of the planet', async ({ context }) => {
  // Someone has been there already.
  const explored = editState(new Simulation({ seed: 4, map: 'round' }), (state) => {
    state.planets.home.seen = ALL_SEEN;
  });
  await prepare(context, [stage4(100, 'auto-1', serializeSave(explored.state, 0))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  const start = startView(generateWorld(4, 'home', 'round'));
  const size = TILE * start.zoom;
  // The planet begins with the fifth tile from the west. The camera cannot go much further.
  const [x0, y0] = [20, 128];
  await dragWorld(page, (start.x / TILE - x0) * size, (start.y / TILE - y0) * size);
  await page.keyboard.press('1');
  const click = async (x: number) => {
    await page.mouse.move(640 + (x + 0.5 - x0) * size, 360 + 0.5 * size);
    await nextFrames(page);
    await page.mouse.down();
    await page.mouse.up();
    await nextFrames(page);
  };
  const plates = (count: number) => page.getByText(`Iron Plate ${count}`, { exact: true });
  await click(1);
  await click(3);
  await leaveWorld(page);
  await expect(plates(100)).toBeVisible();
  await click(4);
  await expect(plates(99)).toBeVisible();
  expect(problems).toEqual([]);
});

test('the ground is dark until something is built near it', async ({ context }) => {
  const fresh = new Simulation({ seed: 4, map: 'round', rules: 'journey' });
  await prepare(context, [stage4(100, 'auto-1', serializeSave(fresh.state, 0))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  const start = startView(generateWorld(4, 'home', 'round'));
  const size = TILE * start.zoom;
  // The last tile in sight west of the Engine is in the middle of the view.
  const [x0, y0] = [94, 128];
  await dragWorld(page, (start.x / TILE - x0) * size, (start.y / TILE - y0) * size);
  await page.keyboard.press('1');
  const aim = async (x: number) => {
    await page.mouse.move(640 + (x + 0.5 - x0) * size, 360 + 0.5 * size);
    await nextFrames(page);
  };
  const status = page.getByRole('status');
  await aim(90);
  await expect(status).toContainText('Not explored yet');
  await leaveWorld(page);
  const before = await photo(page);
  await aim(94);
  await page.mouse.down();
  await page.mouse.up();
  await aim(90);
  await expect(status).not.toContainText('Not explored yet');
  await leaveWorld(page);
  const changed = await changedBox(page, before, await photo(page));
  // Six tiles or more to the west came out of the dark.
  expect(changed?.left).toBeLessThan(640 - 6 * size);
  expect(problems).toEqual([]);
});

test('a green planet has water instead of lava', async ({ context }) => {
  // Someone has been everywhere already.
  const explored = editState(new Simulation({ seed: 13, map: 'round' }), (state) => {
    state.planets.home.seen = ALL_SEEN;
  });
  await prepare(context, [stage4(100, 'auto-1', serializeSave(explored.state, 0))]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  const start = startView(generateWorld(13, 'home', 'round'));
  const size = TILE * start.zoom;
  // The nearest water. It would be lava on another planet.
  const [x0, y0] = [127, 90];
  await dragWorld(page, (start.x / TILE - x0) * size, (start.y / TILE - y0) * size);
  await page.keyboard.press('1');
  await page.mouse.move(640 + 0.5 * size, 360 + 0.5 * size);
  await expect(page.getByRole('status')).toContainText('Cannot build on water');
  expect(problems).toEqual([]);
});
