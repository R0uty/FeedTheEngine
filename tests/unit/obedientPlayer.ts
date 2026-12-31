import { squaredDistance } from '../../src/world/grid';
import { footprint } from '../../src/world/placement';
import { expect } from 'vitest';
import { BARGE } from '../../src/data/barges';
import { acceptBargeFuel, acceptCargo } from '../../src/simulation/barges';
import { acceptHeat } from '../../src/simulation/cold';
import { feedEngine } from '../../src/simulation/engine';
import { feedGate } from '../../src/simulation/gate';
import { PLANET_IDS, type Ground, type PlanetId } from '../../src/shared/planet';
import type { PlanetView } from '../../src/simulation/simulation';
import { BUILDINGS, POLE_RANGE } from '../../src/data/buildings';
import { powerNeed } from '../../src/data/power';
import { ENGINE_STAGES } from '../../src/data/engine';
import { GATE } from '../../src/data/journey';
import { RECIPES } from '../../src/data/recipes';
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
import { Simulation, type Building } from '../../src/simulation/simulation';
import { guideText } from '../../src/ui/guideText';
import { connectedInSight, explorer } from './explorer';
import {
  build,
  coreOf,
  engineOf,
  run,
  SEED,
  ticks,
  type EditableState,
  type LandingOn,
} from './factory';

/**
 * Does only what the guide says. Instead of drawing conveyors, it carries what machines have made
 * to every place the guide has named, so that the layout does not matter.
 */
