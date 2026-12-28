import { expect, test } from 'vitest';
import { Tools } from '../../src/game/tools';
import { Simulation } from '../../src/simulation/simulation';

test('a click that builds or demolishes nothing is refused, once', () => {
  const simulation = new Simulation(1);
  let refusals = 0;
  const tools = new Tools(
    simulation,
    () => undefined,
    () => (refusals += 1),
  );
  const click = (x: number, y: number) => {
    tools.hover({ x, y });
    tools.press();
    tools.release();
    simulation.applyCommands();
  };
  const { x, y } = simulation.world.engineSite;

  click(x, y);
  expect(refusals).toBe(0);
  // On top of the Engine.
  tools.chooseBuilding('conveyor');
  click(x, y);
  expect(refusals).toBe(1);
  click(x, y - 2);
  expect(refusals).toBe(1);
  // The Engine cannot be demolished, but a conveyor can.
  tools.toggleDemolish();
  click(x, y);
  expect(refusals).toBe(2);
  click(x, y - 2);
  expect(refusals).toBe(2);
});
