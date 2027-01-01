import { expect, test, type Page } from '@playwright/test';
import { pretendCard } from './graphics';
import {
  changedBox,
  leaveWorld,
  nextFrames,
  openGame,
  photo,
  TILE,
  VIEW,
  moveToOpenGround,
  OPEN_GROUND,
  START,
} from './helpers';

// These look at the ground in every corner, also where the Demonsmith would cover it.
test.beforeEach(({ context }) =>
  context.addInitScript(() => {
    if (location.protocol.startsWith('http'))
      localStorage.setItem('settings', JSON.stringify({ smith: false }));
  }),
);

/** Ash drifts through the picture, except in a pause. */
async function holdStill(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
}

async function zoomTo(page: Page, zoom: number): Promise<void> {
  await page.mouse.move(640, 360);
  const steps = Math.log2(zoom / START.zoom);
  for (let i = 0; i < Math.abs(steps); i++) await page.mouse.wheel(0, steps < 0 ? 120 : -120);
  await nextFrames(page);
}

/** Checks in the rendered picture that the highlight is one tile and surrounds the pointer. */
async function expectHighlightUnderPointer(
  page: Page,
  zoom: number,
  x: number,
  y: number,
  background?: string,
) {
  if (!background) await leaveWorld(page);
  const without = background ?? (await photo(page));
  await page.mouse.move(x, y);
  const box = await changedBox(page, without, await photo(page));
  const where = `zoom ${zoom}, pointer ${x}, ${y}, highlight ${JSON.stringify(box)}`;
  if (!box) throw new Error(`No highlight at ${where}`);
  // Half a pixel of blending may be lost or gained on each side.
  expect(Math.abs(box.right - box.left - TILE * zoom), where).toBeLessThanOrEqual(1);
  expect(Math.abs(box.bottom - box.top - TILE * zoom), where).toBeLessThanOrEqual(1);
  expect(x, where).toBeGreaterThanOrEqual(box.left - 1);
  expect(x, where).toBeLessThanOrEqual(box.right);
  expect(y, where).toBeGreaterThanOrEqual(box.top - 1);
  expect(y, where).toBeLessThanOrEqual(box.bottom);
  return box;
}

for (const zoom of [0.25, 0.5, 1, 2]) {
  test(`at ${zoom}x the highlighted tile is the one under the pointer`, async ({ page }) => {
    // It takes many pictures, close to a minute's worth.
    test.setTimeout(120_000);
    const problems = await openGame(page);
    await holdStill(page);
    await zoomTo(page, zoom);
    await moveToOpenGround(page, zoom);
    await leaveWorld(page);
    const background = await photo(page);
    // The first two lie on either side of a tile corner, so an error of a pixel or two shows.
    for (const [x, y] of [
      [640, 360],
      [639, 359],
      [203, 117],
      [1111, 560],
    ] as const) {
      await expectHighlightUnderPointer(page, zoom, x, y, background);
    }

    // After moving by an amount that is not a whole tile, and after a resize.
    await page.mouse.move(700, 400);
    await page.mouse.down({ button: 'middle' });
    await page.mouse.move(663, 419, { steps: 3 });
    await page.mouse.up({ button: 'middle' });
    await expectHighlightUnderPointer(page, zoom, 500, 300);
    await page.setViewportSize({ width: 1001, height: 703 });
    await expectHighlightUnderPointer(page, zoom, 500, 300);

    // What is built lands exactly where the highlight was.
    await leaveWorld(page);
    const before = await photo(page);
    const highlight = await expectHighlightUnderPointer(page, zoom, 610, 333, before);
    await page.keyboard.press('1');
    await page.mouse.click(610, 333);
    await page.keyboard.press('Escape');
    await leaveWorld(page);
    const built = await changedBox(page, before, await photo(page));
    expect(Math.abs((built?.left ?? 0) - highlight.left)).toBeLessThanOrEqual(1);
    expect(Math.abs((built?.right ?? 0) - highlight.right)).toBeLessThanOrEqual(1);
    expect(problems).toEqual([]);
  });
}

test('the highlight is right at the edges of the map', async ({ page }) => {
  await openGame(page);
  await holdStill(page);
  await zoomTo(page, 0.25);
  // At this zoom the map is 4096 pixels wide, so a few long drags reach any corner.
  const dragTo = async (from: [number, number], to: [number, number]) => {
    for (let i = 0; i < 6; i++) {
      await page.mouse.move(...from);
      await page.mouse.down({ button: 'middle' });
      await page.mouse.move(...to);
      await page.mouse.up({ button: 'middle' });
    }
  };
  await dragTo([100, 100], [1180, 580]);
  await expectHighlightUnderPointer(page, 0.25, 100, 100);
  await dragTo([1180, 580], [100, 100]);
  await expectHighlightUnderPointer(page, 0.25, 1180, 580);
  // Beyond the last tile there is nothing to highlight.
  await leaveWorld(page);
  const without = await photo(page);
  await page.mouse.move(1250, 600);
  expect(await changedBox(page, without, await photo(page))).toBeNull();
});

