import { expect, test } from 'vitest';
import { SEED } from './factory';
import { playObediently } from './obedientPlayer';

test('someone who does only what the guide says completes every stage', () => {
  const { texts, ends, built } = playObediently(SEED);
  expect(ends).toHaveLength(15);
  for (const type of ['soul_forge', 'infernal_pole', 'maw', 'demon_forge', 'ward'] as const)
    expect(built).toContain(type);
  console.info([...texts, `The stages end after ${ends.join(', ')} minutes`].join('\n'));
}, 300_000);
