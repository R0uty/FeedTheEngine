import { expect, test, type Page } from '@playwright/test';
import { changedBox, continueGame, leaveWorld, openMenu, openGame, photo, reload } from './helpers';
import { prepare, stage4 } from './savedGame';

test('a pause freezes a burning factory', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1')]);
  const page = await context.newPage();
  const problems = await openGame(page);
  await leaveWorld(page);
  const running = await photo(page);
  await page.waitForTimeout(500);
  expect(await changedBox(page, running, await photo(page))).not.toBeNull();

  await page.getByRole('button', { name: 'Pause' }).click();
  await leaveWorld(page);
  const paused = await photo(page);
  await page.waitForTimeout(700);
  expect(await changedBox(page, paused, await photo(page))).toBeNull();
  expect(problems).toEqual([]);
});

/** How loud the game is right now, measured just before the speakers. */
const loudness = (page: Page) =>
  page.evaluate(async () => {
    const { analyser } = window as unknown as { analyser?: AnalyserNode };
    if (!analyser) return 0;
    const samples = new Float32Array(analyser.fftSize);
    let loudest = 0;
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setTimeout(resolve, 60));
      analyser.getFloatTimeDomainData(samples);
      const sum = samples.reduce((total, value) => total + value * value, 0);
      loudest = Math.max(loudest, Math.sqrt(sum / samples.length));
    }
    return loudest;
  });

/** On a busy computer one reading takes seconds, and the first still hears the sound fade. */
const expectLoudness = (page: Page) => expect.poll(() => loudness(page), { timeout: 20_000 });

test('the factory can be heard, a pause and the volume silence it', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1')]);
  const page = await context.newPage();
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        const analyser = new AnalyserNode(this.context, { fftSize: 8192 });
        connect.call(this, analyser);
        (window as unknown as { analyser: AnalyserNode }).analyser = analyser;
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
  });
  const problems = await openMenu(page);
  expect(await loudness(page)).toBe(0);

  await continueGame(page);

  await page.getByRole('button', { name: 'Settings' }).click();
  await expectLoudness(page).toBeGreaterThan(0.01);

  await page.getByRole('button', { name: 'Pause' }).click();
  await expectLoudness(page).toBeLessThan(0.001);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expectLoudness(page).toBeGreaterThan(0.01);

  await page.getByRole('slider', { name: 'Everything' }).fill('0');
  await expectLoudness(page).toBeLessThan(0.001);
  expect(problems).toEqual([]);
});

test('the volume survives a reload', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('slider', { name: 'Everything' }).fill('35');
  await page.getByRole('slider', { name: 'Wind' }).fill('0');
  await reload(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('slider', { name: 'Everything' })).toHaveValue('35');
  await expect(page.getByRole('slider', { name: 'Wind' })).toHaveValue('0');
  await expect(page.getByRole('slider', { name: 'Machines and building' })).toHaveValue('80');
});
