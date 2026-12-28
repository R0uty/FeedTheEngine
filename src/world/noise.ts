/** Mixes a seed and two integers into an even 32-bit value. Integer-only, so equal in every browser. */
export function hash(seed: number, x: number, y: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13) ^ x, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16) ^ y, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/** As `hash`, from 0 up to but not including 1. */
export function hashUnit(seed: number, x: number, y: number): number {
  return hash(seed, x, y) / 2 ** 32;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth noise from 0 to 1. Features are about `scale` tiles wide. */
export function valueNoise(seed: number, x: number, y: number, scale: number): number {
  const cellX = Math.floor(x / scale);
  const cellY = Math.floor(y / scale);
  const tx = smooth(x / scale - cellX);
  const ty = smooth(y / scale - cellY);
  const north = hashUnit(seed, cellX, cellY) * (1 - tx) + hashUnit(seed, cellX + 1, cellY) * tx;
  const south =
    hashUnit(seed, cellX, cellY + 1) * (1 - tx) + hashUnit(seed, cellX + 1, cellY + 1) * tx;
  return north * (1 - ty) + south * ty;
}
