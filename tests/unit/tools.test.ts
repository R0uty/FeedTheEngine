import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Tools } from '../../src/game/tools';
import { parseSave } from '../../src/saves/saveGame';
import type { ToolModel } from '../../src/shared/tools';
import { Simulation } from '../../src/simulation/simulation';
import { STARTING_STOCK } from '../../src/data/buildings';
import { GATE } from '../../src/data/journey';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import type { BuildableType } from '../../src/shared/building';
import { build, editState, placed, sandbox } from './factory';
import { editGate, withGate } from './gateSite';

const arrows = ['>', 'v', '<', '^'];

function setup(stage = 1) {
  return around(sandbox(stage, STARTING_STOCK));
}

/** A small factory on both sides of the line where a belt meets itself. */
const onBelt = () =>
  around(new Simulation(parseSave(readFileSync('tests/fixtures/save-v12.json', 'utf8')).state));

function around(simulation: Simulation) {
  const published: ToolModel[] = [];
  const tools = new Tools(simulation, (model) => published.push(structuredClone(model)));
  const settle = () => {
    simulation.applyCommands();
    tools.refresh();
  };
  return {
    simulation,
    tools,
    published,
    settle,
    model: () => published.at(-1),
    click: (x: number, y: number) => {
      tools.hover({ x, y });
      tools.press();
      tools.release();
      settle();
    },
    drag: (...points: [number, number][]) => {
      points.forEach(([x, y], i) => {
        tools.hover({ x, y });
        if (i === 0) tools.press();
      });
      tools.release();
      settle();
    },
    belts: () =>
      placed(simulation)
        .map(({ x, y, rotation }) => `${x},${y}${arrows[rotation]}`)
        .join(' '),
  };
}

describe('building', () => {
  test('tells how much of the ground is corrupted, for what gains from it and can stand there', () => {
    const corrupted = editState(sandbox(1, STARTING_STOCK), (state) => {
      state.planets.home.corruption = [{ x: 206, y: 206, reach: 4 * PARTS_PER_TILE }];
    });
    const { tools, model } = around(corrupted);
    const at = (type: BuildableType, x: number, y: number) => {
      if (model()?.building !== type) tools.chooseBuilding(type);
      tools.hover({ x, y });
      return model()?.corrupted;
    };
    expect(at('furnace', 103, 103)).toBe('all');
    expect(at('furnace', 106, 103)).toBe('part');
    expect(at('furnace', 90, 90)).toBe('none');
    expect(at('conveyor', 103, 103)).toBeNull();
    // Refused, and then the reason is what counts.
    expect(at('furnace', -5, 103)).toBeNull();
  });

  test('places the chosen building with the chosen rotation, once per click', () => {
    const { tools, simulation, click } = setup();
    tools.chooseBuilding('furnace');
    tools.rotate(1);
    tools.rotate(1);
    tools.rotate(-1);
    click(108, 108);
    expect(placed(simulation)).toEqual([{ id: 3, type: 'furnace', x: 108, y: 108, rotation: 1 }]);
  });

  test('rotating backwards from east faces north', () => {
    const { tools } = setup();
    tools.chooseBuilding('furnace');
    tools.hover({ x: 108, y: 108 });
    tools.rotate(-1);
    expect(tools.preview?.placements[0]?.rotation).toBe(3);
  });

  test('previews the placement and explains a problem', () => {
    const { tools, model, click } = setup();
    tools.chooseBuilding('furnace');
    click(108, 108);
    tools.hover({ x: 109, y: 108 });
    expect(tools.preview).toMatchObject({ ok: false });
    expect(model()?.problem).toBe('occupied');
    tools.hover({ x: 110, y: 108 });
    expect(tools.preview).toMatchObject({ ok: true });
    expect(model()?.problem).toBeNull();
    tools.hover(null);
    expect(tools.preview).toBeNull();
  });

  test('an impossible placement sends nothing', () => {
    const { tools, simulation, click } = setup();
    tools.chooseBuilding('extractor');
    click(108, 108);
    expect(placed(simulation)).toEqual([]);
  });

  test('choosing the same building again puts it away', () => {
    const { tools, model } = setup();
    tools.chooseBuilding('furnace');
    expect(model()).toMatchObject({ mode: 'build', building: 'furnace' });
    tools.chooseBuilding('furnace');
    expect(model()).toMatchObject({ mode: 'select', building: null });
  });
});

