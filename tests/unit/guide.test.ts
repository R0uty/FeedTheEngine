import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { openSave } from '../../src/app/openSave';
import { BARGE } from '../../src/data/barges';
import { acceptBargeFuel, acceptCargo } from '../../src/simulation/barges';
import { acceptHeat } from '../../src/simulation/cold';
import { PLANET_IDS, type PlanetId } from '../../src/shared/planet';
import type { PlanetView } from '../../src/simulation/simulation';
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
  type Placement,
  type PowerKind,
  type Tile,
} from '../../src/shared/building';
import type { GuideStep } from '../../src/shared/guide';
import { addItems, itemEntries, type ItemId } from '../../src/shared/items';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { Simulation, type Building } from '../../src/simulation/simulation';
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
  machineAt,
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

  test('name what blocks the Engine, but not a dead end while the same comes another way', () => {
    const blocked = (foundry: boolean) => {
      const start = sandbox(0);
      if (foundry) buildFoundry(start);
      build(start, { type: 'conveyor', x: 123, y: 128, rotation: 0 });
      // Cogs, which the Engine does not want yet, and an iron plate behind them.
      const simulation = editState(start, (state) => {
        fill(state, line([123, 128], [123, 128]), 'cog');
        for (const b of state.planets.home.buildings)
          if (b.type === 'conveyor' && b.x === 123)
            (b.items.at(-1) ?? { item: '' }).item = 'iron_plate';
      });
      ticks(simulation, 1500);
      return simulation.guide;
    };
    expect(blocked(false)).toEqual({ kind: 'blocked', item: 'cog' });
    expect(blocked(true)).toEqual({ kind: 'feeding' });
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
    for (const b of state.planets.home.buildings)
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
    for (const b of state.planets.home.buildings)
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
    for (const b of state.planets.home.buildings)
      if (b.type === 'engine') b.delivered = { iron_plate: 1, copper_plate: 200 };
    ticks(simulation, 2500);
    expect(simulation.guide).toEqual({ kind: 'more', building: 'furnace', item: 'iron_plate' });
    build(simulation, machine('furnace', 134, 113));
    expect(simulation.guide).toEqual({ kind: 'lead', item: 'iron_ore', to: 'furnace' });
  });

  test('do not ask for a line to the Core that stands', () => {
    const simulation = foundryToTheCore(1, true);
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings) {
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
    for (const b of state.planets.home.buildings)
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
      for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { stone: 50 };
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
    for (const b of state.planets.home.buildings) {
      if (b.type === 'engine') b.delivered = { iron_plate: 300, copper_plate: 1 };
      if (b.type === 'conveyor' && b.y === 123 && b.items[0]) b.items[0].item = 'iron_plate';
    }
  });
  ticks(mixed, 100);
  expect(mixed.guide).toEqual({ kind: 'blocked', item: 'iron_plate' });
});

