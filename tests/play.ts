import { ViewedPlanet } from '../src/app/viewedPlanet';
import { BUILDINGS } from '../src/data/buildings';
import { ENGINE_STAGES } from '../src/data/engine';
import { Tools } from '../src/game/tools';
import type { Rotation, Tile } from '../src/shared/building';
import type { ToolModel } from '../src/shared/tools';
import { FIFTH } from '../src/simulation/guide';
import type { Simulation } from '../src/simulation/simulation';
import { PLAYTHROUGH, type Action, type Chapter } from './playthrough';
import { leaveFor } from './unit/factory';

export const TICKS_PER_MINUTE = 1200;

/** What stands still, and what the Core holds: for whoever asks why a game does not go on. */
export function whatIsStuck(simulation: Simulation): string[] {
  const stuck = simulation.state.planets.home.buildings
    .map(({ id, type, x, y }) => ({ type, x, y, ...(simulation.inspect(id) ?? {}) }))
    .filter(
      (b) => 'status' in b && !['working', 'moving', 'empty', 'waiting'].includes(String(b.status)),
    )
    .map((b) => `${b.type} ${b.x},${b.y} ${'status' in b ? b.status : ''}`);
  return [...stuck, JSON.stringify(simulation.stock)];
}

/**
 * Uses the same tools as the mouse, and waits like a player until the Core can pay. `pause` is how
 * many ticks each press of the mouse takes: a slow hand leaves half-built lines running. Ends when
 * `last` stages are complete.
 */
export function play(
  simulation: Simulation,
  report: (text: string) => void,
  chapters: readonly Chapter[] = PLAYTHROUGH,
  pause = 0,
  last = ENGINE_STAGES.length,
) {
  let model: Pick<ToolModel, 'mode' | 'building' | 'problem' | 'cost'> = {
    mode: 'select',
    building: null,
    problem: null,
    cost: [],
  };
  const viewed: ViewedPlanet = new ViewedPlanet(simulation, () => {
    tools.leave();
  });
  const tools: Tools = new Tools(viewed, (next) => (model = next));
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
  const waitUntil = (done: () => boolean, what: () => string, limit = 75 * TICKS_PER_MINUTE) => {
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
    for (let i = 0; i < pause; i++) simulation.tick();
  };
  const choose = (what: Parameters<Tools['chooseBuilding']>[0]) => {
    if (read().building !== what) tools.chooseBuilding(what);
  };

  const select = ([x, y]: readonly [number, number]) => {
    while (read().mode !== 'select') tools.cancel();
    tools.hover({ x, y });
    tools.press();
    tools.release();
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
    } else if (action.do === 'research') {
      const { technology } = action;
      waitUntil(
        () => simulation.state.research.chosen === null,
        () => `the research: ${JSON.stringify(simulation.state.research)}`,
      );
      simulation.enqueue({ type: 'research', technologyId: technology }, (result) => {
        if (!result.ok) throw new Error(`Cannot choose ${technology}: ${result.reason}`);
      });
      simulation.applyCommands();
    } else if (action.do === 'look') {
      viewed.show(action.planet);
    } else if (action.do === 'land') {
      select(action.at);
      const id = tools.selected?.id ?? -1;
      const landing = () => {
        const pad = simulation.inspect(id);
        return pad?.kind === 'pad' ? pad.landing : null;
      };
      waitUntil(
        () => landing() === 'ready',
        () => `the landing: ${landing()} ${JSON.stringify(simulation.stock)}`,
      );
      tools.land();
      simulation.applyCommands();
    } else if (action.do === 'depart') {
      select(action.gate);
      const gate = tools.selected?.id ?? -1;
      const cargo = () => {
        const inspection = simulation.inspect(gate);
        return inspection?.kind === 'gate' ? inspection.count : 0;
      };
      waitUntil(
        () => cargo() >= action.cargo,
        () => `the cargo: ${JSON.stringify(simulation.inspect(gate))}`,
      );
      const { x, y } = simulation.world.engineSite;
      select([x, y]);
      const problem = () => simulation.departure.problem;
      waitUntil(
        () => !problem(),
        () => `the way out: ${problem()} ${JSON.stringify(simulation.stock)}`,
      );
      tools.overload();
      waitUntil(
        () => simulation.isLeaving,
        () => 'the end of the countdown',
      );
      leaveFor(simulation, 1);
      tools.leave();
    } else {
      select(action.at);
      tools.setSelectedRecipe(action.recipeId);
      simulation.applyCommands();
    }
  };

  for (const { name, stage, low, actions } of chapters) {
    waitUntil(
      () => simulation.engineProgress.stage >= stage,
      () => `stage ${stage}: ${JSON.stringify(simulation.engineProgress)}`,
    );
    if (low)
      waitUntil(
        () => {
          tools.hover({ x: low[0], y: low[1] });
          const field = tools.pointedField;
          return field !== null && FIFTH * field.left < field.holds;
        },
        () => `the field at ${low.join(', ')} to run low`,
      );
    actions.forEach(act);
    const minutes = (simulation.state.tick / TICKS_PER_MINUTE).toFixed(1);
    report(`${name}: built after ${minutes} minutes`);
  }
  waitUntil(
    () => simulation.engineProgress.stage === last,
    () => `the end of stage ${last}: ${JSON.stringify(simulation.engineProgress)}`,
  );
  report(
    `Stage ${last} is complete after ${(simulation.state.tick / TICKS_PER_MINUTE).toFixed(1)} minutes`,
  );
}