describe('drawing conveyors', () => {
  test('a drag draws from press to release, however sparse the pointer samples', () => {
    const { tools, drag, belts } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [103, 101]);
    expect(belts()).toBe('100,100> 101,100> 102,100> 103,100v 103,101v');
  });

  test('rotate during a drag flips the bend and keeps the rotation for later', () => {
    const { tools, belts, settle } = setup();
    tools.chooseBuilding('conveyor');
    tools.hover({ x: 100, y: 100 });
    tools.press();
    tools.hover({ x: 102, y: 101 });
    tools.rotate(1);
    tools.release();
    settle();
    expect(belts()).toBe('100,100v 100,101> 101,101> 102,101>');
    tools.hover({ x: 110, y: 110 });
    expect(tools.preview?.placements[0]?.rotation).toBe(0);
  });

  test('a drag from the end of a line turns that end into a corner', () => {
    const { tools, drag, belts } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [102, 100]);
    drag([102, 100], [102, 102]);
    expect(belts()).toBe('100,100> 101,100> 102,100v 102,101v 102,102v');
  });

  test('a drag that ends on a conveyor joins it without turning it', () => {
    const { tools, drag, belts } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [102, 100]);
    drag([101, 98], [101, 100]);
    expect(belts()).toBe('100,100> 101,100> 102,100> 101,98v 101,99v');
  });

  test('a drag straight across a conveyor crosses it with a junction', () => {
    const { tools, simulation, drag, model } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [102, 100]);
    drag([101, 98], [101, 102]);
    expect(model()?.problem).toBeNull();
    expect(simulation.buildingAt(101, 100)?.type).toBe('junction');
    // Straight through an existing junction, nothing is replaced.
    const { id } = simulation.buildingAt(101, 100) ?? {};
    drag([101, 97], [101, 103]);
    drag([99, 100], [104, 100]);
    expect(simulation.buildingAt(101, 100)?.id).toBe(id);
    expect(simulation.buildingAt(104, 100)?.rotation).toBe(0);
  });

  test('turning on a conveyor, or running against one, is refused and explained', () => {
    const { tools, drag, belts, model } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [104, 100]);
    const before = belts();
    for (const [from, to] of [
      // The corner of this line would lie on the conveyor.
      [
        { x: 102, y: 94 },
        { x: 97, y: 100 },
      ],
      [
        { x: 106, y: 100 },
        { x: 99, y: 100 },
      ],
    ] as const) {
      tools.hover(from);
      tools.press();
      tools.hover(to);
      expect(model()?.problem).toBe('crosses_conveyor');
      tools.release();
      expect(belts()).toBe(before);
    }
  });

  test('says what is missing when a crossing needs a junction that is not open yet', () => {
    const { tools, model, drag, simulation } = setup(0);
    tools.chooseBuilding('conveyor');
    drag([101, 98], [101, 102]);
    tools.hover({ x: 99, y: 100 });
    tools.press();
    tools.hover({ x: 103, y: 100 });
    expect(model()).toMatchObject({ problem: 'locked', locked: 'junction' });
    tools.release();
    simulation.applyCommands();
    expect(simulation.buildingAt(99, 100)).toBeUndefined();
    tools.chooseBuilding('furnace');
    tools.hover({ x: 110, y: 110 });
    expect(model()).toMatchObject({ problem: null, locked: null });
  });

  test('a line starts behind a splitter and ends before one', () => {
    const { tools, simulation, drag } = setup();
    tools.chooseBuilding('splitter');
    drag([105, 100]);
    tools.chooseBuilding('conveyor');
    drag([100, 100], [105, 100]);
    drag([105, 100], [110, 100]);
    expect(simulation.buildingAt(105, 100)?.type).toBe('splitter');
    expect(simulation.buildingAt(104, 100)?.type).toBe('conveyor');
    expect(simulation.buildingAt(110, 100)?.type).toBe('conveyor');
  });

  test('shows the cost, and says when the Core cannot pay', () => {
    const { tools, model } = setup(2);
    tools.chooseBuilding('extractor');
    tools.hover({ x: 130, y: 108 });
    expect(model()).toMatchObject({
      problem: null,
      cost: [
        { item: 'stone', count: 5 },
        { item: 'iron_plate', count: 10 },
      ],
    });
    tools.chooseBuilding('assembler');
    tools.hover({ x: 105, y: 100 });
    expect(model()?.problem).toBe('cannot_afford');
  });

  test('names the deposit under the pointer', () => {
    const { tools, model } = setup();
    tools.hover({ x: 148, y: 131 });
    expect(model()?.deposit).toBe('copper_ore');
    tools.hover({ x: 100, y: 100 });
    expect(model()?.deposit).toBeNull();
  });

  test('drawing along an existing line in the same direction extends it', () => {
    const { tools, drag, belts } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [101, 100]);
    drag([100, 100], [103, 100]);
    expect(belts()).toBe('100,100> 101,100> 102,100> 103,100>');
  });

  test.each(['cancel', 'abortDrag'] as const)('%s during a drag builds nothing', (action) => {
    const { tools, belts, settle, model } = setup();
    tools.chooseBuilding('conveyor');
    tools.hover({ x: 100, y: 100 });
    tools.press();
    tools.hover({ x: 105, y: 100 });
    tools[action]();
    tools.release();
    settle();
    expect(belts()).toBe('');
    expect(model()).toMatchObject({ mode: 'build', building: 'conveyor' });
  });
});

