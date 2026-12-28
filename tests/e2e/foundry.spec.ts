import { expect, test } from '@playwright/test';
import { nextFrames, openGame, START, TILE } from './helpers';

test('from an empty map to a completed first stage', async ({ page }) => {
  // Plays through a whole stage, which takes about half a minute even at 4x.
  test.setTimeout(90_000);
  const problems = await openGame(page);
  // Everything needed is in view from the start, so the camera never moves.
  const size = TILE * START.zoom;
  const tile = (x: number, y: number) =>
    [640 + (x - START.x + 0.5) * size, 360 + (y - START.y + 0.5) * size] as const;
  const click = async (x: number, y: number) => {
    await page.mouse.click(...tile(x, y));
    await nextFrames(page);
  };
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...tile(...from));
    await page.mouse.down();
    await page.mouse.move(...tile(...to));
    await page.mouse.up();
    await nextFrames(page);
  };
  const status = page.getByTestId('building-status');
  const engine = page.getByRole('button', { name: 'The Engine', exact: true });
  await expect(engine).toHaveText('IgnitionIron Plate 0 / 100');

  const core = page.getByRole('region', { name: "The Core's stock" });
  await expect(core).toContainText('Iron Plate 100');

  // Three extractors facing south, each above a furnace.
  await page.keyboard.press('2');
  await page.keyboard.press('r');
  for (const x of [128, 130, 132]) await click(x, 109);
  await page.keyboard.press('3');
  for (const x of [128, 130, 132]) await click(x, 113);
  await page.keyboard.press('Escape');

  await expect(core).toContainText('Iron Plate 70');

  // Without conveyors the inspector says why nothing happens.
  await page.getByRole('button', { name: '4x' }).click();
  await click(128, 109);
  await expect(status).toContainText('output is full');
  await click(128, 113);
  await expect(status).toContainText('waiting for items');

  await page.keyboard.press('1');
  for (const x of [129, 131, 133]) await drag([x, 111], [x, 112]);
  for (const x of [129, 131]) await drag([x, 115], [x, 123]);
  // Around the corner into the east side.
  await drag([133, 115], [132, 124]);
  await page.keyboard.press('Escape');

  await click(128, 113);
  await expect(status).toHaveText('Working');
  await expect(engine).toContainText('First Hunger', { timeout: 60_000 });

  // It keeps taking plates.
  await engine.click();
  const total = async () =>
    Number(/(\d+) Iron Plate/.exec((await page.locator('header').textContent()) ?? '')?.[1]);
  const then = await total();
  expect(then).toBeGreaterThanOrEqual(100);
  await expect.poll(total).toBeGreaterThan(then);

  // Let the stage sound play to its end, so that an error there is noticed.
  await page.waitForTimeout(4000);

  // A machine can be switched off, and its line runs dry.
  await page.getByRole('button', { name: 'Switch off' }).click();
  await expect(status).toHaveText('Switched off');
  expect(problems).toEqual([]);
});
