import { describe, expect, test } from 'vitest';
import { BUILDINGS, POLE_RANGE } from '../../src/data/buildings';
import { powerNeed } from '../../src/data/power';
import { ENGINE_STAGES } from '../../src/data/engine';
import { RECIPES } from '../../src/data/recipes';
import { TECHNOLOGIES } from '../../src/data/technologies';
import {
  isBuildableType,
  isGeneratorType,
  isMachineType,
  type BuildableType,
  type PowerKind,
  type Tile,
} from '../../src/shared/building';
import type { GuideStep } from '../../src/shared/guide';
import { addItems, itemEntries, type ItemId } from '../../src/shared/items';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Simulation } from '../../src/simulation/simulation';
import { guideText } from '../../src/ui/guideText';
import {
  at,
  build,
  buildFoundry,
  coreOf,
  editState,
  engineOf,
  fill,
  line,
  machine,
  run,
  sandbox,
  SEED,
  ticks,
  type EditableState,
} from './factory';

describe('the first steps', () => {
  test('lead from the ore to the Engine', () => {
    const simulation = new Simulation(SEED);
    expect(simulation.guide).toEqual({
      kind: 'extract',
      building: 'extractor',
      item: 'iron_ore',
      distance: 20,
      direction: 'north',
    });
    build(simulation, machine('extractor', 130, 109));
    expect(simulation.guide).toEqual({ kind: 'build', building: 'furnace', item: 'iron_plate' });
    build(simulation, machine('furnace', 130, 113));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
    build(simulation, ...line([131, 111], [131, 112]));
    ticks(simulation, 120);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
    build(simulation, ...line([131, 115], [131, 123]));
    ticks(simulation, 200);
    expect(simulation.guide).toEqual({ kind: 'feeding' });
  });

  test('do not hold up a player who does things in another order', () => {
    const simulation = new Simulation(SEED);
    build(simulation, machine('furnace', 130, 113));
    expect(simulation.guide).toMatchObject({ kind: 'extract' });
    build(simulation, machine('extractor', 130, 109));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('notice when a line that worked runs dry or backs up', () => {
    const simulation = sandbox(0);
    buildFoundry(simulation);
    ticks(simulation, 600);
    expect(simulation.guide).toEqual({ kind: 'feeding' });
    const remove = (x: number, y: number) =>
      run(simulation, { type: 'remove_building', id: at(simulation, x, y).id });
    for (const x of [129, 131]) remove(x, 111);
    ticks(simulation, 1500);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
    for (const x of [129, 131]) {
      build(simulation, { type: 'conveyor', x, y: 111, rotation: 1 });
      remove(x, 115);
    }
    ticks(simulation, 1500);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
  });

  test('name what is too slow, and not what waits for it', () => {
    const simulation = sandbox(1);
    // Two furnaces share the ore of one extractor.
    build(simulation, machine('extractor', 130, 107), ...line([131, 109], [131, 110]));
    build(simulation, { type: 'splitter', x: 131, y: 111, rotation: 1 });
    build(simulation, ...line([131, 112], [131, 113]), machine('furnace', 130, 114));
    build(simulation, ...line([131, 116], [131, 123]));
    build(simulation, ...line([132, 111], [134, 111]), machine('furnace', 134, 112));
    build(simulation, { type: 'conveyor', x: 135, y: 111, rotation: 1 });
    build(simulation, ...line([135, 114], [135, 118]), ...line([134, 118], [132, 118]));
    // Copper is done, so that only iron is left.
    const state = simulation.state as EditableState;
    for (const b of state.buildings)
      if (b.type === 'engine') b.delivered = { copper_plate: 200, iron_plate: 1 };
    ticks(simulation, 2500);
    expect(simulation.guide).toEqual({ kind: 'more', building: 'extractor', item: 'iron_ore' });
  });

  test('do not ask for a line that stands and is only not filled yet', () => {
    const simulation = sandbox(0);
    build(simulation, machine('extractor', 130, 109));
    build(simulation, ...line([131, 111], [131, 112]), machine('furnace', 130, 113));
    ticks(simulation, 120);
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
    build(simulation, ...line([131, 115], [131, 123]));
    ticks(simulation, 1);
    expect(simulation.guide).toEqual({ kind: 'on_the_way', item: 'iron_plate', to: 'engine' });
    run(simulation, { type: 'remove_building', id: at(simulation, 131, 120).id });
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_plate', to: 'engine' });
  });

  /** A line that works, and where it goes: to the Core, and to the Engine too if there is a splitter. */
  const foundryToTheCore = (stage: number, share: boolean) => {
    const simulation = sandbox(stage);
    build(simulation, machine('extractor', 128, 109), machine('furnace', 128, 113));
    build(simulation, ...line([129, 111], [129, 112]), ...line([129, 115], [122, 115]));
    build(simulation, { type: 'conveyor', x: 122, y: 115, rotation: 1 });
    if (share) {
      build(simulation, { type: 'splitter', x: 126, y: 115, rotation: 2 });
      build(simulation, ...line([126, 116], [126, 123]));
    }
    const state = simulation.state as EditableState;
    for (const b of state.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: stage ? 200 : 0 };
    ticks(simulation, 2500);
    return simulation;
  };

  test('do not ask for another machine while a new one is still idle', () => {
    const simulation = sandbox(1);
    // The ore of two extractors for one furnace.
    build(simulation, machine('extractor', 130, 109), machine('extractor', 132, 109));
    build(simulation, ...line([133, 111], [132, 111]), ...line([131, 111], [131, 112]));
    build(simulation, machine('furnace', 130, 113), ...line([131, 115], [131, 123]));
    const state = simulation.state as EditableState;
    for (const b of state.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: 200 };
    ticks(simulation, 2500);
    expect(simulation.guide).toEqual({ kind: 'more', building: 'furnace', item: 'iron_plate' });
    build(simulation, machine('furnace', 134, 113));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('do not ask for a line to the Core that stands', () => {
    const simulation = foundryToTheCore(1, true);
    const state = simulation.state as EditableState;
    for (const b of state.buildings) {
      if (b.type === 'core') b.stock = { iron_plate: 5, stone: 40 };
      if (b.type === 'engine') b.delivered = { iron_plate: 1 };
    }
    expect(simulation.guide).toEqual({
      kind: 'collect',
      item: 'iron_plate',
      have: 5,
      needed: 10,
      building: 'extractor',
    });
    // Low on what conveyors are made of, but more is coming.
    for (const b of state.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: 200 };
    expect(new Simulation(simulation.state).guide).toEqual({ kind: 'feeding' });
  });

  test('do not claim that the Engine is fed when all goes to the Core', () => {
    expect(foundryToTheCore(0, false).guide).toEqual({
      kind: 'lead',
      item: 'iron_plate',
      to: 'engine',
    });
  });

  test('advise against hoarding in the Core while the Engine waits', () => {
    const simulation = foundryToTheCore(1, true);
    expect(simulation.guide).toEqual({ kind: 'divert', item: 'iron_plate', to: 'engine' });
    // A loaded game has seen nothing yet, so it does not judge.
    expect(new Simulation(simulation.state).guide).toEqual({ kind: 'feeding' });
  });

  test('say how to get out of an empty Core', () => {
    const simulation = editState(new Simulation(SEED), (state) => {
      for (const b of state.buildings) if (b.type === 'core') b.stock = { stone: 50 };
    });
    expect(simulation.guide).toEqual({ kind: 'recycle', building: 'extractor' });
  });
});

test('names the item that blocks a mixed conveyor into the Engine', () => {
  const simulation = sandbox(1);
  const belt = line([128, 120], [128, 123]);
  build(simulation, ...belt);
  const mixed = editState(simulation, (state) => {
    fill(state, belt, 'copper_plate');
    for (const b of state.buildings) {
      if (b.type === 'engine') b.delivered = { iron_plate: 300, copper_plate: 1 };
      if (b.type === 'conveyor' && b.y === 123 && b.items[0]) b.items[0].item = 'iron_plate';
    }
  });
  ticks(mixed, 100);
  expect(mixed.guide).toEqual({ kind: 'blocked', item: 'iron_plate' });
});

/**
 * Does only what the guide says. Instead of drawing conveyors, it carries what machines have made
 * to every place the guide has named, so that the layout does not matter.
 */
class ObedientPlayer {
  readonly simulation = new Simulation(SEED);
  readonly steps: GuideStep[] = [];
  readonly #lines = new Map<ItemId, Set<string>>();
  #column = 0;
  #patience = 0;
  readonly #turns = new Map<ItemId, number>();

  obey(step: GuideStep): void {
    const last = this.steps.at(-1);
    if (JSON.stringify(last) !== JSON.stringify(step)) this.steps.push(step);
    switch (step.kind) {
      case 'extract':
        this.#extract(step.building, step.item);
        break;
      case 'build':
        this.#place(step.building, this.#freeGround());
        break;
      case 'choose_recipe': {
        const waiting = this.simulation.state.buildings.find(
          (b) => b.type === step.building && 'recipeId' in b && b.recipeId === null,
        );
        const { recipeId } = step;
        expect(
          run(this.simulation, { type: 'set_recipe', id: waiting?.id ?? 0, recipeId }),
        ).toEqual({ ok: true });
        break;
      }
      case 'lead':
        this.#connect(step.item, step.to);
        break;
      case 'supply':
        this.#connect(step.item, 'core');
        break;
      case 'divert':
        this.#lines.get(step.item)?.delete('core');
        break;
      case 'connect':
        this.#wire(step.building, step.power);
        break;
      case 'research': {
        const id = TECHNOLOGY_IDS.find(
          (technology) =>
            !this.simulation.state.technologies.includes(technology) &&
            TECHNOLOGIES[technology].insight <= step.insight,
        );
        expect(run(this.simulation, { type: 'research', technologyId: id ?? '' })).toEqual({
          ok: true,
        });
        break;
      }
      case 'more': {
        // It takes a while to see what a new machine changes.
        const { tick } = this.simulation.state;
        if (tick < this.#patience) return;
        this.#patience = tick + 1500;
        const { building, item } = step;
        if (building.endsWith('extractor')) this.#extract(building, item);
        else this.#place(building, this.#freeGround());
        const added = this.simulation.state.buildings.at(-1);
        const { machine: needs } = BUILDINGS[building];
        if (needs?.recipeFrom === 'player') {
          const recipeId = Object.keys(RECIPES).find((id) => RECIPES[id]?.output.item === item);
          run(this.simulation, {
            type: 'set_recipe',
            id: added?.id ?? 0,
            recipeId: recipeId ?? '',
          });
        }
        if (needs?.powerKW && added && 'recipeId' in added && isMachineType(added.type))
          this.#wire(building, powerNeed({ type: added.type, recipeId: added.recipeId }).kind);
        break;
      }
      case 'more_power':
        this.#place(step.building, this.#freeGround());
        this.#wire(step.building, BUILDINGS[step.building].generator?.kind ?? 'normal');
        break;
      case 'recycle':
      case 'blocked':
        throw new Error(`Not expected: ${JSON.stringify(step)}`);
      case 'collect':
      case 'on_the_way':
      case 'wait':
      case 'feeding':
      case 'done':
    }
  }

  #nextTurn(item: ItemId): number {
    const turn = (this.#turns.get(item) ?? 0) + 1;
    this.#turns.set(item, turn);
    return turn;
  }

  #connect(item: ItemId, to: string): void {
    this.#lines.set(item, (this.#lines.get(item) ?? new Set()).add(to));
  }

  /** Rows of open ground west of the Core, with room for poles between them. */
  #freeGround(): Tile {
    for (;;) {
      const i = this.#column++;
      const tile = { x: 62 + (i % 8) * 5, y: 110 + Math.floor(i / 8) * 5 };
      const free = this.simulation.checkPlacements([{ type: 'furnace', ...tile, rotation: 0 }]);
      if (free.ok || free.reason === 'cannot_afford') return tile;
    }
  }

  #place(building: string, tile: Tile): void {
    const type = building as BuildableType;
    expect(isBuildableType(type)).toBe(true);
    build(this.simulation, { type, ...tile, rotation: 0 });
  }

  #extract(building: string, item: ItemId): void {
    const type = building as BuildableType;
    const { world } = this.simulation;
    for (let y = 30; y < 226; y++)
      for (let x = 30; x < 226; x++) {
        const placement = { type, x, y, rotation: 0 } as const;
        if (world.depositAt(x, y) !== item) continue;
        if (!this.simulation.checkPlacements([placement]).ok) continue;
        build(this.simulation, placement);
        return;
      }
    throw new Error(`No room for ${building} on ${item}`);
  }

  /** Poles from a generator to every building of the type. The Core pays, as for anyone. */
  #wire(type: string, power: PowerKind): void {
    const { buildings } = this.simulation.state;
    const generator = buildings.find((b) => BUILDINGS[b.type].generator?.kind === power);
    const pole = power === 'infernal' ? 'infernal_pole' : 'power_pole';
    const target = buildings.findLast((b) => b.type === type);
    if (!generator || !target) throw new Error('Nothing to connect');
    let [x, y] = [generator.x - 1, generator.y - 1];
    const [toX, toY] = [target.x - 1, target.y - 1];
    for (;;) {
      if (!this.simulation.buildingAt(x, y))
        build(this.simulation, { type: pole, x, y, rotation: 0 });
      if (x === toX && y === toY) return;
      const step = (from: number, to: number) =>
        from + Math.sign(to - from) * Math.min(Math.abs(to - from), POLE_RANGE);
      [x, y] = [step(x, toX), step(y, toY)];
    }
  }

  /** Carries what lies ready, one item at a time and to each place in turn. */
  carry(): void {
    // Straight into the state, which only a test may do.
    const state = this.simulation.state as EditableState;
    for (const source of state.buildings) {
      if (!('output' in source)) continue;
      for (const [item, count] of itemEntries(source.output))
        for (let i = 0; i < count; i++)
          if (this.#deliver(state, item, this.#nextTurn(item))) addItems(source.output, item, -1);
    }
  }

  #deliver(state: EditableState, item: ItemId, turn: number): boolean {
    const places = [...(this.#lines.get(item) ?? [])];
    const targets = state.buildings.filter((b) => places.includes(b.type));
    for (let i = 0; i < targets.length; i++) {
      const target = targets[(turn + i) % targets.length];
      if (!target) continue;
      if (target.type === 'core') {
        addItems(target.stock, item, 1);
        return true;
      }
      if (target.type === 'engine') {
        const wanted = ENGINE_STAGES[target.stage]?.demand[item] ?? 0;
        if ((target.delivered[item] ?? 0) >= wanted) continue;
        addItems(target.delivered, item, 1);
        addItems(state.statistics.delivered, item, 1);
        return true;
      }
      if (isGeneratorType(target.type) && 'fuel' in target) {
        if (!BUILDINGS[target.type].generator?.fuels.includes(item)) continue;
        if ((target.fuel[item] ?? 0) >= 2) continue;
        addItems(target.fuel, item, 1);
        return true;
      }
      if ('recipeId' in target) {
        const recipe =
          target.recipeId === null
            ? Object.entries(RECIPES).find(
                ([, { machine: type, inputs }]) => type === target.type && inputs[item],
              )
            : ([target.recipeId, RECIPES[target.recipeId]] as const);
        const perCraft = recipe?.[1]?.inputs[item] ?? 0;
        if (!recipe || (target.input[item] ?? 0) >= perCraft * 2) continue;
        target.recipeId = recipe[0];
        addItems(target.input, item, 1);
        return true;
      }
    }
    return false;
  }
}

test('someone who does only what the guide says completes every stage', () => {
  const player = new ObedientPlayer();
  try {
    for (let i = 0; player.simulation.guide.kind !== 'done'; i++) {
      if (i > 60_000) throw new Error('It leads nowhere');
      player.obey(player.simulation.guide);
      ticks(player.simulation, 5);
      player.carry();
    }
  } catch (error) {
    const { simulation, steps } = player;
    throw new Error(
      [
        String(error),
        ...steps.map((step) => guideText(step, simulation.progress)),
        JSON.stringify([engineOf(simulation), coreOf(simulation).stock, simulation.power]),
        ...simulation.state.buildings
          .filter((b) => 'recipeId' in b)
          .map(({ id }) => JSON.stringify(simulation.inspect(id))),
      ].join('\n'),
      { cause: error },
    );
  }
  expect(engineOf(player.simulation).stage).toBe(ENGINE_STAGES.length);
  expect(player.simulation.insight).toBe(0);
  // Slower than someone who plans ahead, but within an evening.
  expect(player.simulation.state.tick / 1200).toBeLessThan(90);
  const built = new Set(player.simulation.state.buildings.map(({ type }) => type));
  for (const type of ['arc_furnace', 'deep_extractor', 'soul_forge', 'infernal_pole'] as const)
    expect(built).toContain(type);
  // Every step can be put into words.
  const texts = player.steps.map((step) => guideText(step, player.simulation.progress));
  for (const text of texts) expect(text).toMatch(/^[A-Z][^_]*[.]$/);
  console.info([...new Set(texts)].join('\n'));
});

test('the text names buildings and items as the player knows them', () => {
  const simulation = new Simulation(SEED);
  expect(guideText(simulation.guide, simulation.progress)).toBe(
    'Place an Extractor on Iron Ore, about 20 tiles north of the Engine.',
  );
  expect(BUILDINGS.extractor.name).toBe('Extractor');
  expect(at(simulation, 128, 128).type).toBe('engine');
});
