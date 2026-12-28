import { expect, test } from '@playwright/test';
import {
  changedBox,
  dragWorld,
  nextFrames,
  openGame,
  photo,
  RIME_START,
  TILE,
  VIEW,
} from './helpers';
import { FINISHED, prepare, stage4 } from './savedGame';

test('the player switches between the planets, and each has its own ground, stock and view', async ({
  context,
}) => {
  await prepare(context, [stage4(100, 'auto-1', FINISHED)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  const cinder = page.getByRole('button', { name: 'Cinder', exact: true });
  const rime = page.getByRole('button', { name: 'Rime', exact: true });
  const stock = page.getByRole('region', { name: /stock/ });
  const panel = page.getByRole('complementary', { name: 'Selected building' });
  await expect(cinder).toHaveAttribute('aria-pressed', 'true');
  await expect(stock).toContainText('Resonator');
  // There and back, as fading smoke and embers begin anew with each switch.
  await page.mouse.move(400, 10);
  await page.keyboard.press('m');
  await expect(rime).toHaveAttribute('aria-pressed', 'true');
  await nextFrames(page);
  await page.keyboard.press('m');
  await expect(cinder).toHaveAttribute('aria-pressed', 'true');
  const home = await photo(page);

  await page.keyboard.press('m');
  await expect(rime).toHaveAttribute('aria-pressed', 'true');
  await expect(stock).not.toContainText('Resonator');
  expect(await changedBox(page, home, await photo(page))).not.toBeNull();

  // The pad stands at 122, 125 and the Heater at 109, 158.
  const size = TILE * RIME_START.zoom;
  const centre = { ...RIME_START };
  const select = async (x: number, y: number) => {
    await page.mouse.click(
      VIEW.width / 2 + (x + 0.5 - centre.x) * size,
      VIEW.height / 2 + (y + 0.5 - centre.y) * size,
    );
    await nextFrames(page);
  };
  await select(124, 127);
  await expect(panel).toContainText('Barge Pad');
  await expect(panel).toContainText('To go');
  await dragWorld(page, 15 * size, -30 * size);
  [centre.x, centre.y] = [centre.x - 15, centre.y + 30];
  await select(109, 158);
  await expect(page.getByTestId('building-status')).toHaveText('Warms the ground around it');

  // Back by mouse: nothing is selected there, and the view is where it was.
  await cinder.click();
  await expect(panel).toHaveCount(0);
  await page.mouse.move(400, 10);
  expect(await changedBox(page, home, await photo(page))).toBeNull();
  await page.keyboard.press('m');
  await select(109, 158);
  await expect(panel).toContainText('Heater');
  expect(problems).toEqual([]);
});

test('before the landing there is no other planet to switch to', async ({ page }) => {
  const problems = await openGame(page);
  await expect(page.getByRole('button', { name: 'Rime', exact: true })).toHaveCount(0);
  await page.keyboard.press('m');
  await nextFrames(page);
  await expect(page.getByRole('button', { name: /Extractor/ }).first()).toBeVisible();
  expect(problems).toEqual([]);
});
