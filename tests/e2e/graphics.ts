import { expect, type BrowserContext, type Page } from '@playwright/test';
import { leaveWorld, nextFrames } from './helpers';

// For tests of what is drawn, and of what happens when the browser takes that away.

/** Seen from afar, the planet does not turn then. */
export const calmly = (context: BrowserContext) =>
  context.addInitScript(() => {
    if (location.protocol.startsWith('http'))
      localStorage.setItem('settings', JSON.stringify({ smith: false, calmEffects: true }));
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
export const loseContexts = (page: Page) =>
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

export async function giveBack(page: Page): Promise<void> {
  await nextFrames(page);
  await page.evaluate(() =>
    (window as Lost).lost?.forEach(({ extension }) => extension.restoreContext()),
  );
  await expect
    .poll(() => page.evaluate(() => (window as Lost).lost?.some(({ gl }) => gl.isContextLost())))
    .toBe(false);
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