describe('a jam', () => {
  /** A furnace whose line holds iron ore behind some other item. */
  const jam = (front: ItemId, last: 'conveyor' | 'splitter' = 'conveyor') => {
    const start = sandbox(1);
    const belt = line([129, 109], [129, 112]);
    build(start, ...belt, machine('furnace', 128, 113));
    if (last === 'splitter') build(start, { type: 'splitter', x: 129, y: 112, rotation: 1 });
    const simulation = editState(start, (state) => {
      fill(state, belt, 'iron_ore');
      for (const b of state.planets.home.buildings) {
        if (b.type === 'splitter') b.item = front;
        else if (b.type === 'conveyor' && b.y === 112 && b.items[0]) b.items[0].item = front;
      }
    });
    ticks(simulation, 100);
    return simulation;
  };
  const where = { at: { x: 129, y: 112 }, distance: 16, direction: 'north' };

  test('is named with its place, on a conveyor and in a splitter', () => {
    for (const holder of ['conveyor', 'splitter'] as const)
      expect(jam('cog', holder).guide).toEqual({
        kind: 'jammed',
        item: 'cog',
        holder,
        to: 'furnace',
        ...where,
      });
  });

  test('is over once the conveyor is drawn anew', () => {
    const simulation = jam('cog');
    run(simulation, { type: 'remove_building', id: at(simulation, 129, 112).id });
    build(simulation, { type: 'conveyor', x: 129, y: 112, rotation: 1 });
    ticks(simulation, 100);
    expect(simulation.guide.kind).not.toBe('jammed');
    expect(machineAt(simulation, 128, 113).crafting).toBe(true);
  });

  test('is not an item that only waits for its turn, or one with nothing useful behind it', () => {
    expect(jam('copper_ore').guide.kind).not.toBe('jammed');
    const simulation = editState(jam('cog'), (state) => {
      fill(state, line([129, 109], [129, 112]), 'cog');
    });
    ticks(simulation, 100);
    expect(simulation.guide.kind).not.toBe('jammed');
  });

  /** The last save, with an item of a line exchanged and more to do for the Engine. */
  const spoiled = (planet: PlanetId, tile: Tile, item: ItemId) => {
    const saved = openSave(readFileSync('tests/fixtures/save-v5.json', 'utf8'));
    const simulation = editState(saved, (state) => {
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine') Object.assign(b, { stage: 13, delivered: {} });
      for (const b of state.planets[planet]?.buildings ?? [])
        if (b.type === 'conveyor' && b.x === tile.x && b.y === tile.y && b.items[0])
          b.items[0].item = item;
    });
    expect(saved.guide.kind).not.toBe('jammed');
    ticks(simulation, 1200);
    return simulation;
  };

  test('is found in a large factory, where it once stopped a whole game', () => {
    const at = { x: 121, y: 156 };
    expect(spoiled('home', at, 'coal').guide).toMatchObject({
      kind: 'jammed',
      item: 'coal',
      to: 'soul_forge',
      at,
    });
  });

  test('is found on the other planet as well', () => {
    const at = { x: 110, y: 157 };
    expect(spoiled('frozen', at, 'still_iron').guide).toMatchObject({
      kind: 'jammed',
      item: 'still_iron',
      to: 'heater',
      at,
      on: 'frozen',
    });
  });

  test('is put into words that say where to look and what to do', () => {
    const { guide, progress } = jam('cog');
    const text =
      'Cog is stuck on a Conveyor into a Furnace, which cannot use it: 16 tiles north of the Engine, at 129, 112. Demolish that Conveyor and place it again.';
    expect(guideText(guide, progress)).toBe(text);
    expect(guideText({ ...guide, on: 'frozen' }, progress, 'frozen')).toBe(
      text.replace('the Engine', 'the Core'),
    );
  });
});