test('a conveyor line of over 50 tiles with corners lands exactly as drawn', async ({ page }) => {
  const problems = await openGame(page);
  const zoom = 0.5;
  await zoomTo(page, zoom);
  await moveToOpenGround(page, zoom);
  const size = TILE * zoom;
  // The middle of the screen is the north-west corner of this tile.
  const toScreen = (tileX: number, tileY: number) =>
    [
      VIEW.width / 2 + (tileX - OPEN_GROUND + 0.5) * size,
      VIEW.height / 2 + (tileY - OPEN_GROUND + 0.5) * size,
    ] as const;

  await page.keyboard.press('1');
  const corners = [
    [92, 100],
    [112, 100],
    [112, 108],
    [94, 108],
    [94, 114],
    [102, 114],
  ] as const;
  const drag = async (
    from: readonly [number, number],
    to: readonly [number, number],
    steps: number,
  ) => {
    await page.mouse.move(...toScreen(...from));
    await page.mouse.down();
    await page.mouse.move(...toScreen(...to), { steps });
    await page.mouse.up();
    await nextFrames(page);
  };
  // Alternate between one jump and a smooth movement.
  for (let i = 0; i + 1 < corners.length; i++) {
    const [from, to] = [corners[i], corners[i + 1]];
    if (from && to) await drag(from, to, i % 2 === 0 ? 1 : 25);
  }
  await page.keyboard.press('Escape');

  // Every tile, worked out here by walking from corner to corner.
  const expected: { x: number; y: number; facing: string }[] = [];
  corners.slice(1).forEach(([x2, y2], i) => {
    const [x1, y1] = corners[i] ?? [x2, y2];
    const [dx, dy] = [Math.sign(x2 - x1), Math.sign(y2 - y1)];
    const facing = dx > 0 ? 'east' : dx < 0 ? 'west' : dy > 0 ? 'south' : 'north';
    for (let [x, y] = [x1 as number, y1 as number]; x !== x2 || y !== y2; x += dx, y += dy)
      expected.push({ x, y, facing });
  });
  expected.push({ x: 102, y: 114, facing: 'east' });
  expect(expected.length).toBeGreaterThan(50);

  for (const { x, y, facing } of expected) {
    await page.mouse.click(...toScreen(x, y));
    await expect(page.getByTestId('position')).toHaveText(`${x}, ${y}`);
    await expect(page.getByTestId('facing')).toHaveText(facing);
  }
  // Nothing beside it.
  await page.mouse.click(...toScreen(100, 101));
  await expect(page.locator('aside')).toHaveCount(0);
  expect(problems).toEqual([]);
});

/** Red, green and blue of a part of a picture, on average. */
const meanColour = (page: Page, address: string, [x, y, w, h]: [number, number, number, number]) =>
  page.evaluate(
    async ([address, x, y, w, h]) => {
      const blob = await (await fetch(address)).blob();
      const context = new OffscreenCanvas(w, h).getContext('2d');
      if (!context) throw new Error('No 2D context');
      context.drawImage(await createImageBitmap(blob), -x, -y);
      const { data } = context.getImageData(0, 0, w, h);
      return [0, 1, 2].map(
        (c) => data.reduce((sum, value, i) => (i % 4 === c ? sum + value : sum), 0) / (w * h),
      );
    },
    [address, x, y, w, h] as const,
  );

/** The same of the middle of a picture on the sprite sheets. */
const meanOfSprite = async (page: Page, name: string, inset: number): Promise<number[]> => {
  const { image, frame } = await page.evaluate(async (name) => {
    const { textures } = (await (await fetch('/assets/sprites.json')).json()) as {
      textures: {
        image: string;
        frames: { filename: string; frame: { x: number; y: number; w: number; h: number } }[];
      }[];
    };
    for (const { image, frames } of textures) {
      const found = frames.find(({ filename }) => filename === name);
      if (found) return { image, frame: found.frame };
    }
    throw new Error(`No picture named ${name}`);
  }, name);
  const { x, y, w, h } = frame;
  const part = [x + inset, y + inset, w - 2 * inset, h - 2 * inset] as [
    number,
    number,
    number,
    number,
  ];
  return meanColour(page, `/assets/${image}`, part);
};

