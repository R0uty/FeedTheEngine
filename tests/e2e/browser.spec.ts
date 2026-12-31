import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  changedBox,
  continueGame,
  dragWorld,
  leaveWorld,
  moveToOpenGround,
  nextFrames,
  openGame,
  openMenu,
  photo,
  START,
  startPlanet,
  TILE,
} from './helpers';
import { prepare, stage4, tickOf } from './savedGame';

// What a browser does to a page while the game runs.

/** Seen from afar, the planet does not turn then. */
const calmly = (context: BrowserContext) =>
  context.addInitScript(() => {
    if (location.protocol.startsWith('http'))
      localStorage.setItem('settings', JSON.stringify({ smith: false, calmEffects: true }));
  });

/** With a factory, wires, corruption, and much that nobody has seen yet. */
const FACTORY = readFileSync('tests/fixtures/save-v11.json', 'utf8');

async function openFactory(context: BrowserContext): Promise<{ page: Page; problems: string[] }> {
  await calmly(context);
  await prepare(context, [stage4(100, 'auto-1', FACTORY)]);
  const page = await context.newPage();
  const problems = await openMenu(page);
  await continueGame(page);
  return { page, problems };
}

async function pause(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
}

async function zoom(page: Page, steps: number): Promise<void> {
  await page.mouse.move(640, 360);
  for (let i = 0; i < Math.abs(steps); i++) await page.mouse.wheel(0, steps < 0 ? 100 : -100);
  await leaveWorld(page);
}

type Lost = Window & { lost?: { gl: WebGL2RenderingContext; extension: WEBGL_lose_context }[] };

/** Takes the graphics contexts of the world away, as a driver that starts again does. */
const loseContexts = (page: Page) =>
  page.evaluate(() => {
    const contexts = [...document.querySelectorAll<HTMLCanvasElement>('#world canvas')]
      // Another kind of canvas has none of this kind.
      .map((canvas) => canvas.getContext('webgl2'))
      .filter((gl) => gl !== null);
    // Cannot be had any more once it is lost.
    const lost = contexts.map((gl) => {
      const extension = gl.getExtension('WEBGL_lose_context');
      if (!extension) throw new Error('Cannot lose a context');
      return { gl, extension };
    });
    (window as Lost).lost = lost;
    for (const { extension } of lost) extension.loseContext();
    return lost.length;
  });

async function giveBack(page: Page): Promise<void> {
  await nextFrames(page);
  await page.evaluate(() =>
    (window as Lost).lost?.forEach(({ extension }) => extension.restoreContext()),
  );
  await expect
    .poll(() => page.evaluate(() => (window as Lost).lost?.some(({ gl }) => gl.isContextLost())))
    .toBe(false);
}

/** Loses all contexts. The picture has to be gone, or it would prove nothing that it comes back. */
async function expectToComeBack(page: Page, contexts: number): Promise<void> {
  const before = await photo(page);
  expect(await loseContexts(page)).toBe(contexts);
  const gone = await changedBox(page, before, await photo(page));
  expect((gone?.right ?? 0) - (gone?.left ?? 0)).toBeGreaterThan(500);
  await giveBack(page);
  // Every pixel, not only what an eye would notice.
  expect((await photo(page)) === before, 'the same picture as before').toBe(true);
}

test('after a lost graphics context the world is drawn as before', async ({ context }) => {
  test.setTimeout(120_000);
  const { page, problems } = await openFactory(context);
  await pause(page);
  await zoom(page, -1);
  await expectToComeBack(page, 1);
  await expectToComeBack(page, 1);

  // A browser may also keep it. Then the player is told, until it does come back.
  const before = await photo(page);
  await loseContexts(page);
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('cannot be drawn', { timeout: 15_000 });
  await giveBack(page);
  await expect(notice).toHaveCount(0);
  expect((await photo(page)) === before, 'the same picture as before').toBe(true);

  expect(problems).toEqual([]);
});

test('so are the edge of a round planet, and the planet from afar', async ({ context, page }) => {
  await calmly(context);
  const problems = await openMenu(page);
  await startPlanet(page, 4);
  await pause(page);
  await zoom(page, -1);
  await dragWorld(page, -1700, 0);
  await leaveWorld(page);
  await expectToComeBack(page, 1);

  // From afar it has a canvas of its own besides.
  const ground = await photo(page);
  await zoom(page, -1);
  await expect(page.locator('#world [data-globe]')).toBeVisible();
  await expectToComeBack(page, 2);
  await zoom(page, 1);
  await expect(page.locator('#world [data-globe]')).toBeHidden();
  expect((await photo(page)) === ground, 'the same ground as before').toBe(true);
  expect(problems).toEqual([]);
});

