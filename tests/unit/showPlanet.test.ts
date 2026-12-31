import { expect, it } from 'vitest';
import { planetIn } from '../../src/app/showPlanet';
import { makeSystem } from '../../src/world/system';

it('reads from the address which planet of which system to show', () => {
  const system = makeSystem(4);
  expect(planetIn('?planet=4')).toEqual({ system, planet: 0 });
  expect(planetIn('?planet=4&place=6')).toEqual({ system, planet: 5 });
  for (const address of [
    '',
    '?planet=',
    '?planet=0',
    '?planet=1.5',
    '?planet=x',
    '?planet=1000000',
  ])
    expect(planetIn(address)).toBeNull();
  for (const place of ['0', '7', 'x']) expect(planetIn(`?planet=4&place=${place}`)).toBeNull();
});
