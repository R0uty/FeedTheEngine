import { describe, expect, test } from 'vitest';
import { Simulation, type CommandResult } from '../../src/simulation/simulation';

describe('Simulation', () => {
  test('counts ticks', () => {
    const simulation = new Simulation();
    simulation.tick();
    simulation.tick();
    expect(simulation.state.tick).toBe(2);
  });

  test('applies a queued command at the next tick, not before', () => {
    const simulation = new Simulation();
    const before = simulation.state.factoryName;
    simulation.enqueue({ type: 'rename_factory', name: 'Vault Nine' });
    expect(simulation.state.factoryName).toBe(before);
    simulation.tick();
    expect(simulation.state.factoryName).toBe('Vault Nine');
  });

  test('applies commands without advancing time, as needed while paused', () => {
    const simulation = new Simulation();
    simulation.enqueue({ type: 'rename_factory', name: 'Vault Nine' });
    simulation.applyCommands();
    expect(simulation.state).toEqual({ tick: 0, factoryName: 'Vault Nine' });
  });

  test('applies commands once, in the order received', () => {
    const simulation = new Simulation();
    const results: CommandResult[] = [];
    simulation.enqueue({ type: 'rename_factory', name: 'First' }, (r) => results.push(r));
    simulation.enqueue({ type: 'rename_factory', name: 'Second' }, (r) => results.push(r));
    simulation.tick();
    simulation.tick();
    expect(simulation.state.factoryName).toBe('Second');
    expect(results).toEqual([{ ok: true }, { ok: true }]);
  });

  test('rejects an invalid command with a reason and leaves the state alone', () => {
    const simulation = new Simulation();
    const before = { ...simulation.state };
    const results: CommandResult[] = [];
    simulation.enqueue({ type: 'rename_factory', name: '  ' }, (r) => results.push(r));
    simulation.applyCommands();
    expect(results).toEqual([{ ok: false, reason: 'name_empty' }]);
    expect(simulation.state).toEqual(before);
  });
});