describe('Demon Engines', () => {
  /** Steel is all that is missing, and one busy Arc Furnace makes it. */
  const short = (stage: number) => {
    const simulation = sandbox(stage);
    // All that steel comes from.
    build(simulation, machine('extractor', 130, 107), machine('extractor', 124, 147));
    build(simulation, machine('furnace', 90, 100), machine('arc_furnace', 100, 100, 0));
    build(simulation, { type: 'generator', x: 96, y: 100, rotation: 0 });
    build(simulation, { type: 'power_pole', x: 99, y: 99, rotation: 0 });
    build(simulation, ...line([103, 101], [123, 128]));
    return editState(simulation, (state) => {
      for (const b of state.planets.home.buildings) {
        if (b.type === 'engine') b.delivered = { steel: 1, fettered_core: 150 };
        if (b.type === 'generator') Object.assign(b, { energy: 1e9 });
        if (b.type === 'furnace') Object.assign(b, { recipeId: 'smelt_iron_plate' });
        if (b.type === 'arc_furnace')
          Object.assign(b, { recipeId: 'forge_steel', input: { iron_plate: 900, coal: 300 } });
      }
      state.statistics.crafted = { steel: 1, iron_plate: 1 };
      state.statistics.extracted = { iron_ore: 1, coal: 1 };
    });
  };

  test('are advised once they are open, and then what they need', () => {
    const simulation = short(11);
    ticks(simulation, 3000);
    expect(simulation.guide).toEqual({ kind: 'build', building: 'demon_forge', item: 'steel' });
    build(simulation, machine('demon_forge', 80, 100, 0));
    // Nothing makes essence here, so the guide goes back to where it comes from.
    expect(simulation.guide).toMatchObject({ kind: 'extract', item: 'soul_essence' });
  });

  test('that corrupt machines lead to a Ward, and it to infernal power', () => {
    const simulation = editState(short(11), (state) => {
      state.planets.home.corruption = [{ x: 203, y: 203, reach: 9600 }];
      state.technologies = [...TECHNOLOGY_IDS];
    });
    ticks(simulation, 1);
    expect(simulation.guide).toEqual({ kind: 'ward', building: 'arc_furnace' });
    build(simulation, { type: 'ward', x: 100, y: 104, rotation: 0 });
    expect(simulation.guide).toMatchObject({ kind: 'build', building: 'infernal_generator' });
    build(simulation, { type: 'infernal_generator', x: 100, y: 108, rotation: 0 });
    const state = simulation.state as EditableState;
    for (const b of state.planets.home.buildings)
      if (b.type === 'infernal_generator') b.energy = 1e9;
    expect(new Simulation(simulation.state).guide).toEqual({
      kind: 'connect',
      building: 'ward',
      power: 'infernal',
    });
    build(simulation, { type: 'infernal_pole', x: 102, y: 106, rotation: 0 });
    expect(new Simulation(simulation.state).guide).toEqual({ kind: 'feeding' });
  });

  test('a machine that corruption slows down still counts as busy', () => {
    const simulation = editState(short(10), (state) => {
      state.planets.home.corruption = [{ x: 203, y: 203, reach: 9600 }];
      for (const b of state.planets.home.buildings)
        if (b.type === 'engine')
          Object.assign(b, { stage: 9, delivered: { fettered_core: 100, steel: 1 } });
    });
    ticks(simulation, 3000);
    expect(simulation.guide).toMatchObject({ kind: 'more', building: 'arc_furnace' });
  });
});

/**
 * Does only what the guide says. Instead of drawing conveyors, it carries what machines have made
 * to every place the guide has named, so that the layout does not matter.
 */