export class ObedientPlayer {
  readonly simulation: Simulation;
  readonly steps: GuideStep[] = [];
  readonly #lines = {
    home: new Map<ItemId, Set<string>>(),
    frozen: new Map<ItemId, Set<string>>(),
  };
  /** Where the step that is obeyed takes place. */
  #on: PlanetId = 'home';
  #patience = 0;
  /** Poles that the Core could not pay yet. */
  readonly #planned: { on: PlanetId; placement: Placement }[] = [];
  readonly #turns = new Map<ItemId, number>();

  /** Whether to leave as soon as that is possible, without waiting for cargo. */
  readonly #leavesEarly: boolean;
  /** Where to land on the next planet. Without it, that has a round map. */
  readonly #landing: LandingOn | undefined;
  #lastPlace = 0;

  constructor(
    game: ConstructorParameters<typeof Simulation>[0] = SEED,
    leavesEarly = false,
    landing?: LandingOn,
  ) {
    this.simulation = new Simulation(game);
    this.#leavesEarly = leavesEarly;
    this.#landing = landing;
  }

  wait(count: number): void {
    ticks(this.simulation, count, this.#landing);
  }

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
    this.#arrive();
    this.#finishWiring();
    this.#on = step.on ?? 'home';
    if (this.#planned.length > 0 && !['lead', 'supply', 'divert'].includes(step.kind)) return;
    switch (step.kind) {
      case 'extract':
        this.#extract(step.building, step.item);
        break;
      case 'explore':
        this.#build(explorer(this.#planet, step.from.at, step.direction));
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
        // As the hint says, it would be wasted there.
        if (step.to === 'gate') this.#lines.home.get(step.item)?.delete('engine');
        break;
      case 'supply':
        this.#connect(step.item, 'core');
        if (step.building === 'departure') this.#lines.home.get(step.item)?.delete('engine');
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
      case 'research':
        // It stands there for good and costs nothing more, as nobody chooses a technology.
        this.#place('research_lab', this.#freeGround('research_lab'));
        break;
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
      case 'field_low':
      case 'field_empty':
        this.#openField(step.item);
        break;
      case 'gate':
        this.#gate();
        break;
      case 'load':
        // All that is made here and can be used on the next planet.
        for (const { inputs, output } of Object.values(RECIPES))
          if (itemEntries(inputs).length > 0) this.#connect(output.item, 'gate');
        if (this.#leavesEarly) this.#overload();
        break;
      case 'overload':
        this.#overload();
        break;
      case 'recycle':
      case 'blocked':
      case 'jammed':
        throw new Error(`Not expected: ${JSON.stringify(step)}`);
      case 'collect':
      case 'on_the_way':
      case 'wait':
      case 'build_up':
      case 'leaving':
      case 'feeding':
      case 'done':
    }
  }

  /** Nothing that was drawn or planned on the last planet is there any more. */
  #arrive(): void {
    const place = this.simulation.state.journey?.place ?? 0;
    if (place === this.#lastPlace) return;
    this.#lastPlace = place;
    this.#lines.home.clear();
    this.#planned.length = 0;
    this.#turns.clear();
    this.#patience = 0;
  }

  #overload(): void {
    expect(run(this.simulation, { type: 'overload' })).toEqual({ ok: true });
  }

  /** The hint says that only another field gives more. If there is one in sight, it gets a machine. */
  #openField(item: ItemId): void {
    const { world, fields, state } = this.#planet;
    const machine = state.buildings.find(
      (b) => isMachineType(b.type) && world.depositAt(b.x, b.y) === item,
    );
    const { tick } = this.simulation.state;
    if (!machine || tick < this.#patience) return;
    const isGood = ({ x, y }: Tile) => {
      const level = fields?.level(x, y);
      return !!level && level.left * 5 > level.holds;
    };
    const placement = this.#sites(machine.type as BuildableType, item).find(isGood);
    if (!placement) return;
    this.#patience = tick + 1500;
    this.#build(placement);
    if (BUILDINGS[machine.type].machine?.powerKW) this.#wire(machine.type, 'normal');
  }

  /** A place on corrupted ground. What stands in its way is demolished, as the hint says. */
  #gate(): void {
    const { grid, start } = this.#planet.world;
    const isConnected = connectedInSight(this.#planet);
    const tiles = Array.from({ length: 60 * 60 }, (_, i) => ({
      x: grid.column(start.x - 30 + (i % 60)),
      y: start.y - 30 + Math.floor(i / 60),
    })).filter(({ x, y }) => isConnected(x, y));
    const site = tiles.find(
      (tile) => this.#planet.checkPlacements([{ type: 'gate', ...tile, rotation: 0 }]).ok,
    );
    this.#build({ type: 'gate', ...(site ?? this.#clearing(tiles)), rotation: 0 });
  }

  /** Where the fewest buildings stand in the way of a Gate, once they are gone. */
  #clearing(corners: readonly Tile[]): Tile {
    const { size } = BUILDINGS.gate;
    const { ground } = this.simulation;
    const { terrainAt } = this.#planet.world;
    let best: { tile: Tile; ids: number[] } | null = null;
    for (const tile of corners) {
      const covered = Array.from({ length: size * size }, (_, i) => ({
        x: tile.x + (i % size),
        y: tile.y + Math.floor(i / size),
      }));
      if (!covered.every(({ x, y }) => ground.isCorrupted(x, y))) continue;
      if (covered.some(({ x, y }) => ['lava', null].includes(terrainAt(x, y)))) continue;
      const inTheWay = covered.flatMap(({ x, y }) => this.#planet.buildingAt(x, y) ?? []);
      if (inTheWay.some(({ type }) => type === 'engine' || type === 'core')) continue;
      const ids = [...new Set(inTheWay.map(({ id }) => id))];
      if (!best || ids.length < best.ids.length) best = { tile, ids };
    }
    if (!best) throw new Error('No room for the Gate');
    for (const id of best.ids)
      expect(run(this.simulation, { type: 'remove_building', id })).toEqual({ ok: true });
    return best.tile;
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

  /** The nearest open ground, with room for poles between the buildings. */
  #freeGround(building: string): Tile {
    const type = building as BuildableType;
    // Demon Forges are larger than the grid, and better far from everything else.
    const large = BUILDINGS[type].size > 4;
    const step = large ? 8 : 5;
    const { world } = this.#planet;
    const { grid, start } = world;
    const isConnected = connectedInSight(this.#planet);
    const offsets = Array.from({ length: Math.ceil(200 / step) }, (_, i) => i * step - 100);
    const away = ({ x, y }: Tile) => Math.hypot(x, y) * (large ? -1 : 1);
    const ways = offsets.flatMap((y) => offsets.map((x) => ({ x, y })));
    for (const { x, y } of ways.sort((a, b) => away(a) - away(b))) {
      const tile = { x: grid.column(start.x + x), y: start.y + y };
      const placement = { type, ...tile, rotation: 0 } as const;
      // Ore is too good to be built over.
      const tiles = footprint(placement);
      if (tiles.some(({ x, y }) => world.depositAt(x, y) || !isConnected(x, y))) continue;
      const free = this.#planet.checkPlacements([placement]);
      if (free.ok || free.reason === 'cannot_afford') return tile;
    }
    throw new Error(`No room for ${building}`);
  }

  #place(building: string, tile: Tile): void {
    const type = building as BuildableType;
    expect(isBuildableType(type)).toBe(true);
    this.#build({ type, ...tile, rotation: 0 });
  }

  #extract(building: string, item: ItemId): void {
    const type = building as BuildableType;
    const { fields } = this.#planet;
    const sites = this.#sites(type, item);
    const placement = sites.find(({ x, y }) => !fields?.isEmpty(x, y)) ?? sites[0];
    if (placement) return this.#build(placement);
    if (!this.#makeRoom(type, item)) {
      const [remote] = this.#sites(type, item, 0);
      if (!remote) throw new Error(`No room for ${building} on ${item}`);
      return this.#build(remote);
    }
    this.#extract(building, item);
  }

  /**
   * Row by row and so far from the edge of a flat map. On a belt the nearest first, and those beyond
   * lava last: whoever is told of nothing else builds there, so that a wrong hint has its effect.
   */
  #tilesWith(item: ItemId, margin: number): Tile[] {
    const { grid, start, depositAt } = this.#planet.world;
    const isConnected = connectedInSight(this.#planet);
    const edge = grid.wraps ? 0 : margin;
    const tiles: Tile[] = [];
    for (let y = edge; y < grid.height - edge; y++)
      for (let x = edge; x < grid.width - edge; x++)
        if (depositAt(x, y) === item) tiles.push({ x, y });
    if (!grid.wraps) return tiles;
    const beyond = grid.width ** 2;
    const away = (tile: Tile) =>
      squaredDistance(grid, start, tile) + (isConnected(tile.x, tile.y) ? 0 : beyond);
    return tiles.sort((a, b) => away(a) - away(b));
  }

  /** Where such a machine can be placed on the item now. */
  #sites(type: BuildableType, item: ItemId, margin = 30): Placement[] {
    return this.#tilesWith(item, margin)
      .map((tile): Placement => ({ type, ...tile, rotation: 0 }))
      .filter((placement) => this.#planet.checkPlacements([placement]).ok);
  }

  /** Demolishes the smaller machines that cover a deposit, where the large one fits. */
  #makeRoom(type: BuildableType, item: ItemId): boolean {
    const { world, buildingAt } = this.#planet;
    for (const { x, y } of this.#tilesWith(item, 30)) {
      const tiles = footprint({ type, x, y, rotation: 0 });
      if (tiles.some((tile) => world.depositAt(tile.x, tile.y) !== item)) continue;
      const inTheWay = tiles.flatMap((tile) => buildingAt(tile.x, tile.y) ?? []);
      if (
        inTheWay.length === 0 ||
        inTheWay.some((b) => BUILDINGS[b.type].size >= BUILDINGS[type].size)
      )
        continue;
      for (const id of new Set(inTheWay.map((b) => b.id)))
        expect(run(this.simulation, { type: 'remove_building', id })).toEqual({ ok: true });
      return true;
    }
    return false;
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
    const { grid } = this.#planet.world;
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
          const d = Math.hypot(grid.across(x, to.x), y - to.y);
          if (d < distance && free(x, y)) [best, distance] = [{ x: grid.column(x), y }, d];
        }
      return best;
    };
    /** A free tile from which a pole serves the building. */
    const beside = ({ type: kind, x, y }: Building): Tile => {
      const { size } = BUILDINGS[kind];
      const side = size + 4;
      for (let i = 0; i < side * side; i++) {
        const tile = { x: grid.column(x - 2 + (i % side)), y: y - 2 + Math.floor(i / side) };
        if (free(tile.x, tile.y)) return tile;
      }
      throw new Error(`No room for a pole beside ${kind}`);
    };
    const goal = beside(target);
    let here = beside(generator);
    const straight: Tile[] = [];
    for (let i = 0; i < 60; i++) {
      straight.push(here);
      if (here.x === goal.x && here.y === goal.y) break;
      here = nearest(here, POLE_RANGE, goal);
    }
    const arrived = here.x === goal.x && here.y === goal.y;
    const way = arrived ? straight : this.#wayAround(beside(generator), goal, free);
    if (!way) throw new Error(`No way for the poles: ${JSON.stringify([generator, target])}`);
    for (const tile of way)
      if (this.#planet.buildingAt(tile.x, tile.y)?.type !== pole)
        this.#planned.push({ on: this.#on, placement: { type: pole, ...tile, rotation: 0 } });
    this.#finishWiring();
  }

  /** The fewest poles around lava that is too wide for a line of sight. */
  #wayAround(from: Tile, to: Tile, free: (x: number, y: number) => boolean): Tile[] | null {
    const { grid } = this.#planet.world;
    const steps = [-7, -5, -3, 0, 3, 5, 7];
    const cameFrom = new Map<string, Tile | null>([[`${from.x},${from.y}`, null]]);
    const open = [from];
    for (const tile of open) {
      if (Math.max(Math.abs(grid.across(tile.x, to.x)), Math.abs(tile.y - to.y)) <= POLE_RANGE) {
        const way = [to];
        for (let at: Tile | null = tile; at; at = cameFrom.get(`${at.x},${at.y}`) ?? null)
          way.unshift(at);
        return way;
      }
      for (const dx of steps)
        for (const dy of steps) {
          const [x, y] = [grid.column(tile.x + dx), tile.y + dy];
          if (cameFrom.has(`${x},${y}`) || !free(x, y)) continue;
          cameFrom.set(`${x},${y}`, tile);
          open.push({ x, y });
        }
    }
    return null;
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
        if (feedEngine(target, item, state.statistics)) return true;
        continue;
      }
      if (target.type === 'gate') {
        if (feedGate(target, item, GATE.cargo)) return true;
        continue;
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

/** All that is needed to see where a player got stuck. */
function report(error: unknown, player: ObedientPlayer): Error {
  const { simulation, steps } = player;
  return new Error(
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

/** Plays to the end of the last stage. Returns what the guide said and when each stage ended. */
export function playObediently(game: number | Ground, limit = 130_000) {
  const player = new ObedientPlayer(game);
  /** In minutes. */
  const ends: number[] = [];
  try {
    for (let i = 0; player.simulation.guide.kind !== 'done'; i++) {
      if (i > limit) throw new Error('It leads nowhere');
      player.obey(player.simulation.guide);
      const { stage } = engineOf(player.simulation);
      ticks(player.simulation, 5);
      player.carry();
      if (engineOf(player.simulation).stage > stage)
        ends.push(Math.round(player.simulation.state.tick / 1200));
    }
  } catch (error) {
    throw report(error, player);
  }
  expect(engineOf(player.simulation).stage).toBe(ENGINE_STAGES.length);
  // So no stage needs any research.
  expect(player.simulation.state.technologies).toEqual([]);
  // Much slower than someone who plans ahead or does research, but not without end.
  expect(player.simulation.state.tick / 1200).toBeLessThan((limit * 5) / 1200);
  // Every step can be put into words.
  const texts = player.steps.map((step) => guideText(step, player.simulation.progress));
  for (const text of texts) expect(text).toMatch(/^[A-Z][^_]*[.]$/);
  const built = new Set(player.simulation.state.planets.home.buildings.map(({ type }) => type));
  return { texts: [...new Set(texts)], ends, built };
}

type Player = { player: ObedientPlayer; minutes: number; kinds: Set<GuideStep['kind']> };

/** Plays a journey until something is reached, `every` so many ticks one step. */
export function obeyUntil(
  player: ObedientPlayer,
  isReached: (simulation: Simulation) => boolean,
  every: number,
): Player {
  const { simulation, steps } = player;
  const LIMIT = 600 * 1200;
  try {
    while (!isReached(simulation)) {
      if (simulation.state.tick > LIMIT) throw new Error('It leads nowhere');
      player.obey(simulation.guide);
      player.wait(every);
      player.carry();
    }
  } catch (error) {
    throw report(error, player);
  }
  for (const step of steps) expect(guideText(step, simulation.progress)).toMatch(/^[A-Z][^_]*[.]$/);
  const kinds = new Set(steps.map(({ kind }) => kind));
  return { player, minutes: simulation.state.tick / 1200, kinds };
}

type Game = ConstructorParameters<typeof Simulation>[0];

/** With as much cargo as the Gate holds. */
export const obeyUntilStage = (game: Game, stage: number, leavesEarly = false): Player =>
  obeyUntil(
    new ObedientPlayer(game, leavesEarly),
    (simulation) => engineOf(simulation).stage >= stage,
    5,
  );

/** Without waiting for cargo. */
export const obeyUntilPlace = (game: Game, place: number): Player =>
  obeyUntil(
    new ObedientPlayer(game, true),
    ({ state }) => state.journey?.place === place,
    // Nothing is fast here.
    20,
  );