describe('on a belt', () => {
  const newIn = (simulation: Simulation, act: () => void) => {
    const known = new Set(placed(simulation).map(({ id }) => id));
    act();
    return placed(simulation).filter(({ id }) => !known.has(id));
  };

  test('a conveyor takes the shorter way over the line, in both directions', () => {
    const { simulation, tools, drag } = onBelt();
    tools.chooseBuilding('conveyor');
    const line = (from: number, to: number, y: number) =>
      newIn(simulation, () => drag([from, y], [to, y])).map(
        ({ x, rotation }) => `${x}${arrows[rotation]}`,
      );
    expect(line(382, 2, 20)).toEqual(['382>', '383>', '0>', '1>', '2>']);
    expect(line(2, 382, 21)).toEqual(['2<', '1<', '0<', '383<', '382<']);
  });

  test('one that leads out of sight is refused, however far it goes', () => {
    const { simulation, tools, drag, model } = onBelt();
    tools.chooseBuilding('conveyor');
    for (const to of [100, 193, 194, 195, 300]) {
      expect(newIn(simulation, () => drag([2, 20], [to, 20]))).toEqual([]);
      expect(model()?.problem).toBe('unseen');
    }
  });

  test('a demolish drag over the line does not go around the planet', () => {
    const { simulation, tools, drag } = onBelt();
    tools.toggleDemolish();
    const before = placed(simulation).length;
    drag([383, 26], [1, 26]);
    expect(placed(simulation)).toHaveLength(before - 3);
  });
});

