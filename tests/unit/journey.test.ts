import { describe, expect, test } from 'vitest';
import { PARTS_PER_TILE } from '../../src/data/corruption';
import { ENGINE_STAGES } from '../../src/data/engine';
import { PLACES } from '../../src/data/journey';
import { engineReach } from '../../src/data/kinds';
import {
  insightLeft,
  isBuildingOpen,
  isOffered,
  isRecipeOpen,
  offeredRecipes,
  recipeOpenedBy,
  type Progress,
} from '../../src/data/progression';
import { RECIPES } from '../../src/data/recipes';
import { TECHNOLOGIES } from '../../src/data/technologies';
import { systemAround } from '../../src/world/system';
import { engineLevel, frameOf } from '../../src/game/look';
import { MACHINE_TYPES } from '../../src/shared/building';
import { TECHNOLOGY_IDS } from '../../src/shared/technology';
import { middleOf } from '../../src/simulation/corruption';
import { currentStage, engineRoomFor, feedEngine } from '../../src/simulation/engine';
import { progressOf } from '../../src/ui/Saves';
import { Simulation } from '../../src/simulation/simulation';
import type { EngineState } from '../../src/simulation/state';
import {
  build,
  editState,
  engineOf,
  hash,
  machine,
  machineAt,
  PLENTY,
  run,
  SEED,
  ticks,
} from './factory';

const journey = () => new Simulation({ seed: 5, map: 'round', rules: 'journey' });

/** A journey whose Engine has had so many stages. */
const fedTo = (stage: number, place = 0) =>
  editState(journey(), (state) => {
    if (state.journey) state.journey.place = place;
    for (const b of state.planets.home.buildings)
      if (b.type === 'engine')
        Object.assign(b, { stage, from: PLACES[place]?.from, until: PLACES[place]?.until });
  });

const engineAt = (stage: number, from: number, until: number): EngineState => ({
  id: 1,
  type: 'engine',
  x: 124,
  y: 124,
  rotation: 0,
  stage,
  from,
  until,
  delivered: {},
  totals: {},
});

describe('the rules', () => {
  test('a new journey starts on Cinder and is fed six stages', () => {
    const { state, engineProgress } = journey();
    expect(state.journey).toEqual({
      place: 0,
      system: systemAround(5, state.look),
      planet: 0,
      countdown: null,
      arrived: 0,
      before: { extracted: {}, crafted: {}, consumed: {}, delivered: {}, lost: {} },
      left: null,
    });
    expect(state.journey?.system.planets[0]?.name).toBe('Cinder');
    expect(engineOf(journey())).toMatchObject({ stage: 0, from: 0, until: 6 });
    expect(engineProgress).toMatchObject({ stage: 0, from: 0, until: 6, place: 0 });
  });

  test('without rules a game is linked, and fed all stages', () => {
    for (const from of [SEED, { seed: 5, map: 'round' }] as const) {
      const simulation = new Simulation(from);
      expect(simulation.state.journey).toBeNull();
      expect(engineOf(simulation)).toMatchObject({ from: 0, until: ENGINE_STAGES.length });
      expect(simulation.progress.place).toBeNull();
    }
  });

  test('the places follow on from each other', () => {
    PLACES.forEach(({ from, until }, i) => {
      expect(from).toBe(PLACES[i - 1]?.until ?? 0);
      expect(until).toBeGreaterThan(from);
    });
  });
});

