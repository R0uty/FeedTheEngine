import type { BrowserContext, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import { GATE, STARTER_KIT } from '../../src/data/journey';
import { BallCamera } from '../../src/game/ballCamera';
import { toScreen, type BallView } from '../../src/game/render/projection';
import { startView } from '../../src/game/startView';
import { parseSave } from '../../src/saves/saveGame';
import { TILE_SIZE } from '../../src/shared/grid';
import { Simulation } from '../../src/simulation/simulation';
import { editState } from '../unit/factory';
import { gateAt, place, REACH } from '../unit/gateSite';
import { calmly, pause } from './graphics';
import { leaveWorld, openGame, VIEW } from './helpers';
import { prepare, stage4 } from './savedGame';

/** A small factory on a belt. The line where the belt meets itself runs through it. */
export const BELT = readFileSync('tests/fixtures/save-v12.json', 'utf8');

/** Opens it as a player does, and stops it. */
export async function openBelt(
  context: BrowserContext,
  text = BELT,
): Promise<{ page: Page; problems: string[] }> {
  await calmly(context);
  await prepare(context, [stage4(100, 'manual-belt', text)]);
  const page = await context.newPage();
  const problems = await openGame(page);
  await pause(page);
  await leaveWorld(page);
  return { page, problems };
}

/** The same factory with so many ticks left until its planet is gone, as if the journey had begun there. */
export function leavingBelt(countdown: number): Simulation {
  const first = editState(new Simulation(parseSave(BELT).state), (state) => {
    const { journey, landing, planets } = state;
    if (!journey || !landing) throw new Error('No journey');
    Object.assign(journey, { place: 0, left: null });
    for (const planet of journey.system.planets) planet.isGone = false;
    // A Gate only stands on corrupted ground.
    planets.home.corruption = [
      { x: 2 * landing.x, y: 2 * landing.y, reach: REACH * PARTS_PER_TILE },
    ];
    for (const building of planets.home.buildings) {
      if (building.type === 'engine') Object.assign(building, { from: 0, until: 6, stage: 6 });
      if (building.type === 'core') building.stock = { ...building.stock, ...GATE.cost };
    }
  });
  const { x, y } = first.state.landing ?? { x: 0, y: 0 };
  const isPlaced = Array.from({ length: 30 * 30 }, (_, i) => i).some(
    (i) => place(first, gateAt(x + 4 + (i % 30), y - 15 + Math.floor(i / 30))).ok,
  );
  if (!isPlaced) throw new Error('No room for a Gate');
  return editState(first, ({ journey, planets }) => {
    if (journey) journey.countdown = countdown;
    for (const building of planets.home.buildings)
      if (building.type === 'gate')
        Object.assign(building, { built: { ...GATE.cost }, kit: { ...STARTER_KIT } });
  });
}

/** A camera that shows what the game shows at first. It has to be moved as the game is. */
export function firstCamera(): BallCamera {
  const world = new Simulation(parseSave(BELT).state).planet('home')?.world;
  if (!world) throw new Error('No home');
  const camera = new BallCamera(startView(world));
  camera.resize(VIEW.width, VIEW.height);
  return camera;
}

/** Where the corners of a tile are on the screen. */
export function boxOf(view: BallView, x: number, y: number) {
  const corners = [0, 1].flatMap((right) =>
    [0, 1].map((down) => toScreen(view, (x + right) * TILE_SIZE, (y + down) * TILE_SIZE)),
  );
  const [xs, ys] = [corners.map((at) => at?.x ?? NaN), corners.map((at) => at?.y ?? NaN)];
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}
