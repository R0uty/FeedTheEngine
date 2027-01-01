import { expect, type BrowserContext, type Page } from '@playwright/test';
import { leaveWorld, nextFrames } from './helpers';

// For tests of what is drawn, and of what happens when the browser takes that away.

/** Seen from afar, the planet does not turn then. */
export const calmly = (context: BrowserContext) =>
  context.addInitScript(() => {
    if (location.protocol.startsWith('http'))
      localStorage.setItem('settings', JSON.stringify({ smith: false, calmEffects: true }));
  });

type Timed = Window & { heldAt: number | null };

/** Lets a test hold the time of the frames. To be called before the page is opened. */
export const ownTime = (on: Pick<Page, 'addInitScript'>) =>
  on.addInitScript(() => {
    const timed = window as unknown as Timed;
    timed.heldAt = null;
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (draw) => real((nowMs) => draw(timed.heldAt ?? nowMs));
  });
/** Frames go on, but no time passes in them, however long they take. */
export const holdTime = (page: Page) =>
  page.evaluate(() => void ((window as unknown as Timed).heldAt = performance.now()));
/** Lets so many milliseconds pass, in frames of at most 100, which is the most that the game takes. */
export const passTime = (page: Page, ms: number) =>
  page.evaluate(async (ms) => {
    const timed = window as unknown as Timed;
    for (let left = ms; left > 0; left -= 100) {
      timed.heldAt = (timed.heldAt ?? 0) + Math.min(left, 100);
      // In the first of them, the game may have been drawn before.
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    }
  }, ms);

/**
 * The game believes that there is a graphics card, and draws what is left out without one. To be called
 * before the page is opened.
 */
export const pretendCard = (on: Pick<Page, 'addInitScript'>) =>
  on.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    const real = gl.getParameter;
    // Both of its names: RENDERER, and the one of WEBGL_debug_renderer_info.
    gl.getParameter = function (this: WebGL2RenderingContext, name: number) {
      return [0x1f01, 0x9246].includes(name)
        ? 'A graphics card'
        : (real.call(this, name) as unknown);
    };
  });

export async function pause(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
}

export async function zoom(page: Page, steps: number): Promise<void> {
  await page.mouse.move(640, 360);
  for (let i = 0; i < Math.abs(steps); i++) await page.mouse.wheel(0, steps < 0 ? 100 : -100);
  await leaveWorld(page);
}

export type Lost = Window & {
  lost?: { gl: WebGL2RenderingContext; extension: WEBGL_lose_context }[];
};

/** Takes the graphics contexts of the world away, as a driver that starts again does. */
export const loseContexts = (page: Page, canvases = '#world canvas') =>
  page.evaluate((canvases) => {
    const contexts = [...document.querySelectorAll<HTMLCanvasElement>(canvases)]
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
  }, canvases);

export async function giveBack(page: Page): Promise<void> {
  await nextFrames(page);
  await page.evaluate(() =>
    (window as Lost).lost?.forEach(({ extension }) => extension.restoreContext()),
  );
  await expect
    .poll(() => page.evaluate(() => (window as Lost).lost?.some(({ gl }) => gl.isContextLost())))
    .toBe(false);
}

/** Tells the page that its tab is hidden or seen again. */
export const hide = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

export type Counted = Window & { draws: number };

/** From now on, counts in `draws` what is drawn. */
export const countDraws = (page: Page) =>
  page.evaluate(() => {
    const counted = window as unknown as Counted;
    counted.draws = 0;
    const prototype = WebGL2RenderingContext.prototype;
    for (const name of ['drawArrays', 'drawElements', 'clear'] as const) {
      const original = prototype[name] as (...args: unknown[]) => void;
      Object.assign(prototype, {
        [name](this: WebGL2RenderingContext, ...args: unknown[]) {
          counted.draws += 1;
          original.apply(this, args);
        },
      });
    }
  });
/** How much is drawn in a few frames. */
export async function drawnNow(page: Page): Promise<number> {
  await page.evaluate(() => void ((window as unknown as Counted).draws = 0));
  await nextFrames(page);
  return page.evaluate(() => (window as unknown as Counted).draws);
}

export type Broken = Window & { broken: { isOn: boolean; compiled: number } };

/** The driver refuses every shader that contains a text, for as long as `broken.isOn`. */
export const refuseShader = (page: Page, text: string, isOn = true) =>
  page.addInitScript(
    ([text, isOn]) => {
      const broken = { isOn, compiled: 0 };
      Object.assign(window, { broken });
      const gl = WebGL2RenderingContext.prototype;
      const { shaderSource } = gl;
      gl.shaderSource = function (this: WebGL2RenderingContext, shader, source) {
        const isMeant = source.includes(text);
        if (isMeant) broken.compiled += 1;
        shaderSource.call(this, shader, isMeant && broken.isOn ? `${source} broken` : source);
      };
    },
    [text, isOn] as const,
  );
export const refuse = (page: Page, isOn: boolean) =>
  page.evaluate((value) => void ((window as unknown as Broken).broken.isOn = value), isOn);
/** How often such a shader was compiled since the page was opened. */
export const compiled = (page: Page) =>
  page.evaluate(() => (window as unknown as Broken).broken.compiled);

type Contexts = Window & { contexts: WeakRef<WebGL2RenderingContext>[] };

/** Remembers every graphics context that the page makes. To be called before it is opened. */
export const countContexts = (on: Pick<Page, 'addInitScript'>) =>
  on.addInitScript(() => {
    const contexts: Contexts['contexts'] = [];
    Object.assign(window, { contexts });
    const known = new WeakSet<WebGL2RenderingContext>();
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      const made = Reflect.apply(original, this, args) as unknown;
      if (made instanceof WebGL2RenderingContext && !known.has(made)) {
        known.add(made);
        contexts.push(new WeakRef(made));
      }
      return made;
    } as typeof original;
  });
/** How many of them have not been given up. */
export const contextsNow = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as Contexts).contexts.filter(
        (made) => made.deref()?.isContextLost() === false,
      ).length,
  );

/** Takes away the newest context of a canvas that is on no page. Needs `countContexts`. */
export const loseUnseen = (page: Page) =>
  page.evaluate(() => {
    const lost = (window as unknown as Contexts).contexts
      .map((made) => made.deref())
      .filter((gl) => gl !== undefined)
      .filter((gl) => !(gl.canvas as HTMLCanvasElement).isConnected && !gl.isContextLost())
      .slice(-1)
      .map((gl) => {
        const extension = gl.getExtension('WEBGL_lose_context');
        if (!extension) throw new Error('Cannot lose a context');
        return { gl, extension };
      });
    if (lost.length === 0) throw new Error('No context');
    (window as Lost).lost = lost;
    for (const { extension } of lost) extension.loseContext();
  });
