import { expect, test } from 'vitest';
import { BUILDINGS } from '../../src/data/buildings';
import { Tools } from '../../src/game/tools';
import type { Rotation, Tile } from '../../src/shared/building';
import type { ToolModel } from '../../src/shared/tools';
import { parseSave, serializeSave } from '../../src/saves/saveGame';
import { Simulation } from '../../src/simulation/simulation';
import { PLAYTHROUGH, type Action } from '../playthrough';
import { engineOf, expectAccountsToBalance, hash, SEED, ticks } from './factory';

const TICKS_PER_MINUTE = 1200;

/** Uses the same tools as the mouse, and waits like a player until the Core can pay. */
function play(simulation: Simulation, report: (text: string) => void) {
  let model: Pick<ToolModel, 'mode' | 'building' | 'problem' | 'cost'> = {
    mode: 'select',
    building: null,
    problem: null,
    cost: [],
  };
  const tools = new Tools(simulation, (next) => (model = next));
  const read = () => {
    tools.refresh();
    return model;
  };
  let rotation: Rotation = 0;
  const turnTo = (wanted: Rotation) => {
    while (rotation !== wanted) {
      tools.rotate(1);
      rotation = ((rotation + 1) % 4) as Rotation;
    }
  };
  const waitUntil = (done: () => boolean, what: () => string, limit = 20 * TICKS_PER_MINUTE) => {
    for (let i = 0; !done(); i++) {
      if (i === limit) throw new Error(`Waited in vain for ${what()}`);
      simulation.tick();
    }
  };
  const drag = (from: Tile, to: Tile) => {
    const aim = () => {
      tools.hover(from);
      tools.press();
      tools.hover(to);
      return read().problem;
    };
    waitUntil(
      () => {
        const problem = aim();
        if (problem !== 'cannot_afford') return true;
        tools.abortDrag();
        return false;
      },
      () => `the means for ${JSON.stringify([read().building, from, to, read().cost])}`,
    );
    const { problem } = read();
    if (problem) throw new Error(`${problem}: ${JSON.stringify([read().building, from, to])}`);
    tools.release();
    simulation.applyCommands();
  };
  const choose = (what: Parameters<Tools['chooseBuilding']>[0]) => {
    if (read().building !== what) tools.chooseBuilding(what);
  };

  const act = (action: Action) => {
    if (action.do === 'draw') {
      choose('conveyor');
      for (let i = 0; i + 1 < action.points.length; i++) {
        const [[x1, y1] = [0, 0], [x2, y2] = [0, 0]] = [action.points[i], action.points[i + 1]];
        drag({ x: x1, y: y1 }, { x: x2, y: y2 });
      }
    } else if (action.do === 'place') {
      choose(action.what);
      turnTo(action.rotation);
      const offset = Math.floor((BUILDINGS[action.what].size - 1) / 2);
      const tile = { x: action.at[0] + offset, y: action.at[1] + offset };
      drag(tile, tile);
    } else {
      while (read().mode !== 'select') tools.cancel();
      tools.hover({ x: action.at[0], y: action.at[1] });
      tools.press();
      tools.release();
      tools.setSelectedRecipe(action.recipeId);
      simulation.applyCommands();
    }
  };

  for (const { name, stage, actions } of PLAYTHROUGH) {
    waitUntil(
      () => engineOf(simulation).stage >= stage,
      () => `stage ${stage}: ${JSON.stringify(simulation.engineProgress)}`,
    );
    actions.forEach(act);
    const minutes = (simulation.state.tick / TICKS_PER_MINUTE).toFixed(1);
    report(`${name}: built after ${minutes} minutes`);
  }
  waitUntil(
    () => engineOf(simulation).stage === 4,
    () => `the last stage: ${JSON.stringify(simulation.engineProgress)}`,
  );
  report(`Stage 4 complete after ${(simulation.state.tick / TICKS_PER_MINUTE).toFixed(1)} minutes`);
}

test('a player gets from the starting stock to the end of stage 4', () => {
  const simulation = new Simulation(SEED);
  const log: string[] = [];
  try {
    play(simulation, (text) => log.push(text));
  } catch (error) {
    const stuck = simulation.state.buildings
      .map(({ id, type, x, y }) => ({ type, x, y, ...(simulation.inspect(id) ?? {}) }))
      .filter(
        (b) =>
          'status' in b && !['working', 'moving', 'empty', 'waiting'].includes(String(b.status)),
      )
      .map((b) => `${b.type} ${b.x},${b.y} ${'status' in b ? b.status : ''}`);
    throw new Error(
      [...log, String(error), ...stuck, JSON.stringify(simulation.stock)].join('\n'),
      {
        cause: error,
      },
    );
  }
  expectAccountsToBalance(simulation);
  // Half an hour is a fair first game.
  expect(simulation.state.tick).toBeLessThan(35 * TICKS_PER_MINUTE);
  // A factory with everything in it survives saving, and plays on in the same way.
  const { buildings } = simulation.state;
  expect(buildings.some((b) => b.type === 'splitter' && b.item)).toBe(true);
  expect(buildings.some((b) => b.type === 'generator' && b.energy > 0)).toBe(true);
  expect(buildings.some((b) => b.type === 'assembler' && b.recipeId)).toBe(true);
  const loaded = new Simulation(parseSave(serializeSave(simulation.state, 0)).state);
  expect(loaded.state).toEqual(simulation.state);
  for (let i = 0; i < 5; i++) {
    ticks(simulation, 240);
    ticks(loaded, 240);
    expect(hash(loaded)).toBe(hash(simulation));
  }

  // The factory runs on: the Engine still eats after its last stage.
  const before = engineOf(simulation).totals.steel ?? 0;
  ticks(simulation, TICKS_PER_MINUTE);
  expect(engineOf(simulation).totals.steel).toBeGreaterThan(before);
  console.info(log.join('\n'));
});