describe('seen from afar', () => {
  test('says where nothing in view was ever uncovered', () => {
    const { tools, model } = setup();
    tools.setLost(true);
    expect(model()).toMatchObject({ isLost: true });
    tools.setLost(false);
    expect(model()).toMatchObject({ isLost: false });
  });

  test('tools rest, and say so', () => {
    const { simulation, tools, model, click } = setup();
    tools.chooseBuilding('furnace');
    tools.hover({ x: 108, y: 108 });
    tools.setAfar(true);
    expect(model()).toMatchObject({ isResting: true, building: 'furnace', cost: [] });
    expect(tools.preview).toBeNull();
    click(108, 108);
    expect(tools.hovered).toBeNull();
    tools.toggleDemolish();
    click(128, 128);
    tools.cancel();
    click(128, 128);
    expect(tools.selected).toBeNull();
    expect(placed(simulation)).toEqual([]);
    tools.setAfar(false);
    expect(model()).toMatchObject({ isResting: false });
    click(128, 128);
    expect(tools.selected?.type).toBe('engine');
  });

  test('a drag that began before goes on to its end', () => {
    const { tools, model, belts, settle } = setup();
    tools.chooseBuilding('conveyor');
    tools.hover({ x: 100, y: 100 });
    tools.press();
    tools.setAfar(true);
    expect(model()).toMatchObject({ isResting: false });
    tools.hover({ x: 102, y: 100 });
    tools.release();
    settle();
    expect(belts()).toBe('100,100> 101,100> 102,100>');
    expect(model()).toMatchObject({ isResting: true });
    expect(tools.preview).toBeNull();
  });

  test('once such a drag is stopped, tools rest at once', () => {
    const { tools, model, belts, settle } = setup();
    tools.chooseBuilding('conveyor');
    tools.hover({ x: 100, y: 100 });
    tools.press();
    tools.setAfar(true);
    tools.cancel();
    expect(tools.hovered).toBeNull();
    expect(model()).toMatchObject({ isResting: true });
    tools.hover({ x: 102, y: 100 });
    tools.release();
    settle();
    expect(belts()).toBe('');
  });
});

describe('selecting and demolishing', () => {
  test('a click selects a building, and empty ground clears the selection', () => {
    const { tools, model, click } = setup();
    tools.chooseBuilding('furnace');
    click(108, 108);
    tools.cancel();
    click(109, 109);
    expect(model()?.selected).toMatchObject({ id: 3, type: 'furnace' });
    click(120, 120);
    expect(model()?.selected).toBeNull();
  });

  test('demolishing removes buildings, also by dragging, and clears their selection', () => {
    const { tools, simulation, model, click, drag } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [103, 100]);
    tools.cancel();
    click(100, 100);
    tools.toggleDemolish();
    drag([100, 100], [101, 100], [102, 100]);
    expect(placed(simulation)).toHaveLength(1);
    expect(model()).toMatchObject({ mode: 'demolish', selected: null });
  });

  test('a fast demolish drag does not skip tiles', () => {
    const { tools, simulation, drag } = setup();
    tools.chooseBuilding('conveyor');
    drag([100, 100], [106, 100]);
    tools.toggleDemolish();
    drag([100, 100], [106, 100]);
    expect(placed(simulation)).toEqual([]);
  });

  test('a fast diagonal demolish drag removes only what lies under its path', () => {
    const { tools, simulation, click, drag } = setup();
    tools.chooseBuilding('conveyor');
    for (const [x, y] of [
      [100, 100],
      [103, 103],
      [106, 106],
      [106, 100],
      [100, 106],
    ] as const)
      click(x, y);
    tools.toggleDemolish();
    drag([100, 100], [106, 106]);
    expect(placed(simulation).map(({ x, y }) => [x, y])).toEqual([
      [106, 100],
      [100, 106],
    ]);
  });

  test('cancel puts the tool away first, then clears the selection', () => {
    const { tools, model, click } = setup();
    tools.chooseBuilding('furnace');
    click(108, 108);
    tools.cancel();
    click(108, 108);
    tools.toggleDemolish();
    expect(model()?.selected).not.toBeNull();
    tools.cancel();
    expect(model()).toMatchObject({ mode: 'select' });
    expect(model()?.selected).not.toBeNull();
    tools.cancel();
    expect(model()?.selected).toBeNull();
  });

  test('pick takes the type and rotation of the building under the pointer', () => {
    const { tools, click } = setup();
    tools.chooseBuilding('furnace');
    tools.rotate(1);
    click(108, 108);
    tools.rotate(1);
    tools.cancel();
    tools.pick();
    tools.hover({ x: 120, y: 120 });
    expect(tools.preview?.placements).toEqual([{ type: 'furnace', x: 120, y: 120, rotation: 1 }]);
  });

  test('publishes only when something changed', () => {
    const { tools, published } = setup();
    tools.chooseBuilding('conveyor');
    tools.hover({ x: 108, y: 108 });
    const count = published.length;
    tools.hover({ x: 109, y: 108 });
    tools.refresh();
    expect(published).toHaveLength(count);
  });

  test('the Engine can be selected, but not demolished or picked', () => {
    const { tools, simulation, model, click } = setup();
    click(127, 127);
    expect(model()?.selected).toMatchObject({ id: 1, type: 'engine' });
    tools.pick();
    expect(model()?.mode).toBe('select');
    tools.toggleDemolish();
    expect(model()?.problem).toBe('not_removable');
    click(127, 127);
    expect(simulation.buildingById(1)).toBeDefined();
    tools.hover({ x: 100, y: 100 });
    expect(model()?.problem).toBeNull();
  });

  test('the selected machine can be switched off and on', () => {
    const { tools, simulation, settle, click } = setup();
    tools.chooseBuilding('furnace');
    click(108, 108);
    tools.cancel();
    click(108, 108);
    const enabled = () => {
      const furnace = simulation.buildingAt(108, 108);
      return furnace?.type === 'furnace' && furnace.enabled;
    };
    tools.toggleSelectedMachine();
    settle();
    expect(enabled()).toBe(false);
    tools.toggleSelectedMachine();
    settle();
    expect(enabled()).toBe(true);
  });

  test('turning a selected conveyor updates the selection', () => {
    const { tools, model, click, drag } = setup();
    tools.chooseBuilding('conveyor');
    click(108, 108);
    tools.cancel();
    click(108, 108);
    tools.chooseBuilding('conveyor');
    drag([108, 108], [108, 110]);
    expect(model()?.selected?.rotation).toBe(1);
  });
});