describe('the Engine', () => {
  test('an Engine that had its last stage takes any number of what it asked for', () => {
    const simulation = fedTo(6);
    ticks(simulation, 5);
    expect(engineOf(simulation).stage).toBe(6);
    expect(simulation.engineProgress.demand).toEqual([]);

    const statistics = { extracted: {}, crafted: {}, consumed: {}, delivered: {}, lost: {} };
    const engine = engineAt(6, 0, 6);
    expect(currentStage(engine)).toBeUndefined();
    expect(engineRoomFor(engine, 'relay')).toBe(Infinity);
    for (let i = 0; i < 500; i++) expect(feedEngine(engine, 'relay', statistics)).toBe(true);
    expect(engine).toMatchObject({ stage: 6, delivered: {}, totals: { relay: 500 } });
    expect(feedEngine(engine, 'soul_essence', statistics)).toBe(false);
  });

  test('on the second planet it no longer takes what only the first one was asked for', () => {
    expect(currentStage(engineAt(6, 6, 12))?.name).toBe('Exhumation');
    expect(engineRoomFor(engineAt(12, 6, 12), 'fettered_core')).toBe(Infinity);
    expect(engineRoomFor(engineAt(12, 6, 12), 'relay')).toBe(0);
  });

  test('its picture runs through all levels on each planet', () => {
    const source = { itemMovement: () => [], powerOf: () => 0, isDelivering: () => false };
    const picture = (engine: EngineState) =>
      frameOf(engine, source as unknown as Parameters<typeof frameOf>[1], 0);
    expect([6, 7, 9, 12].map((stage) => picture(engineAt(stage, 6, 12)))).toEqual([
      'engine-0',
      'engine-3',
      'engine-8',
      'engine-15',
    ]);
    expect(engineLevel(engineAt(6, 0, 6))).toBe(15);
    for (let stage = 0; stage <= 15; stage++)
      expect(picture(engineAt(stage, 0, 15))).toBe(`engine-${stage}`);
  });

  test('its reach grows with every stage it had here', () => {
    expect([0, 1, 2, 6].map((stages) => engineReach(stages))).toEqual([0, 10, 13, 25]);
  });
});

describe('the corruption of the Engine', () => {
  const reachOf = ({ state }: Simulation) =>
    state.planets.home.corruption.map(({ reach }) => reach / PARTS_PER_TILE);
  /** With its corruption already at so many tiles. */
  const corrupted = (simulation: Simulation, tiles: number) =>
    editState(simulation, (state) => {
      const { x, y } = middleOf(engineOf(simulation));
      state.planets.home.corruption = [{ x, y, reach: tiles * PARTS_PER_TILE }];
    });
  const knowing = (simulation: Simulation) =>
    editState(simulation, (state) => {
      state.technologies = ['containment_order'];
    });

  test('the Engine corrupts more with every stage', () => {
    const first = fedTo(1);
    ticks(first, 2999);
    expect(reachOf(first)[0]).toBeLessThan(10);
    ticks(first, 1);
    expect(reachOf(first)).toEqual([10]);
    expect(first.state.planets.home.corruption[0]).toMatchObject(middleOf(engineOf(first)));
    ticks(first, 100);
    expect(reachOf(first)).toEqual([10]);

    const sixth = corrupted(fedTo(6), 10);
    ticks(sixth, 4500);
    expect(reachOf(sixth)).toEqual([25]);
    ticks(sixth, 100);
    expect(reachOf(sixth)).toEqual([25]);
  });

  test('it never recedes, also when Containment Order is known', () => {
    const simulation = knowing(corrupted(fedTo(6), 25));
    ticks(simulation, 600);
    expect(reachOf(simulation)).toEqual([25]);
    const loaded = new Simulation(JSON.parse(JSON.stringify(simulation.state)));
    ticks(simulation, 100);
    ticks(loaded, 100);
    expect(hash(loaded)).toBe(hash(simulation));
    // The ground of a Demon Engine that is gone still clears.
    const other = editState(simulation, (state) => {
      state.planets.home.corruption.push({ x: 100, y: 100, reach: 14 * PARTS_PER_TILE });
    });
    ticks(other, 600);
    expect(reachOf(other)).toEqual([25, 13]);
  });

  test('there is none before the first stage, nor under linked rules', () => {
    const linked = editState(new Simulation({ seed: 5, map: 'round' }), (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = 6;
    });
    // Nothing was completed yet on the second planet.
    for (const simulation of [journey(), fedTo(6, 1), linked]) {
      ticks(simulation, 100);
      expect(simulation.state.planets.home.corruption).toEqual([]);
    }
  });

  test('the guide does not ask for a Ward that is not open', () => {
    const stocked = editState(fedTo(4), (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'core') b.stock = { ...PLENTY };
    });
    const { x = 0, y = 0 } = stocked.world.startDeposits.iron_ore ?? {};
    build(stocked, machine('extractor', x, y));
    // Nothing else is left to do: all that the stage asks for is there, and nothing can be bought.
    const simulation = editState(corrupted(stocked, 25), (state) => {
      state.technologies = [...TECHNOLOGY_IDS];
      for (const b of state.planets.home.buildings) {
        if (b.type === 'engine') b.delivered = { ...ENGINE_STAGES[b.stage]?.demand };
        if (b.type === 'core') delete b.stock.fettered_core;
        if (b.type === 'extractor') b.crafting = true;
      }
    });
    expect(simulation.ground.affects(machineAt(simulation, x, y))).toBe(true);
    expect(simulation.guide.kind).not.toBe('ward');
  });
});

