import { expect, test, type Locator, type Page } from '@playwright/test';
import { BUILDINGS } from '../../src/data/buildings';
import { ENGINE_STAGES } from '../../src/data/engine';
import { GATE } from '../../src/data/journey';
import { PLANETS } from '../../src/data/planets';
import { TECHNOLOGIES } from '../../src/data/technologies';
import { startView } from '../../src/game/startView';
import { serializeSave } from '../../src/saves/saveGame';
import {
  BUILD_KEYS,
  BUILDABLE_TYPES,
  type BuildableType,
  type Rotation,
} from '../../src/shared/building';
import { systemAround } from '../../src/world/system';
import { FIFTH } from '../../src/simulation/guide';
import { Simulation } from '../../src/simulation/simulation';
import { play } from '../play';
import { arriveOnRound } from '../unit/factory';
import {
  BARROW,
  CREDIT,
  TO_DOMINION,
  TO_RESONANCE,
  THROUGH_THE_GATE,
  TO_SOULSTEEL,
  TO_THE_GATE,
  TO_THE_SECOND_MOUTH,
  type Action,
  type Chapter,
} from '../playthrough';
import {
  dragWorld,
  landOn,
  nextFrames,
  openGame,
  RIME_START,
  START,
  TILE,
  untilRunning,
} from './helpers';
import { DOMINION, prepare, RESONANCE, SOULSTEEL, stage4 } from './savedGame';

const SEED = 1;
/** The second planet of the journey. */
const NEXT = systemAround(SEED, 'cinder').planets[1];
/**
 * On a busy computer the game falls behind its 4x speed, down to 1x. These end only what hangs: parts
 * that were still being fed have taken 30 minutes in all, and more than 15 for one wait.
 */
const WAIT_MS = 30 * 60_000;
const PART_MS = 75 * 60_000;

interface View {
  width: number;
  height: number;
  centre: { x: number; y: number };
  /** What the game shows at first, if that is not what it is on the square map. */
  start?: { x: number; y: number };
  /** The middle of the view on Rime. */
  rime?: { x: number; y: number };
  /** Moves the view to wherever something is to be done, for factories that do not fit into it. */
  follows?: true;
}

const toNumber = (text: string) => Number(text.replaceAll(',', ''));

/**
 * The numbers at each # in a text of the interface, which has a moment to appear. Without them,
 * waiting is no use. Another number can follow without a space, as in "1,00046 Cog".
 */
async function readNumbers(where: Locator, form: string): Promise<number[]> {
  const pattern = new RegExp(form.replaceAll('#', String.raw`(\d{1,3}(?:,\d{3})*)`));
  let numbers: number[] = [];
  await expect(async () => {
    const text = (await where.textContent({ timeout: 1000 })) ?? '';
    const found = pattern.exec(text);
    expect(found, `${pattern} in "${text}"`).not.toBeNull();
    numbers = found?.slice(1).map(toNumber) ?? [];
  }).toPass({ timeout: 10_000 });
  return numbers;
}

