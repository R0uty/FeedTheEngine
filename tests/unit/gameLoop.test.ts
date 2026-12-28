import { describe, expect, test } from 'vitest';
import { GameLoop } from '../../src/app/gameLoop';
import type { HudModel } from '../../src/shared/hud';
import { Simulation } from '../../src/simulation/simulation';

function setup() {
  const simulation = new Simulation();
  const published: HudModel[] = [];
  const loop = new GameLoop(simulation, (hud) => published.push(hud));
  /** Runs frames every 10 ms, from `from` up to and including `to`. */
  const run = (from: number, to: number) => {
    for (let now = from; now <= to; now += 10) loop.frame(now);
  };
  return { simulation, published, loop, run };
}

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
    simulation.enqueue({ type: 'rename_factory', name: 'Vault Nine' });
    run(1010, 2000);
    expect(simulation.state).toEqual({ tick: 20, factoryName: 'Vault Nine' });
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
    expect(published.at(-1)).toEqual({ tick: 0, paused: true });
  });
});