test('the list of saves names no stage that belongs to another planet', () => {
  const save = { key: 'auto-1', order: 1, savedAt: 0, tick: 1200, problem: null };
  expect(progressOf({ ...save, stage: 5, place: 0 })).toBe('Resonance · 1 min');
  expect(progressOf({ ...save, stage: 6, place: 0 })).toBe('All stages there complete · 1 min');
  expect(progressOf({ ...save, stage: 6, place: 1 })).toBe('Exhumation · 1 min');
  expect(progressOf({ ...save, stage: 12, place: 1 })).toMatch(/^All stages there complete/);
  expect(progressOf({ ...save, stage: 12 })).toBe('Landfall · 1 min');
  expect(progressOf({ ...save, stage: 15 })).toBe('All stages complete · 1 min');
});

describe('what is offered', () => {
  const at = (stage: number, place: number | null): Progress => ({
    stage,
    technologies: [],
    place,
  });

  test('a journey does not offer barges and heaters', () => {
    for (const type of ['barge_pad', 'heater'] as const) {
      expect(isBuildingOpen(type, at(12, 1))).toBe(false);
      expect(isBuildingOpen(type, at(12, null))).toBe(true);
    }
    expect(isBuildingOpen('ward', at(12, 1))).toBe(true);
    // Also refused when there is Insight enough.
    for (const simulation of [journey(), fedTo(6)])
      for (const technologyId of ['deeper_holds', 'banked_embers'])
        expect(run(simulation, { type: 'research', technologyId })).toEqual({
          ok: false,
          reason: 'locked',
        });
  });

  test('a journey does not offer what is made of Still Iron, which lies on Rime', () => {
    const closed = ['extract_still_iron', 'awaken_iron', 'devour_still_iron'];
    expect(Object.keys(RECIPES).filter((id) => !isRecipeOpen(id, at(15, 1)))).toEqual(
      expect.arrayContaining(closed),
    );
    for (const id of closed) expect(isRecipeOpen(id, at(15, null))).toBe(true);
    const choice = (progress: Progress) => offeredRecipes('soul_forge', progress).map(([id]) => id);
    // Those that open later are shown, with when they do.
    expect(choice(at(6, 1))).toEqual(['refine_essence', 'forge_soulsteel', 'forge_fettered_core']);
    expect(choice(at(6, null))).toEqual([...choice(at(6, 1)), 'awaken_iron']);
  });

  test('every recipe that a journey offers can be opened in it', () => {
    const last = PLACES.at(-1)?.until ?? 0;
    const offered = MACHINE_TYPES.flatMap((type) => offeredRecipes(type, at(0, 0)));
    expect(offered).toHaveLength(Object.keys(RECIPES).length - 3);
    for (const [id] of offered) {
      const opened = recipeOpenedBy(id);
      if (opened.by === 'stage') expect(opened.stage, id).toBeLessThan(last);
      if (opened.by === 'technology')
        expect(isOffered('journey', TECHNOLOGIES[opened.technology].rules), id).toBe(true);
    }
  });

  test('what is offered costs what the stages give', () => {
    const cost = (rules: 'linked' | 'journey') =>
      TECHNOLOGY_IDS.filter((id) => isOffered(rules, TECHNOLOGIES[id].rules)).reduce(
        (sum, id) => sum + TECHNOLOGIES[id].insight,
        0,
      );
    expect(insightLeft(at(12, 1))).toBe(18);
    expect(cost('journey')).toBe(18);
    expect(insightLeft(at(15, null))).toBe(22);
    expect(cost('linked')).toBe(22);
  });

  test('the guide does not send anyone to buy what is not offered', () => {
    const known = editState(fedTo(12, 1), (state) => {
      state.technologies = TECHNOLOGY_IDS.filter(
        (id) => id !== 'rationing' && isOffered('journey', TECHNOLOGIES[id].rules),
      );
    });
    expect(known.insight).toBe(2);
    expect(known.guide).toEqual({ kind: 'research', insight: 2 });
    expect(run(known, { type: 'research', technologyId: 'rationing' })).toEqual({ ok: true });
    // More Insight than there is in a journey, enough for what is not offered.
    const spare = editState(known, (state) => {
      for (const b of state.planets.home.buildings) if (b.type === 'engine') b.stage = 15;
    });
    expect(spare.insight).toBeGreaterThanOrEqual(2);
    expect(spare.guide).toEqual({ kind: 'done' });
  });
});