/** Plays chapters at 4x speed. Afterwards `finished` stands on the Engine's panel. */
async function playWithMouse(
  page: Page,
  chapters: readonly Chapter[],
  view: View,
  finished: string,
) {
  const problems = await openGame(page);
  let { centre } = view;
  await page.setViewportSize(view);
  await page.getByRole('button', { name: '4x' }).click();

  // Show the whole area at once.
  const size = TILE * 0.25;
  const showAll = async (start: { x: number; y: number }) => {
    await page.mouse.move(view.width / 2, view.height / 2);
    await page.mouse.wheel(0, 120);
    await dragWorld(page, (start.x - centre.x) * size, (start.y - centre.y) * size);
  };
  await showAll(view.start ?? START);
  const moveTo = async (x: number, y: number) => {
    await page.mouse.move(
      view.width / 2 + (x + 0.5 - centre.x) * size,
      view.height / 2 + (y + 0.5 - centre.y) * size,
    );
  };

  const [header, footer] = [
    await page.locator('header').boundingBox(),
    await page.locator('footer').boundingBox(),
  ];
  // Between the bars, and beside the inspector.
  const free = {
    left: TILE,
    right: view.width - 5 * TILE,
    top: (header?.height ?? 0) + TILE,
    bottom: (footer?.y ?? view.height) - TILE,
  };
  /** Moves the view if one of the tiles is out of reach. */
  const follow = async (...tiles: (readonly [number, number])[]) => {
    if (!view.follows || tiles.length === 0) return;
    const [xs, ys] = [tiles.map(([x]) => x), tiles.map(([, y]) => y)];
    const side = (all: number[], centre: number, length: number, from: number, to: number) => {
      const at = (tile: number) => length / 2 + (tile + 0.5 - centre) * size;
      const [first, last] = [at(Math.min(...all)), at(Math.max(...all))];
      if (first >= from && last <= to) return 0;
      return Math.round(((first + last) / 2 - (from + to) / 2) / size);
    };
    const dx = side(xs, centre.x, view.width, free.left, free.right);
    const dy = side(ys, centre.y, view.height, free.top, free.bottom);
    if (dx === 0 && dy === 0) return;
    await dragWorld(page, -dx * size, -dy * size);
    centre = { x: centre.x + dx, y: centre.y + dy };
  };

  const isOverWorld = ([x, y]: readonly [number, number]) =>
    page.evaluate(([left, top]) => !!document.elementFromPoint(left, top)?.closest('#world'), [
      view.width / 2 + (x + 0.5 - centre.x) * size,
      view.height / 2 + (y + 0.5 - centre.y) * size,
    ] as const);
  const status = page.getByRole('status');
  let tool: BuildableType | null = null;
  let rotation: Rotation = 0;
  const choose = async (what: BuildableType) => {
    if (tool !== what)
      await page.keyboard.press(BUILD_KEYS[BUILDABLE_TYPES.indexOf(what)]?.toLowerCase() ?? '');
    tool = what;
  };
  /** Drags, or tries again a little later while the Core cannot pay. */
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    for (;;) {
      await moveTo(...from);
      // Under a panel, the press would do nothing, and nobody would notice before it is missed.
      expect(await isOverWorld(from), `${from} is in the open`).toBe(true);
      await page.mouse.down();
      await moveTo(...to);
      await page.waitForTimeout(60);
      const text = (await status.textContent()) ?? '';
      if (!text.startsWith('✕')) break;
      expect(text, `${tool} from ${from} to ${to}`).toContain('The Core does not hold enough');
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await page.waitForTimeout(500);
    }
    await page.mouse.up();
    await page.waitForTimeout(60);
  };

  const putAway = async () => {
    await page.keyboard.press('Escape');
    tool = null;
  };
  const select = async (tile: readonly [number, number]) => {
    await putAway();
    await follow(tile);
    await drag(tile, tile);
  };
  const untilLow = async (tile: readonly [number, number]) => {
    await putAway();
    await follow(tile);
    await moveTo(...tile);
    const share = async () => {
      const [left = NaN, holds = NaN] = await readNumbers(status, ': # of #');
      return left / holds;
    };
    await expect.poll(share, { timeout: WAIT_MS, intervals: [500] }).toBeLessThan(1 / FIFTH);
  };

  const act = async (action: Action) => {
    if (action.do === 'draw') {
      await follow(...action.points);
      await choose('conveyor');
      for (const [i, to] of action.points.entries()) {
        const from = action.points[i - 1];
        if (from) await drag(from, to);
      }
    } else if (action.do === 'place') {
      await follow(action.at);
      await choose(action.what);
      for (; rotation !== action.rotation; rotation = ((rotation + 1) % 4) as Rotation)
        await page.keyboard.press('r');
      const offset = Math.floor((BUILDINGS[action.what].size - 1) / 2);
      const tile = [action.at[0] + offset, action.at[1] + offset] as const;
      await drag(tile, tile);
    } else if (action.do === 'research') {
      const research = page.getByRole('button', { name: /^Research( \d+%)?$/ });
      // Without a number once the Labs have finished what was chosen before.
      await expect(research).toHaveText('Research', { timeout: 10 * 60_000 });
      await research.click();
      const { name } = TECHNOLOGIES[action.technology];
      const tree = page.getByRole('region', { name: 'Research' });
      await tree.getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await tree.getByRole('button', { name: `Research ${name}` }).click();
      // At work on it, or credit has paid for all of it.
      await expect(tree.getByTestId('technology-state')).toHaveText(/In research|Known/);
      await tree.getByRole('button', { name: 'Close' }).click();
    } else if (action.do === 'look') {
      await page.keyboard.press('m');
      await expect(page.getByRole('button', { name: PLANETS[action.planet].name })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      if (action.planet === 'home') ({ centre } = view);
      else centre = view.rime ?? centre;
      await nextFrames(page);
    } else if (action.do === 'depart') {
      await select(action.gate);
      const inspector = page.getByLabel('Selected building');
      const gate = inspector.getByTestId('building-status');
      await expect(gate).toHaveText(/^(Not built up|Built|Full)/);
      await expect(gate).toHaveText(/^(Built|Full)/, { timeout: WAIT_MS });
      const cargo = async () => {
        const [count = NaN, room] = await readNumbers(inspector, 'Cargo# / #');
        expect(room, 'what the Gate has room for').toBe(GATE.cargo);
        return count;
      };
      await expect
        .poll(cargo, { timeout: WAIT_MS, intervals: [1000] })
        .toBeGreaterThanOrEqual(action.cargo);
      // The Engine is in the middle of every planet.
      await select([128, 128]);
      await page.getByRole('button', { name: 'Overload the Engine' }).click({ timeout: 300_000 });
      const question = page.getByRole('button', { name: /The planet will not remain/ });
      await expect(question).not.toHaveAttribute('aria-disabled');
      await question.click();
      await expect(page.getByTestId('countdown')).toBeVisible();
      log('the Engine is overloaded');

      // The planet breaks up, and the next one opens on a new page: at normal speed, nothing in hand.
      const next = page.getByRole('main', { name: 'Next planet' });
      await expect(next).toBeVisible({ timeout: 120_000 });
      await landOn(page, NEXT?.name ?? '');
      await expect(page.getByTestId('place')).toHaveText(NEXT?.name ?? '');
      await untilRunning(page);
      await expect(page.getByRole('region', { name: 'Departure report' })).toBeVisible();
      await page.screenshot({ path: 'test-results/playthrough-second.png' });
    } else if (action.do === 'land') {
      await page.keyboard.press('Escape');
      tool = null;
      await drag(action.at, action.at);
      await page.getByRole('button', { name: 'Land on Rime' }).click({ timeout: 300_000 });
      await expect(page.getByRole('button', { name: 'Rime', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      centre = view.rime ?? centre;
      await showAll(RIME_START);
    } else {
      await select(action.at);
      await page.getByRole('button', { name: action.name }).click();
    }
  };

  const engine = page.getByRole('button', { name: 'The Engine', exact: true });
  const started = Date.now();
  const log = (text: string) => {
    console.log(`${((Date.now() - started) / 1000).toFixed(0)} s: ${text}`);
  };
  for (const { name, stage, low, actions } of chapters) {
    // Chapters start at a stage or later.
    const later = [...ENGINE_STAGES.slice(stage).map((entry) => entry.name), 'not satisfied'];
    await expect(engine).toContainText(new RegExp(later.join('|')), { timeout: WAIT_MS });
    if (low) await untilLow(low);
    for (const action of actions) await act(action);
    log(`${name}: built`);
    await page.screenshot({ path: `test-results/playthrough-${name.replaceAll(' ', '-')}.png` });
  }
  await expect(engine).toContainText(finished, { timeout: WAIT_MS });
  log(`${finished}: reached`);
  await page.screenshot({ path: `test-results/playthrough-end-${chapters.length}.png` });
  expect(problems).toEqual([]);
}

/** For what the inspector would otherwise lie over. */
const LARGE_VIEW: View = {
  width: 1600,
  height: 1000,
  centre: { x: 128.5, y: 127 },
  follows: true,
};

// At 4x speed this takes many minutes, so it only runs with `npm run test:playthrough`. Each
// part starts from the save that the one before would end with, so that they can run at the same time.
test('a game with the mouse, from the start to the end of stage 6 @slow', async ({ page }) => {
  test.setTimeout(PART_MS);
  await playWithMouse(page, TO_RESONANCE, LARGE_VIEW, 'Exhumation');
});

test('a game with the mouse, from stage 7 to the end of stage 9 @slow', async ({ context }) => {
  test.setTimeout(PART_MS);
  await prepare(context, [stage4(100, 'auto-1', RESONANCE)]);
  const view = { width: 1600, height: 1400, centre: { x: 145.5, y: 158 } };
  await playWithMouse(await context.newPage(), [CREDIT, ...TO_SOULSTEEL], view, 'The Binding');
});

test('a game with the mouse, from stage 10 to the end of stage 12 @slow', async ({ context }) => {
  test.setTimeout(PART_MS);
  await prepare(context, [stage4(100, 'auto-1', SOULSTEEL)]);
  const view = { width: 2300, height: 1200, centre: { x: 100, y: 130 } };
  await playWithMouse(await context.newPage(), TO_DOMINION, view, 'Landfall');
});

test('a game with the mouse, on two planets to the end of the last stage @slow', async ({
  context,
}) => {
  test.setTimeout(PART_MS);
  await prepare(context, [stage4(100, 'auto-1', DOMINION)]);
  const view = {
    width: 1600,
    height: 1000,
    centre: { x: 135, y: 138 },
    rime: { x: 120, y: 147 },
  };
  await playWithMouse(await context.newPage(), TO_THE_SECOND_MOUTH, view, 'not satisfied');
});

const newJourney = () => new Simulation({ seed: SEED, map: 'square', rules: 'journey' });
const journeyRecord = (simulation: Simulation) => ({
  ...stage4(100, 'auto-1', serializeSave(simulation.state, 0)),
  ...{ tick: simulation.state.tick, stage: simulation.engineProgress.stage, place: 0 },
});

test('a journey with the mouse, from the start until Cinder has nothing more to ask @slow', async ({
  context,
}) => {
  test.setTimeout(PART_MS);
  await prepare(context, [journeyRecord(newJourney())]);
  await playWithMouse(await context.newPage(), TO_THE_GATE, LARGE_VIEW, 'not satisfied');
});

test('a journey with the mouse, through the Gate onto the next planet @slow', async ({
  context,
}) => {
  test.setTimeout(PART_MS);
  const simulation = newJourney();
  play(simulation, () => undefined, TO_THE_GATE, 100, 6);
  await prepare(context, [journeyRecord(simulation)]);
  await playWithMouse(await context.newPage(), THROUGH_THE_GATE, LARGE_VIEW, 'Exhumation');
});

test('an older journey with the mouse, on its round second planet to the end of stage 7 @slow', async ({
  context,
}) => {
  test.setTimeout(PART_MS);
  const simulation = newJourney();
  play(simulation, () => undefined, [...TO_THE_GATE, ...THROUGH_THE_GATE], 100, 6);
  const there = new Simulation(arriveOnRound(simulation, 1));
  await prepare(context, [{ ...journeyRecord(there), place: 1 }]);
  const { x, y } = startView(there.world);
  const view = {
    ...LARGE_VIEW,
    centre: { x: 128, y: 128 },
    start: { x: x / TILE, y: y / TILE },
  };
  await playWithMouse(await context.newPage(), BARROW, view, 'Refinement');
});
