import { expect, test, type Page } from '@playwright/test';
import { BUILDINGS } from '../../src/data/buildings';
import { buildingsIn } from '../../src/ui/manualText';
import { continueGame, openGame, openMenu, openRound } from './helpers';
import { openBelt } from './savedBelt';
import { prepare, stage4 } from './savedGame';

const manual = (page: Page) => page.getByRole('region', { name: 'Manual' });
const article = (page: Page) => manual(page).getByRole('article');
const contents = (page: Page) => manual(page).getByRole('navigation', { name: 'Contents' });
const scrolled = (page: Page) => article(page).evaluate((element) => element.scrollTop);

test('the menu opens the manual, which has a page with a picture for every tool', async ({
  page,
}) => {
  const problems = await openMenu(page);
  await page.getByRole('button', { name: /^Manual/ }).click();
  await expect(article(page)).toContainText('Feed the Engine');
  for (const type of buildingsIn('journey')) {
    const { name } = BUILDINGS[type];
    // The key follows the name.
    await contents(page)
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .click();
    await expect(article(page).getByRole('heading', { level: 3 })).toHaveText(name);
    await expect(article(page).locator('[data-picture]').first()).toBeVisible();
  }
  await contents(page)
    .getByRole('button', { name: /^Demolish/ })
    .click();
  await expect(article(page)).toContainText('The Core gets back');
  await contents(page).getByRole('button', { name: 'Where to land' }).click();
  await expect(article(page)).toContainText('Choose for me');
  await contents(page).getByRole('button', { name: 'Leaving a planet' }).click();
  await expect(article(page)).toContainText('starter kit');
  await contents(page).getByRole('button', { name: 'Stages of the Engine' }).click();
  // Names in the text lead to their pages.
  await article(page).getByRole('button', { name: 'Assembler' }).click();
  await expect(article(page).getByRole('heading', { level: 3 })).toHaveText('Assembler');
  await manual(page).getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('the keyboard alone opens, scrolls and closes the manual in the menu', async ({ page }) => {
  await openMenu(page);
  const item = page.getByRole('button', { name: /^Manual/ });
  await item.focus();
  await page.keyboard.press('Enter');
  await expect(article(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
  // A link goes away with its page. The next page can be scrolled at once.
  await contents(page).getByRole('button', { name: 'Stages of the Engine' }).press('Enter');
  await article(page).getByRole('button', { name: 'Assembler' }).press('Enter');
  await expect(article(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(manual(page)).toHaveCount(0);
  await expect(item).toBeFocused();
});

test('in a game, Esc closes the manual and leaves the tool in hand', async ({ page }) => {
  const problems = await openGame(page);
  const conveyor = page.getByRole('group', { name: 'logistics' }).getByRole('button', {
    name: /Conveyor/,
  });
  await page.keyboard.press('1');
  await expect(conveyor).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('F1');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => scrolled(page)).toBeGreaterThan(0);
  await contents(page)
    .getByRole('button', { name: /^Assembler/ })
    .click();
  await expect(article(page)).toContainText('Not open yet');
  await contents(page)
    .getByRole('button', { name: /^Furnace/ })
    .click();
  await expect(article(page)).not.toContainText('Not open yet');
  await page.keyboard.press('Escape');
  await expect(manual(page)).toHaveCount(0);
  await expect(conveyor).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(conveyor).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Manual' }).click();
  await manual(page).getByRole('button', { name: 'Close' }).click();
  await expect(manual(page)).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the manual of a game tells of the planet that it is played on', async ({ browser, page }) => {
  await openRound(page);
  await page.keyboard.press('F1');
  await expect(article(page)).toContainText('A round planet is seen as a whole');
  await expect(article(page)).not.toContainText('Page Up');
  await contents(page).getByRole('button', { name: 'Leaving a planet' }).click();
  await expect(article(page)).toContainText('2 where these have 4');

  const ball = (await openBelt(await browser.newContext())).page;
  await ball.keyboard.press('F1');
  await expect(article(ball)).toContainText('Page Up');
  await contents(ball).getByRole('button', { name: 'Leaving a planet' }).click();
  await expect(article(ball)).not.toContainText('older game');
});

test('the manual fits in a small window with the largest text', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1')]);
  const page = await context.newPage();
  await openMenu(page);
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Largest' }).click();
  await page.getByRole('button', { name: 'Back' }).click();

  const fits = async (...pages: RegExp[]) => {
    await expect(manual(page)).toBeInViewport({ ratio: 1 });
    for (const name of pages) {
      await contents(page).getByRole('button', { name }).click();
      await expect(article(page).getByRole('heading', { name }).first()).toBeVisible();
      // Nothing is cut off at the side.
      expect(await article(page).evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
    }
  };
  await page.getByRole('button', { name: /^Manual/ }).click();
  await fits(/^Where to land/, /^Soul Forge/);
  await page.keyboard.press('Escape');
  await continueGame(page);
  await page.keyboard.press('F1');
  await fits(/^Soul Forge/);
  const bar = await page.locator('footer').boundingBox();
  const frame = await manual(page).boundingBox();
  if (!bar || !frame) throw new Error('Not on the screen');
  expect(frame.y + frame.height).toBeLessThanOrEqual(bar.y);
});
