import { offeredTechnologies } from '../../src/data/progression';
import { TECHNOLOGIES } from '../../src/data/technologies';
import { expect, test } from '@playwright/test';
import { dragWorld, nextFrames, openGame, START, TILE, VIEW } from './helpers';
import { FINISHED, prepare, stage4 } from './savedGame';

test('Demon Engines and Wards say what they do, and what the ground does', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1', FINISHED)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  const size = TILE * START.zoom;
  // Between the Maw at 44, 106 and the Ward at 51, 143.
  const centre = { x: 50, y: 112 };
  const lookAt = async (x: number, y: number) => {
    await dragWorld(page, (centre.x - x) * size, (centre.y - y) * size);
    [centre.x, centre.y] = [x, y];
  };
  const select = async (x: number, y: number) => {
    await page.mouse.click(
      VIEW.width / 2 + (x - centre.x + 0.5) * size,
      VIEW.height / 2 + (y - centre.y + 0.5) * size,
    );
    await nextFrames(page);
  };
  await dragWorld(page, (START.x - centre.x) * size, (START.y - centre.y) * size);

  const panel = page.getByRole('complementary', { name: 'Selected building' });
  await select(46, 108);
  await expect(panel).toContainText('Maw');
  await expect(panel).toContainText('Refined Essence');
  await expect(page.getByTestId('ground')).toHaveText('Corrupted: 25% faster');
  await expect(panel.getByRole('button', { name: 'Switch off' })).toHaveCount(0);

  await lookAt(50, 138);
  await select(51, 143);
  await expect(page.getByTestId('building-status')).toHaveText('Holds the corruption back');
  // Close to the Demon Forge, but the Ward keeps the ground below it clean.
  await select(48, 144);
  await expect(panel).toContainText('Extractor');
  await expect(page.getByTestId('ground')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Switch off' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('every technology can be reached on a small screen with large text', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1', FINISHED)]);
  const page = await context.newPage();
  await openGame(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Largest' }).click();
  await page.getByRole('button', { name: /^Research/ }).click();
  const tree = page.getByRole('region', { name: 'Research' });
  const names = offeredTechnologies('linked').map((id) => TECHNOLOGIES[id].name);
  for (const name of names) {
    const tile = tree.getByRole('button', { name: new RegExp(`^${name}`) });
    await tile.scrollIntoViewIfNeeded();
    // By the mouse, so nothing may lie over it.
    await tile.click();
    await expect(tree.getByRole('complementary')).toContainText(name);
    expect(await tile.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
  }
});

test('the recipes of a Soul Forge fit into its panel, at every size of text', async ({
  context,
}) => {
  await prepare(context, [stage4(100, 'auto-1', FINISHED)]);
  const page = await context.newPage();
  await openGame(page);
  const size = TILE * START.zoom;
  // The Soul Forge at 144, 146.
  await dragWorld(page, (START.x - 145) * size, (START.y - 147) * size);
  await page.mouse.click(VIEW.width / 2 + size / 2, VIEW.height / 2 + size / 2);
  const recipes = page.getByRole('group', { name: 'Recipe' }).getByRole('button');
  await expect(recipes).toHaveCount(4);
  for (const text of ['Normal', 'Largest']) {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: text, exact: true }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    for (const recipe of await recipes.all())
      expect(
        await recipe.evaluate((button) => button.scrollWidth - button.clientWidth),
        `${await recipe.textContent()} at ${text}`,
      ).toBeLessThanOrEqual(0);
  }
});
