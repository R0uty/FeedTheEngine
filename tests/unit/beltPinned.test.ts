import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import type { Tile } from '../../src/shared/building';
import type { PlanetKind } from '../../src/shared/planet';
import { landOn, makePlanet } from '../../src/world/belt';
import { judge } from '../../src/world/landing';

const MOVED = `The ground of a belt has changed, or where the Engine can land, which decides the ground.
Saved factories would stand on other ground. Never store a new hash for that.
Keep the old rule for old saves and raise SAVE_VERSION: docs/ARCHITECTURE.md, Persistence`;

/** All that the generator and the landing decide. */
function groundOf(kind: PlanetKind, seed: number, at: Tile): string {
  const world = landOn(makePlanet(seed, kind), at);
  const { grid, scars, coreSite, engineSite, startDeposits, distantDeposits } = world;
  const hash = createHash('sha256');
  for (let y = 0; y < grid.height; y++)
    for (let x = 0; x < grid.width; x++)
      hash.update(`${world.terrainAt(x, y)} ${world.depositAt(x, y)},`);
  const sites = Object.entries(startDeposits).sort(([a], [b]) => (a < b ? -1 : 1));
  const { crystal, soul_essence: graves } = distantDeposits;
  return hash
    .update(JSON.stringify([scars, coreSite, engineSite, sites, crystal, graves]))
    .digest('hex');
}

// Chosen so that a small change of any number for belts moves at least one of them, be it in LANDING,
// landingShare, LOST_WITHIN, character.ts, start.ts, belt.ts or kinds.ts. All but one: fewer TRIES
// would not be noticed, as no known planet needs even half of them.
test.each<[PlanetKind, number, Tile, string]>([
  [
    'ordinary',
    333418,
    { x: 218, y: 34 },
    '2465d67c5f193e35e2fb3d53bf71da023fb452f291a559641ddb756c1c9e86da',
  ],
  [
    'rich',
    155357,
    { x: 58, y: 54 },
    '02087bd4fca8e193b8d159e9dd6c36a8499e934f29a5693d912d29ea87f0624f',
  ],
  [
    'rich',
    326,
    { x: 334, y: 58 },
    'bbbf5cddb9f17a164660387818009ef10c0ed71534267d2cf65ef9bdab610b9a',
  ],
  [
    'crystal',
    982134,
    { x: 250, y: 78 },
    'd783fd808f33037de837ed79f8bb175473f4b92cafb32ac034feba01f490b30a',
  ],
  [
    'burial',
    277059,
    { x: 326, y: 78 },
    'a7965595cfd9509b07174708cf4c6b21c075ce72db0e9170aa2f9c14d45e93b7',
  ],
  [
    'quiet',
    270918,
    { x: 194, y: 34 },
    '7fc31005d487ab7836b1d8ee4b2c3d499f1f0bbddd02346e05223c11f21eefcf',
  ],
  [
    'scarred',
    202793,
    { x: 14, y: 78 },
    '6b8d3fdc9b0d9bd2728702f599b189a7d9cadb6ba9b5f6a8364cdb53da8779dd',
  ],
])('the ground of a belt never moves: %s, number %i', (kind, seed, at, expected) => {
  expect(groundOf(kind, seed, at), MOVED).toBe(expected);
  // The verdicts decide which try becomes the planet.
  expect(judge(makePlanet(seed, kind), at).ok, MOVED).toBe(true);
});
