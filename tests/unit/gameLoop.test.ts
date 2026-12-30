import { describe, expect, test } from 'vitest';
import { GameLoop } from '../../src/app/gameLoop';
import type { HudModel } from '../../src/shared/hud';
import { Simulation } from '../../src/simulation/simulation';
import { COUNTDOWN_TICKS, GATE } from '../../src/data/journey';
import { editState, placed, run } from './factory';
import { corrupted, editGate, withGate } from './gateSite';

function setup(simulation = new Simulation(1)) {
  const published: HudModel[] = [];
  const selection: { id: number | null } = { id: null };
  const loop = new GameLoop(
    simulation,
    () => selection.id,
    (hud) => published.push(hud),
  );
  /** Runs frames every 10 ms, from `from` up to and including `to`. */
  const run = (from: number, to: number) => {
    for (let now = from; now <= to; now += 10) loop.frame(now);
  };
  return { simulation, selection, published, loop, run };
}

/** A game whose countdown has so many ticks left. */
function leaving(countdown: number): Simulation {
  const built = editGate(withGate().simulation, (gate) => {
    gate.built = { ...GATE.cost };
  });
  expect(run(built, { type: 'overload' })).toEqual({ ok: true });
  return editState(built, (state) => {
    if (state.journey) state.journey.countdown = countdown;
  });
}

describe('GameLoop at the end of a countdown', () => {
  function watch(simulation: Simulation) {
    const published: HudModel[] = [];
    let calls = 0;
    const loop = new GameLoop(
      simulation,
      () => null,
      (hud) => published.push(hud),
      undefined,
      undefined,
      () => (calls += 1),
    );
    return { loop, published, calls: () => calls };
  }

  test('says so once and ticks no further, also at 4x', () => {
    const simulation = leaving(10);
    const { tick } = simulation.state;
    const { loop, published, calls } = watch(simulation);
    loop.setSpeed(4);
    loop.frame(0);
    // Two frames with ten ticks to do each.
    loop.frame(120);
    expect(calls()).toBe(0);
    loop.frame(240);
    expect(calls()).toBe(1);
    expect(published.at(-1)?.journey).toMatchObject({ place: 0, countdown: 0 });
    for (let now = 250; now < 5000; now += 10) loop.frame(now);
    expect(calls()).toBe(1);
    expect(simulation.isLeaving).toBe(true);
    expect(simulation.state.tick).toBe(tick + 10);
  });

  test('says so in the first frame of a game that was saved at that moment', () => {
    const { loop, calls } = watch(leaving(0));
    loop.setHidden(true);
    loop.frame(0);
    expect(calls()).toBe(0);
    loop.setHidden(false);
    loop.frame(10);
    expect(calls()).toBe(1);
  });

  test('still answers commands', () => {
    const simulation = leaving(0);
    const { loop } = watch(simulation);
    loop.frame(0);
    const results: unknown[] = [];
    simulation.enqueue({ type: 'overload' }, (result) => results.push(result));
    loop.frame(10);
    expect(results).toEqual([{ ok: false, reason: 'already_leaving' }]);
  });
});

describe('GameLoop', () => {
  test('advances the simulation 20 times per second', () => {
    const { simulation, run } = setup();
    run(5000, 6000);
    expect(simulation.state.tick).toBe(20);
  });

  test('stops time while hidden and does not catch up on return', () => {
    const { simulation, loop, run } = setup();
    run(0, 1000);
    loop.setHidden(true);
    run(1010, 2000);
    expect(simulation.state.tick).toBe(20);
    loop.setHidden(false);
    loop.frame(60_000);
    expect(simulation.state.tick).toBe(20);
    loop.frame(60_050);
    expect(simulation.state.tick).toBe(21);
  });

  test('stops time while paused but still applies commands', () => {
    const { simulation, loop, run } = setup();
    run(0, 1000);
    loop.togglePause();
    simulation.enqueue({
      type: 'place_buildings',
      placements: [{ type: 'furnace', x: 108, y: 108, rotation: 0 }],
    });
    run(1010, 2000);
    expect(simulation.state.tick).toBe(20);
    expect(placed(simulation)).toHaveLength(1);
    loop.togglePause();
    run(2010, 3000);
    expect(simulation.state.tick).toBe(40);
  });

  test('publishes the HUD at most 5 times per second', () => {
    const { published, run } = setup();
    run(0, 990);
    expect(published).toHaveLength(5);
  });

  test('publishes a pause change at once', () => {
    const { published, loop } = setup();
    loop.frame(0);
    loop.togglePause();
    expect(published.at(-1)).toMatchObject({ tick: 0, paused: true });
  });

  test('choosing a speed changes the rate, shows at once and resumes', () => {
    const { simulation, published, loop, run } = setup();
    loop.frame(0);
    loop.togglePause();
    loop.setSpeed(4);
    expect(published.at(-1)).toMatchObject({ speed: 4, paused: false });
    run(10, 1000);
    expect(simulation.state.tick).toBe(80);
  });

  test('reports the selected building and the Engine', () => {
    const { published, selection, loop } = setup();
    loop.frame(0);
    expect(published.at(-1)).toMatchObject({
      inspection: null,
      engine: { stage: 0, demand: [{ item: 'iron_plate', delivered: 0, needed: 100 }] },
    });
    selection.id = 1;
    loop.publishNow();
    expect(published.at(-1)?.inspection).toEqual({ kind: 'engine', id: 1 });
  });

  test('says nothing of a journey in a linked game', () => {
    const { published, loop } = setup();
    loop.frame(0);
    expect(published.at(-1)?.journey).toBeNull();
  });

  test('says where the journey is, what the Gate holds, and what is left of the countdown', () => {
    const none = setup(corrupted());
    none.loop.frame(0);
    expect(none.published.at(-1)?.journey).toEqual({
      ...{
        place: 0,
        name: 'Cinder',
        kind: 'ordinary',
        countdown: null,
        problem: 'no_gate',
        cargo: [],
      },
    });
    const built = editGate(withGate().simulation, (gate) => {
      gate.built = { ...GATE.cost };
      gate.cargo = { relay: 3, steel: 340 };
    });
    const { simulation, published, loop, run } = setup(built);
    loop.frame(0);
    const cargo = [
      { item: 'relay', count: 3 },
      { item: 'steel', count: 340 },
    ];
    const here = { place: 0, name: 'Cinder', kind: 'ordinary', cargo };
    expect(published.at(-1)?.journey).toEqual({ ...here, countdown: null, problem: null });
    loop.togglePause();
    simulation.enqueue({ type: 'overload' });
    // It stands still while paused.
    run(10, 2000);
    const leaving = { ...here, problem: 'already_leaving' };
    expect(published.at(-1)?.journey).toEqual({ ...leaving, countdown: COUNTDOWN_TICKS });
    loop.togglePause();
    run(2010, 3000);
    loop.publishNow();
    expect(published.at(-1)?.journey).toEqual({ ...leaving, countdown: COUNTDOWN_TICKS - 20 });
  });
});
