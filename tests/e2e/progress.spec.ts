import { expect, test } from '@playwright/test';
import {
  changedBox,
  leaveWorld,
  nextFrames,
  openGame,
  photo,
  reload,
  START,
  TILE,
} from './helpers';
import { FINISHED, prepare, stage4 } from './savedGame';

test('a new player sees what is locked, why, and what to do next', async ({ page }) => {
  const problems = await openGame(page);
  const next = page.getByRole('note', { name: 'Next step' });
  const status = page.getByRole('status');
  await expect(next).toContainText('Place an Extractor on Iron Ore, about 20 tiles north');

  // By mouse and by key, before the pointer is even over the world.
  await page.getByRole('button', { name: /Splitter/ }).click();
  await expect(status).toHaveText('✕ Opens when the Engine completes stage 1, Ignition');
  await page.keyboard.press('e');
  await expect(status).toHaveText('✕ Opens when the Engine completes stage 4, Iron Will');
  await page.keyboard.press('8');
  await expect(status).toContainText('Opens with the technology Storage');

  // A line across another needs a junction, which is not open either.
  await page.keyboard.press('1');
  const size = TILE * START.zoom;
  const tile = (x: number, y: number) =>
    [640 + (x - START.x + 0.5) * size, 360 + (y - START.y + 0.5) * size] as const;
  await page.mouse.move(...tile(140, 116));
  await page.mouse.down();
  await page.mouse.move(...tile(140, 120));
  await page.mouse.up();
  await nextFrames(page);
  await page.mouse.move(...tile(138, 118));
  await page.mouse.down();
  await page.mouse.move(...tile(142, 118));
  await expect(status).toContainText('✕ Junction needed here. Opens when');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.keyboard.press('Escape');

  // The guide follows what is built.
  await page.keyboard.press('2');
  await page.mouse.click(...tile(130, 109));
  await expect(next).toContainText('Build a Furnace');
  expect(problems).toEqual([]);
});

test('credit from before there were Labs pays for a technology, also in a pause, and it stays known', async ({
  context,
}) => {
  await prepare(context, [stage4(100, 'auto-1')]);
  const page = await context.newPage();
  const problems = await openGame(page);
  await page.getByRole('button', { name: 'Pause' }).click();
  const tree = page.getByRole('region', { name: 'Research' });
  const tile = (name: string) => tree.getByRole('button', { name: new RegExp(`^${name}`) });
  const choose = async (name: string) => {
    await tile(name).click();
    await tree.getByRole('button', { name: `Research ${name}` }).click();
  };
  await page.getByRole('button', { name: 'Research', exact: true }).click();
  await expect(tree).toContainText('240 sets are already paid for');
  await tile('Cast Cogs').click();
  await expect(tree.getByRole('button', { name: 'Research Cast Cogs' })).toBeDisabled();
  for (const [name, left] of [
    ['Hotter Fires', 180],
    ['Cast Cogs', 120],
    ['Slow Burning', 60],
  ] as const) {
    await choose(name);
    await expect(tile(name)).toContainText('Known');
    await expect(tree).toContainText(`${left} sets are already paid for`);
  }
  // Not enough for all of it. The rest is for a Lab to find out.
  await choose('Tighter Gears');
  await expect(tile('Tighter Gears')).toContainText('In research: 60 / 80');
  await expect(tree).not.toContainText('already paid for');
  await page.keyboard.press('Escape');
  await expect(tree).toHaveCount(0);
  await reload(page);
  await page.getByRole('button', { name: 'Research 75%' }).click();
  await expect(tile('Hotter Fires')).toContainText('Known');
  expect(problems).toEqual([]);
});