class ObedientPlayer {
  readonly simulation = new Simulation(SEED);
  readonly steps: GuideStep[] = [];
  readonly #lines = {
    home: new Map<ItemId, Set<string>>(),
    frozen: new Map<ItemId, Set<string>>(),
  };
  /** Where the step that is obeyed takes place. */
  #on: PlanetId = 'home';
  #column = 0;
  #patience = 0;
  /** Poles that the Core could not pay yet. */
  readonly #planned: { on: PlanetId; placement: Placement }[] = [];
  readonly #turns = new Map<ItemId, number>();

  get #planet(): PlanetView {
    const planet = this.simulation.planet(this.#on);
    if (!planet) throw new Error('Nobody has landed');
    return planet;
  }

  #build(placement: Placement): void {
    const command = { type: 'place_buildings', planet: this.#on, placements: [placement] } as const;
    const result = run(this.simulation, command);
    if (!result.ok) throw new Error(`Cannot place: ${JSON.stringify([result, placement])}`);
  }

  obey(step: GuideStep): void {
    const last = this.steps.at(-1);
    if (JSON.stringify(last) !== JSON.stringify(step)) this.steps.push(step);
    this.#finishWiring();
    this.#on = step.on ?? 'home';
    if (this.#planned.length > 0 && !['lead', 'supply', 'divert'].includes(step.kind)) return;
    switch (step.kind) {
      case 'extract':
        this.#extract(step.building, step.item);
        break;
      case 'build':
        this.#place(step.building, this.#freeGround(step.building));
        break;
      case 'ward':
        this.#ward();
        break;
      case 'choose_recipe': {
        const waiting = this.simulation.state.planets.home.buildings.find(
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
        if (this.#on === 'frozen') this.#connect(step.item, 'barge_pad', 'home');
        break;
      case 'unload':
        this.#connect(step.item, 'core');
        break;
      case 'land': {
        const pad = this.simulation.state.planets.home.buildings.find(
          (b) => b.type === 'barge_pad',
        );
        expect(run(this.simulation, { type: 'land', id: pad?.id ?? 0 })).toEqual({ ok: true });
        break;
      }
      case 'warm':
        this.#warm();
        break;
      case 'divert':
        this.#lines.home.get(step.item)?.delete('core');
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
        if (BUILDINGS[building].placement === 'deposit') this.#extract(building, item);
        else this.#place(building, this.#freeGround(building));
        const added = this.#planet.state.buildings.at(-1);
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
        this.#place(step.building, this.#freeGround(step.building));
        this.#wire(step.building, BUILDINGS[step.building].generator?.kind ?? 'normal');
        break;
      case 'recycle':
      case 'blocked':
      case 'jammed':
        throw new Error(`Not expected: ${JSON.stringify(step)}`);
      case 'collect':
      case 'on_the_way':
      case 'wait':
      case 'feeding':
      case 'done':
    }
  }

  #finishWiring(): void {
    for (let next = this.#planned[0]; next; next = this.#planned[0]) {
      const { placement } = next;
      this.#on = next.on;
      const check = this.#planet.checkPlacements([placement]);
      if (!check.ok && check.reason === 'cannot_afford') return;
      this.#planned.shift();
      if (this.#planet.buildingAt(placement.x, placement.y)?.type !== placement.type)
        this.#build(placement);
    }
  }

  #nextTurn(item: ItemId): number {
    const turn = (this.#turns.get(item) ?? 0) + 1;
    this.#turns.set(item, turn);
    return turn;
  }

  #connect(item: ItemId, to: string, on = this.#on): void {
    const lines = this.#lines[on];
    lines.set(item, (lines.get(item) ?? new Set()).add(to));
  }

  /** Rows of open ground west of the Core, with room for poles between them. */
  #freeGround(building: string): Tile {
    const type = building as BuildableType;
    // Demon Forges are larger than the grid, and better far from everything else.
    const large = BUILDINGS[type].size > 4;
    for (let n = 0; ; n++) {
      const i = large ? n : this.#column++;
      const tile = large
        ? { x: 60 + i * 8, y: 60 }
        : { x: 62 + (i % 8) * 5, y: 110 + Math.floor(i / 8) * 5 };
      const free = this.#planet.checkPlacements([{ type, ...tile, rotation: 0 }]);
      if (free.ok || free.reason === 'cannot_afford') return tile;
    }
  }

  #place(building: string, tile: Tile): void {
    const type = building as BuildableType;
    expect(isBuildableType(type)).toBe(true);
    this.#build({ type, ...tile, rotation: 0 });
  }

  #extract(building: string, item: ItemId): void {
    const type = building as BuildableType;
    const { world } = this.#planet;
    for (let y = 30; y < 226; y++)
      for (let x = 30; x < 226; x++) {
        const placement = { type, x, y, rotation: 0 } as const;
        if (world.depositAt(x, y) !== item) continue;
        if (!this.#planet.checkPlacements([placement]).ok) continue;
        this.#build(placement);
        return;
      }
    throw new Error(`No room for ${building} on ${item}`);
  }

  /** Beside the first machine that suffers. */
  #ward(): void {
    const { simulation } = this;
    const victim = simulation.state.planets.home.buildings.find((b) => {
      const seen = simulation.inspect(b.id);
      return seen?.kind === 'machine' && seen.corrupted && seen.feed === null;
    });
    if (!victim) throw new Error('No machine suffers');
    for (let i = 0; i < 144; i++) {
      const ward = {
        type: 'ward',
        x: victim.x - 5 + (i % 12),
        y: victim.y - 5 + Math.floor(i / 12),
        rotation: 0,
      } as const;
      const check = simulation.checkPlacements([ward]);
      if (!check.ok && check.reason !== 'cannot_afford') continue;
      build(simulation, ward);
      return;
    }
    throw new Error('No room for a Ward');
  }

  /** A Heater beside the first machine that stands in the cold. */
  #warm(): void {
    const planet = this.#planet;
    const victim = planet.state.buildings.find(
      (b) => 'recipeId' in b && !('feed' in b) && !planet.isWarm(b),
    );
    if (!victim) throw new Error('No machine is cold');
    for (let i = 0; i < 49; i++) {
      const [x, y] = [victim.x - 3 + (i % 7), victim.y - 3 + Math.floor(i / 7)];
      const heater = { type: 'heater', x, y, rotation: 0 } as const;
      if (planet.checkPlacements([heater]).ok) return this.#build(heater);
    }
    throw new Error('No room for a Heater');
  }

  /** Poles from a generator to every building of the type. The Core pays, as for anyone. */
  #wire(type: string, power: PowerKind): void {
    const { buildings } = this.#planet.state;
    const generator = buildings.find((b) => BUILDINGS[b.type].generator?.kind === power);
    const pole = power === 'infernal' ? 'infernal_pole' : 'power_pole';
    const target = buildings.findLast((b) => b.type === type);
    if (!generator || !target) throw new Error('Nothing to connect');
    const free = (x: number, y: number) =>
      this.#planet.buildingAt(x, y)?.type === pole ||
      ['cannot_afford', undefined].includes(
        ((check) => (check.ok ? undefined : check.reason))(
          this.#planet.checkPlacements([{ type: pole, x, y, rotation: 0 }]),
        ),
      );
    // As far as a pole reaches, around lava and whatever stands in the way.
    const nearest = (from: Tile, reach: number, to: Tile): Tile => {
      let best = from;
      let distance = Infinity;
      for (let y = from.y - reach; y <= from.y + reach; y++)
        for (let x = from.x - reach; x <= from.x + reach; x++) {
          const d = Math.hypot(x - to.x, y - to.y);
          if (d < distance && free(x, y)) [best, distance] = [{ x, y }, d];
        }
      return best;
    };
    /** A free tile from which a pole serves the building. */
    const beside = ({ type: kind, x, y }: Building): Tile => {
      const { size } = BUILDINGS[kind];
      const side = size + 4;
      for (let i = 0; i < side * side; i++) {
        const tile = { x: x - 2 + (i % side), y: y - 2 + Math.floor(i / side) };
        if (free(tile.x, tile.y)) return tile;
      }
      throw new Error(`No room for a pole beside ${kind}`);
    };
    const goal = beside(target);
    let here = beside(generator);
    for (let i = 0; i < 60; i++) {
      if (this.#planet.buildingAt(here.x, here.y)?.type !== pole)
        this.#planned.push({
          on: this.#on,
          placement: { type: pole, ...here, rotation: 0 },
        });
      if (here.x === goal.x && here.y === goal.y) return this.#finishWiring();
      here = nearest(here, POLE_RANGE, goal);
    }
    throw new Error(`No way for the poles: ${JSON.stringify([generator, target, here, goal])}`);
  }

  /** Carries what lies ready, one item at a time and to each place in turn. */
  carry(): void {
    // Straight into the state, which only a test may do.
    const state = this.simulation.state as EditableState;
    for (const on of PLANET_IDS)
      for (const source of state.planets[on]?.buildings ?? []) {
        if (source.type === 'barge_pad')
          source.incoming = source.incoming.filter(
            (item) => !this.#deliver(state, on, item, this.#nextTurn(item)),
          );
        if (!('output' in source)) continue;
        for (const [item, count] of itemEntries(source.output))
          for (let i = 0; i < count; i++)
            if (this.#deliver(state, on, item, this.#nextTurn(item)))
              addItems(source.output, item, -1);
      }
  }

  #deliver(state: EditableState, on: PlanetId, item: ItemId, turn: number): boolean {
    const places = [...(this.#lines[on].get(item) ?? [])];
    const targets = (state.planets[on]?.buildings ?? []).filter((b) => places.includes(b.type));
    for (let i = 0; i < targets.length; i++) {
      const target = targets[(turn + i) % targets.length];
      if (!target) continue;
      if (target.type === 'core') {
        addItems(target.stock, item, 1);
        return true;
      }
      if (target.type === 'barge_pad') {
        const accepted =
          on === 'home' && item === BARGE.fuel
            ? acceptBargeFuel(target, item)
            : acceptCargo(target, item, 200);
        if (accepted) return true;
        continue;
      }
      if (target.type === 'heater') {
        if (acceptHeat(target, item)) return true;
        continue;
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
        if (target.feed && BUILDINGS[target.type].feeds?.item === item) {
          if ((target.feed.items[item] ?? 0) >= 2) continue;
          addItems(target.feed.items, item, 1);
          return true;
        }
        if (target.recipeId === null && BUILDINGS[target.type].machine?.recipeFrom === 'player')
          continue;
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
  /** In minutes. */
  const ends: number[] = [];
  try {
    for (let i = 0; player.simulation.guide.kind !== 'done'; i++) {
      if (i > 60_000) throw new Error('It leads nowhere');
      player.obey(player.simulation.guide);
      const { stage } = engineOf(player.simulation);
      ticks(player.simulation, 5);
      player.carry();
      if (engineOf(player.simulation).stage > stage)
        ends.push(Math.round(player.simulation.state.tick / 1200));
    }
  } catch (error) {
    const { simulation, steps } = player;
    throw new Error(
      [
        String(error),
        ...steps.map((step) => guideText(step, simulation.progress)),
        JSON.stringify([engineOf(simulation), coreOf(simulation).stock, simulation.power]),
        JSON.stringify(simulation.planet('frozen')?.stock),
        ...[
          ...simulation.state.planets.home.buildings,
          ...(simulation.state.planets.frozen?.buildings ?? []),
        ]
          .filter((b) => 'recipeId' in b || b.type === 'barge_pad')
          .map(({ id }) => JSON.stringify(simulation.inspect(id))),
      ].join('\n'),
      { cause: error },
    );
  }
  expect(engineOf(player.simulation).stage).toBe(ENGINE_STAGES.length);
  expect(player.simulation.insight).toBe(0);
  // Slower than someone who plans ahead, but within an evening.
  expect(player.simulation.state.tick / 1200).toBeLessThan(240);
  const built = new Set(player.simulation.state.planets.home.buildings.map(({ type }) => type));
  for (const type of ['soul_forge', 'infernal_pole', 'maw', 'demon_forge', 'ward'] as const)
    expect(built).toContain(type);
  // Every step can be put into words.
  const texts = player.steps.map((step) => guideText(step, player.simulation.progress));
  for (const text of texts) expect(text).toMatch(/^[A-Z][^_]*[.]$/);
  console.info([...new Set(texts), `The stages end after ${ends.join(', ')} minutes`].join('\n'));
}, 60_000);

test('the text says which planet it means, unless that is in view', () => {
  const { progress } = sandbox();
  const lead: GuideStep = { kind: 'lead', item: 'coal', to: 'core' };
  const text = 'Draw a conveyor that brings Coal to the Core.';
  expect(guideText(lead, progress, 'home')).toBe(text);
  expect(guideText(lead, progress, 'frozen')).toBe(`On Cinder: ${text}`);
  expect(guideText({ ...lead, on: 'frozen' }, progress, 'home')).toBe(`On Rime: ${text}`);
  expect(guideText({ ...lead, on: 'frozen' }, progress, 'frozen')).toBe(text);
  // These are true everywhere.
  for (const step of [
    { kind: 'done' },
    { kind: 'feeding' },
    { kind: 'research', insight: 2 },
  ] as const)
    expect(guideText(step, progress, 'frozen')).not.toContain('Cinder');
});

test('the text names buildings and items as the player knows them', () => {
  const simulation = new Simulation(SEED);
  expect(guideText(simulation.guide, simulation.progress)).toBe(
    'Place an Extractor on Iron Ore, about 20 tiles north of the Engine.',
  );
  expect(BUILDINGS.extractor.name).toBe('Extractor');
  expect(at(simulation, 128, 128).type).toBe('engine');
});
