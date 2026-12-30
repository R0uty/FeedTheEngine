import { expect, test } from 'vitest';
import { generateWorld } from '../../src/world/generateWorld';
import { playObediently } from './obedientPlayer';

// In a file of its own, so that it runs beside the others. It takes over half a minute.
test('the guide leads to the end on a round planet: highlands, even ore', () => {
  const game = { seed: 7, map: 'round' } as const;
  expect(generateWorld(game.seed, 'home', 'round').character).toEqual({
    terrain: 'highlands',
    ore: 'even',
  });
  expect(playObediently(game, 130_000).ends).toHaveLength(15);
}, 300_000);