test('loss after loss, nothing piles up', async ({ context }) => {
  await context.addInitScript(() => {
    const counts = { listeners: 0, textures: 0, programs: 0, frames: 0 };
    Object.assign(window, { counts });
    const gl = WebGL2RenderingContext.prototype;
    const { createTexture, createProgram } = gl;
    gl.createTexture = function (this: WebGL2RenderingContext) {
      counts.textures += 1;
      return createTexture.call(this);
    };
    gl.createProgram = function (this: WebGL2RenderingContext) {
      counts.programs += 1;
      return createProgram.call(this);
    };
    const { addEventListener } = EventTarget.prototype;
    EventTarget.prototype.addEventListener = function (this: EventTarget, ...args) {
      counts.listeners += 1;
      addEventListener.apply(this, args);
    };
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      counts.frames += 1;
      return request(callback);
    };
  });
  const { page, problems } = await openFactory(context);
  await pause(page);
  /** What is asked for in one loss, and then in ten frames. */
  const round = async (): Promise<Record<string, number>> => {
    const read = () =>
      page.evaluate(() => ({
        ...(window as unknown as { counts: Record<string, number> }).counts,
      }));
    const start = await read();
    await loseContexts(page);
    await giveBack(page);
    await nextFrames(page);
    const made = await read();
    const frames = await page.evaluate(async () => {
      const { counts } = window as unknown as { counts: { frames: number } };
      const before = counts.frames;
      for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
      return counts.frames - before;
    });
    const since = Object.entries(made).map(([name, count]) => [name, count - (start[name] ?? 0)]);
    return { ...Object.fromEntries(since), frames };
  };
  const first = await round();
  expect(first.textures).toBeGreaterThan(0);
  expect(first.listeners).toBe(0);
  for (let i = 0; i < 3; i++) expect(await round()).toEqual(first);
  expect(problems).toEqual([]);
});

test('a context that is lost while the world opens does not stop the game', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    let isFirst = true;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      const context = Reflect.apply(original, this, args) as RenderingContext | null;
      if (isFirst && context instanceof WebGL2RenderingContext && this.closest('#world')) {
        isFirst = false;
        const extension = context.getExtension('WEBGL_lose_context');
        extension?.loseContext();
        this.addEventListener('webglcontextlost', () =>
          setTimeout(() => extension?.restoreContext(), 300),
        );
      }
      return context;
    } as typeof original;
  });
  const problems = await openGame(page);
  await pause(page);
  await leaveWorld(page);
  await expect
    .poll(
      async () => {
        const without = await photo(page);
        await page.mouse.move(500, 300);
        const box = await changedBox(page, without, await photo(page));
        await leaveWorld(page);
        return box && box.right - box.left;
      },
      { timeout: 20_000 },
    )
    .toBe(TILE * START.zoom);
  await expectToComeBack(page, 1);
  expect(problems).toEqual([]);
});

test('says so if the world cannot be drawn, and does not wait for it', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      return this.closest('#world') ? null : (Reflect.apply(original, this, args) as unknown);
    } as typeof original;
  });
  const problems = await openGame(page);
  await expect(page.getByRole('alert')).toContainText('cannot be drawn');
  expect(problems.join()).toContain('WebGL 2 is not available');
});

test('a hidden page goes on when it comes back, also if it lost its context', async ({
  context,
}) => {
  await context.addInitScript(() => {
    // A hidden page gets no frames. The browser of the tests never hides one.
    const request = window.requestAnimationFrame.bind(window);
    const waiting: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (callback) =>
      document.hidden ? waiting.push(callback) : request(callback);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) waiting.splice(0).forEach((callback) => request(callback));
    });
  });
  const { page, problems } = await openFactory(context);
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  const settled = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
  await hide(true);
  await settled();
  const tick = await tickOf(page);
  await settled();
  expect(await tickOf(page)).toBe(tick);
  await hide(false);
  await expect.poll(() => tickOf(page)).toBeGreaterThan(tick);
  await pause(page);
  await leaveWorld(page);
  const before = await photo(page);

  await hide(true);
  await loseContexts(page);
  await settled();
  await page.evaluate(() =>
    (window as Lost).lost?.forEach(({ extension }) => extension.restoreContext()),
  );
  await settled();
  await hide(false);
  expect((await photo(page)) === before, 'the same picture as before').toBe(true);
  expect(problems).toEqual([]);
});

test.describe('on a screen with two pixels for each of the page', () => {
  test.use({ deviceScaleFactor: 2 });

  const expectPixels = (page: Page, width: number, height: number) =>
    expect
      .poll(() =>
        page
          .locator('#world > canvas')
          .evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]),
      )
      .toEqual([width, height]);

  test('the world is sharp, and a click hits what is under the pointer', async ({ page }) => {
    const problems = await openGame(page);
    await pause(page);
    await expectPixels(page, 2560, 1440);
    await moveToOpenGround(page, START.zoom);
    const size = { width: 1001, height: 703 };
    await page.setViewportSize(size);
    await expectPixels(page, 2002, 1406);

    // The middle of the view stays where it is: the corner of tile 108, 108.
    const [x, y] = [700, 300];
    const tile = [x - size.width / 2, y - size.height / 2].map(
      (from) => 108 + Math.floor(from / (TILE * START.zoom)),
    );
    await leaveWorld(page);
    const without = await photo(page);
    await page.mouse.move(x, y);
    const highlight = await changedBox(page, without, await photo(page));
    if (!highlight) throw new Error('No highlight');
    const { left, right, top, bottom } = highlight;
    // In pixels of the screen, half of one lost or gained on each side.
    expect(Math.abs(right - left - 2 * TILE * START.zoom)).toBeLessThanOrEqual(1);
    expect(Math.abs(bottom - top - 2 * TILE * START.zoom)).toBeLessThanOrEqual(1);
    expect([left <= 2 * x, 2 * x < right, top <= 2 * y, 2 * y < bottom]).not.toContain(false);

    await page.keyboard.press('1');
    await page.mouse.click(x, y);
    await page.keyboard.press('Escape');
    await page.mouse.click(x, y);
    await expect(page.getByTestId('position')).toHaveText(tile.join(', '));

    // Zoomed by the browser, or moved to another screen, while the game runs.
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setDeviceMetricsOverride', {
      ...size,
      deviceScaleFactor: 1.5,
      mobile: false,
    });
    await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(1.5);
    await expectPixels(page, 1502, 1055);
    expect(problems).toEqual([]);
  });
});