test('settings work at once and survive a reload', async ({ page }) => {
  const problems = await openGame(page);
  const next = page.getByRole('note', { name: 'Next step' });
  const settings = page.getByRole('button', { name: 'Settings' });
  const heightOf = async () => (await page.locator('header').boundingBox())?.height ?? 0;
  const normal = await heightOf();
  await settings.click();
  await page.getByRole('button', { name: 'Largest' }).click();
  expect(await heightOf()).toBeCloseTo(normal * 1.3, 0);
  await page.getByRole('checkbox', { name: /Name the next step/ }).uncheck();
  await expect(next).toHaveCount(0);
  await page.getByRole('checkbox', { name: /Calmer effects/ }).check();
  await page.getByRole('slider', { name: 'Camera speed' }).fill('200');

  await reload(page);
  await expect(page.locator('#world canvas')).toBeVisible();
  await expect.poll(heightOf).toBeCloseTo(normal * 1.3, 0);
  await expect(next).toHaveCount(0);
  await settings.click();
  await expect(page.getByRole('checkbox', { name: /Calmer effects/ })).toBeChecked();
  await expect(page.getByRole('slider', { name: 'Camera speed' })).toHaveValue('200');

  // The keys still work after a click on a control.
  await page.getByRole('checkbox', { name: /Calmer effects/ }).click();
  await settings.click();
  await leaveWorld(page);
  const before = await photo(page);
  await page.keyboard.down('d');
  await nextFrames(page);
  await page.keyboard.up('d');
  expect(await changedBox(page, before, await photo(page))).not.toBeNull();
  expect(problems).toEqual([]);
});

test('a finished game says so', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1', FINISHED)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  await expect(page.getByRole('button', { name: 'The Engine', exact: true })).toContainText(
    'not satisfied',
  );
  await expect(page.getByRole('button', { name: /Deep Extractor/ })).toBeVisible();
  await expect(page.getByTestId('power-normal')).toContainText(/Power \d+/);
  await expect(page.getByTestId('power-infernal')).toContainText(/Infernal \d+/);

  // Even on a small screen with large text, nothing at the top is cut off or squeezed.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Largest' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  for (const bar of [page.locator('header'), page.getByRole('region', { name: /stock/ })]) {
    const squeezed = await bar.evaluate((element) => {
      const { bottom, right } = element.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(element).fontSize) * 2;
      return [...element.querySelectorAll('span, button, h1')]
        .filter((part) => {
          const box = part.getBoundingClientRect();
          return box.bottom > bottom || box.right > right || box.height > line * 1.3;
        })
        .map((part) => part.textContent);
    });
    expect(squeezed).toEqual([]);
  }
  expect(problems).toEqual([]);
});

test('the build bar fits every window, and the Demonsmith covers nothing', async ({ context }) => {
  await prepare(context, [stage4(100, 'auto-1', FINISHED)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  const smith = page.locator('.smith');
  const footer = page.locator('footer');
  const tools = footer.getByRole('button');
  for (const [width, height, isThere] of [
    [1920, 1080, true],
    [1280, 720, true],
    [1100, 700, false],
    [1024, 640, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(smith).toBeVisible({ visible: isThere });
    const boxes = await tools.evaluateAll((all) =>
      all.map((tool) => tool.getBoundingClientRect().toJSON() as DOMRect),
    );
    const edge = isThere ? await smith.evaluate((him) => him.getBoundingClientRect().x) : width;
    expect(boxes).toHaveLength(21);
    // One row.
    expect(new Set(boxes.map(({ y }) => Math.round(y))).size).toBe(1);
    expect(Math.max(...boxes.map(({ right }) => right))).toBeLessThanOrEqual(edge);
    expect(Math.max(...boxes.map(({ bottom }) => bottom))).toBeLessThanOrEqual(height);
  }
  // Without room for the names the tools still have them.
  await tools.filter({ hasText: 'Furnace' }).first().click();
  await expect(footer.getByRole('button', { name: '3 Furnace' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Demonsmith/ }).uncheck();
  await expect(smith).toHaveCount(0);
  await expect(page.getByRole('note', { name: 'Next step' })).toBeVisible();
  expect(problems).toEqual([]);
});