test('ore that nobody has found is not named, and cannot be built on', () => {
  const simulation = new Simulation({ seed: 4, map: 'round' });
  const [site] = simulation.world.distantDeposits.crystal;
  if (!site) throw new Error('No Crystal');
  let model: ToolModel | null = null;
  const tools = new Tools(simulation, (next) => (model = next));
  tools.chooseBuilding('extractor');
  tools.hover(site);
  expect(model).toMatchObject({ deposit: null, problem: 'unseen' });
});

describe('leaving a planet', () => {
  const settled = async () => {
    for (let i = 0; i < 3; i++) await Promise.resolve();
  };
  /** A save can come before the overload, which ends when `before.finish` is called. */
  const ready = (waits = false) => {
    const nothing: (isSaved: boolean) => void = () => {};
    const before = { calls: 0, finish: nothing, fail: () => {} };
    const { simulation: start, site } = withGate();
    build(start, { type: 'conveyor', x: site.x - 1, y: site.y, rotation: 0 });
    const simulation = editGate(start, (gate) => (gate.built = { ...GATE.cost }));
    const refusals: string[] = [];
    let model: ToolModel | null = null;
    const tools = new Tools(
      simulation,
      (next) => (model = next),
      () => refusals.push('refused'),
      waits
        ? () => {
            before.calls += 1;
            return new Promise((resolve, reject) => {
              before.finish = resolve;
              before.fail = () => reject(new Error('Broken'));
            });
          }
        : undefined,
    );
    const gate = () => simulation.buildingAt(site.x, site.y)?.type;
    return { simulation, site, tools, refusals, gate, before, model: () => model };
  };

  test('overload sends the command, whatever is selected', () => {
    const { simulation, tools, refusals } = ready();
    expect(simulation.departure).toEqual({ problem: null, countdown: null });
    tools.overload();
    simulation.applyCommands();
    expect(simulation.departure).toEqual({ problem: 'already_leaving', countdown: 1200 });
    expect(refusals).toHaveLength(0);
    // Nothing happens without a word.
    tools.overload();
    simulation.applyCommands();
    expect(refusals).toHaveLength(1);
  });

  test('overload waits for what comes before it, and asks for that only if it is possible', async () => {
    const { simulation, tools, refusals, before } = ready(true);
    tools.overload();
    // A second click meanwhile changes nothing.
    tools.overload();
    simulation.applyCommands();
    expect(before.calls).toBe(1);
    expect(simulation.departure.countdown).toBeNull();
    before.finish(true);
    await settled();
    simulation.applyCommands();
    expect(simulation.departure.countdown).toBe(1200);
    expect(refusals).toHaveLength(0);
    tools.overload();
    simulation.applyCommands();
    expect(before.calls).toBe(1);
    expect(refusals).toHaveLength(1);
  });

  describe('if the save before the overload fails', () => {
    /** The Engine is selected, and the first save has failed. */
    const failed = async (fail: 'finish' | 'fail' = 'finish') => {
      const game = ready(true);
      const { tools, simulation, before, model } = game;
      const select = () => {
        tools.hover({ x: 128, y: 128 });
        tools.press();
        tools.release();
      };
      select();
      expect(model()).toMatchObject({ selected: { type: 'engine' }, isUnsaved: false });
      tools.overload();
      before[fail](false);
      await settled();
      simulation.applyCommands();
      return { ...game, select };
    };

    test.each(['finish', 'fail'] as const)(
      'it is held, and the player asked again (%s)',
      async (how) => {
        const { simulation, refusals, model } = await failed(how);
        expect(simulation.departure.countdown).toBeNull();
        expect(model()).toMatchObject({ isUnsaved: true });
        expect(refusals).toHaveLength(0);
      },
    );

    test.each([true, false])('a second word saves again and goes ahead (%s)', async (isSaved) => {
      const { simulation, tools, before, model } = await failed();
      tools.overload();
      simulation.applyCommands();
      expect(before.calls).toBe(2);
      expect(simulation.departure.countdown).toBeNull();
      before.finish(isSaved);
      await settled();
      simulation.applyCommands();
      tools.refresh();
      expect(simulation.departure.countdown).toBe(1200);
      expect(model()).toMatchObject({ isUnsaved: false });
    });

    test('whoever turns away is asked from the start', async () => {
      const { simulation, tools, before, model, select } = await failed();
      tools.cancel();
      select();
      expect(model()).toMatchObject({ selected: { type: 'engine' }, isUnsaved: false });
      tools.overload();
      before.finish(false);
      await settled();
      simulation.applyCommands();
      expect(simulation.departure.countdown).toBeNull();
      expect(model()).toMatchObject({ isUnsaved: true });
    });

    test('whoever turned away meanwhile has not left either', async () => {
      const { simulation, tools, before, model, select } = await failed();
      tools.cancel();
      select();
      tools.overload();
      tools.cancel();
      before.finish(false);
      await settled();
      simulation.applyCommands();
      select();
      expect(simulation.departure.countdown).toBeNull();
      expect(model()).toMatchObject({ isUnsaved: false });
    });
  });

  test('the Gate stays during the countdown, and the player is told why', () => {
    const { simulation, site, tools, refusals, gate, model } = ready();
    tools.toggleDemolish();
    tools.hover(site);
    expect(model()).toMatchObject({ problem: null });
    expect(tools.target?.type).toBe('gate');
    tools.overload();
    simulation.applyCommands();
    tools.refresh();
    expect(model()).toMatchObject({ problem: 'way_out' });
    expect(tools.target).toBeNull();
    tools.press();
    tools.release();
    expect(refusals).toHaveLength(1);
    // A drag from the Gate still takes what else is in its way.
    tools.press();
    tools.hover({ x: site.x - 1, y: site.y });
    expect(model()).toMatchObject({ problem: null });
    tools.release();
    simulation.applyCommands();
    expect(gate()).toBe('gate');
    expect(simulation.buildingAt(site.x - 1, site.y)).toBeUndefined();
  });
});