/** The address of a photo. */
const picture = async (page: Page) => `data:image/png;base64,${await photo(page)}`;

test('light falls on what stands in the world, but not on what the tools show', async ({
  page,
}) => {
  const problems = await openGame(page);
  await holdStill(page);
  const size = TILE * START.zoom;
  const corner = (x: number, y: number) =>
    [VIEW.width / 2 + (x - START.x) * size, VIEW.height / 2 + (y - START.y) * size] as const;
  // The Core shines, and nothing else does.
  const byTheCore = corner(124, 117);
  const inTheDark = corner(146, 112);
  const inset = 4;
  /** How red the middle of a tile is, without the outline around it. */
  const red = async ([left, top]: readonly [number, number]) => {
    const side = size - 2 * inset;
    const [red = 0] = await meanColour(page, await picture(page), [
      left + inset,
      top + inset,
      side,
      side,
    ]);
    return red;
  };
  const pointAt = ([left, top]: readonly [number, number]) =>
    page.mouse.move(left + size / 2, top + size / 2);

  await leaveWorld(page);
  const ground = await red(inTheDark);
  await page.keyboard.press('1');
  await pointAt(inTheDark);
  const planned = await red(inTheDark);
  for (const [left, top] of [byTheCore, inTheDark])
    await page.mouse.click(left + size / 2, top + size / 2);
  await page.keyboard.press('Escape');
  await leaveWorld(page);
  const lit = await red(byTheCore);
  const dark = await red(inTheDark);
  const [own = 0] = await meanOfSprite(page, 'belt-1-0-0', inset / START.zoom);
  // About three quarters of the light is left where nothing shines.
  expect(dark / own).toBeLessThan(0.85);
  expect(lit / dark).toBeGreaterThan(1.15);
  // What is about to be built is drawn at 0.65 over the ground, and not darkened.
  expect(Math.abs(planned - (0.65 * own + 0.35 * ground))).toBeLessThan(1);

  await pointAt(inTheDark);
  const edge = await meanColour(page, await picture(page), [...inTheDark, size, 2]);
  // Bone, exactly as in the palette.
  [228, 220, 203].forEach((value, i) => expect(Math.abs((edge[i] ?? 0) - value)).toBeLessThan(2));
  expect(problems).toEqual([]);
});

test('explains itself when there is only the first WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
      return type === 'webgl2' ? null : original.call(this, type);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('needs WebGL 2');
});

test('keys move the camera only while held', async ({ page }) => {
  await openGame(page);
  await holdStill(page);
  await leaveWorld(page);
  const start = await photo(page);
  await page.keyboard.down('d');
  await nextFrames(page);
  await page.keyboard.up('d');
  const moved = await photo(page);
  expect(await changedBox(page, start, moved)).not.toBeNull();
  expect(await changedBox(page, moved, await photo(page))).toBeNull();
});

test('build, rotate, refuse, inspect and demolish, also while paused', async ({ page }) => {
  const problems = await openGame(page);
  await moveToOpenGround(page, START.zoom);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();

  const status = page.getByRole('status');
  await page.getByRole('button', { name: /^3 ?Furnace/ }).click();
  await page.mouse.move(700, 400);
  await page.keyboard.press('r');
  await page.mouse.click(700, 400);
  await expect(status).toContainText('Something is already here');

  await page.getByRole('button', { name: /^2 ?Extractor/ }).click();
  await page.mouse.move(400, 300);
  await expect(status).toContainText('such as iron ore, the light grey rocks');

  await page.keyboard.press('Escape');
  await page.mouse.click(700, 400);
  const inspector = page.getByRole('complementary', { name: 'Selected building' });
  await expect(inspector).toContainText('Furnace');
  await expect(inspector.getByTestId('facing')).toHaveText('south');

  await page.keyboard.press('x');
  await page.mouse.click(700, 400);
  await expect(inspector).toHaveCount(0);

  // Clicking the HUD builds nothing under it, and Space still toggles pause only once.
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('on a flat map, buildings stay as they are painted', async ({ page }) => {
  await pretendCard(page);
  const problems = await openGame(page);
  await holdStill(page);
  await leaveWorld(page);
  const before = await photo(page);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Raised buildings/ }).uncheck();
  await page.getByRole('button', { name: 'Settings' }).click();
  await leaveWorld(page);
  await page.waitForTimeout(400);
  expect(await photo(page)).toBe(before);
  expect(problems).toEqual([]);
});
