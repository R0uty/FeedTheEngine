import { describe, expect, it } from 'vitest';
import {
  makePieces,
  moved,
  PIECE_STRIDE,
  turned,
  type Piece,
  type Pieces,
  type Vector,
} from '../../src/game/render/pieces';

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 977);

const sub = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The corners of some triangles: which way each lies, and how deep. */
function trianglesOf({ corners, triangles }: Pieces, first: number, count: number) {
  const at = (i: number) => {
    const from = (triangles[first + i] ?? 0) * PIECE_STRIDE;
    const [x = 0, y = 0, z = 0] = corners.subarray(from, from + 3);
    return { way: [x, y, z] as Vector, depth: corners[from + 9] ?? 0 };
  };
  return Array.from({ length: count / 3 }, (_, i) => [at(i * 3), at(i * 3 + 1), at(i * 3 + 2)]);
}
const groundOf = (all: Pieces, { first, rock, ground }: Piece) =>
  trianglesOf(all, first + rock, ground).map((corners) => corners.map(({ way }) => way)) as [
    Vector,
    Vector,
    Vector,
  ][];
const nameOf = (at: Vector) => at.map((part) => part.toFixed(6)).join();

describe('the pieces of a ball', () => {
  it('cover all of it, once, whatever the seed', () => {
    for (const seed of SEEDS) {
      const all = makePieces(seed);
      let [area, folded] = [0, 0];
      // Each side of a triangle has to be that of one other, which goes along it the other way.
      const sides = new Map<string, number>();
      for (const piece of all.pieces)
        for (const [a, b, c] of groundOf(all, piece)) {
          const volume = dot(a, cross(b, c));
          const part = 2 * Math.atan2(volume, 1 + dot(a, b) + dot(b, c) + dot(c, a));
          area += part;
          // At a jagged border a triangle may lie face down. It is not drawn, and others cover its place:
          // less those that lie face down, every place is covered once.
          if (part < 0) folded -= part;
          for (const [from, to] of [
            [a, b],
            [b, c],
            [c, a],
          ] as const) {
            const [one, other] = [nameOf(from), nameOf(to)];
            const [name, way] = one < other ? [`${one} ${other}`, 1] : [`${other} ${one}`, -1];
            sides.set(name, (sides.get(name) ?? 0) + way);
          }
        }
      expect(area).toBeCloseTo(4 * Math.PI, 3);
      expect(folded / area).toBeLessThan(0.005);
      expect([...sides.values()].filter((left) => left !== 0)).toEqual([]);
    }
  });

  it('are closed below by rock that hides what is behind', () => {
    const all = makePieces(3);
    for (const piece of all.pieces) {
      // The volume of a closed body is the same wherever it is counted from.
      const volumeFrom = (origin: Vector) =>
        trianglesOf(all, piece.first, piece.rock + piece.ground)
          .map((corners) =>
            corners.map(({ way, depth }) =>
              sub(way.map((part) => part * (1 - 0.085 * depth)) as unknown as Vector, origin),
            ),
          )
          .reduce((sum, [a, b, c]) => sum + (a && b && c ? dot(a, cross(b, c)) / 6 : 0), 0);
      const volume = volumeFrom([0, 0, 0]);
      expect(volume).toBeGreaterThan(0);
      expect(volumeFrom([5, -3, 2])).toBeCloseTo(volume, 4);
    }
  });

  it('are the same for the same seed, and smaller where the cracks begin', () => {
    // Not `toEqual`, which would print all the numbers for minutes.
    const textOf = (seed: number) => {
      const { corners, triangles, pieces } = makePieces(seed);
      return [corners.join(), triangles.join(), JSON.stringify(pieces)].join();
    };
    expect(textOf(5) === textOf(5)).toBe(true);
    expect(textOf(5) === textOf(6)).toBe(false);
    const { pieces } = makePieces(5);
    const mean = (some: readonly Piece[]) =>
      some.reduce((sum, { radius }) => sum + radius, 0) / some.length;
    expect(mean(pieces.filter(({ angle }) => angle < 0.5))).toBeLessThan(
      0.75 * mean(pieces.filter(({ angle }) => angle > 1.5)),
    );
  });
});

describe('a piece on its way', () => {
  const { pieces } = makePieces(11);
  const placeOf = (piece: Piece, opening: number, falling: number) => {
    const { turn, move } = moved(piece, { opening, falling });
    const at = turned(turn, piece.middle);
    return at.map((part, i) => part + (move[i] ?? 0)) as unknown as Vector;
  };
  const gone = (piece: Piece, opening: number, falling: number) =>
    Math.hypot(...sub(placeOf(piece, opening, falling), piece.middle));

  it('lies exactly where it was before the cracks reach it', () => {
    for (const piece of pieces) {
      const { turn, move } = moved(piece, { opening: 0, falling: 0 });
      expect(turn.map((part) => part + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      expect(Math.hypot(...move)).toBe(0);
    }
    const [first, last] = [pieces[0], pieces.at(-1)];
    if (!first || !last) throw new Error('No pieces');
    expect(gone(first, 0.3, 0)).toBeGreaterThan(0);
    expect(gone(last, 0.3, 0)).toBe(0);
  });

  it('never jumps, and flies off first and farthest where the cracks began', () => {
    const steps = 400;
    for (const piece of pieces) {
      let last = piece.middle;
      for (let i = 1; i <= 2 * steps; i++) {
        const at = placeOf(piece, Math.min(i / steps, 1), Math.max(i / steps - 1, 0));
        expect(Math.hypot(...sub(at, last))).toBeLessThan(0.02);
        last = at;
      }
      // All of them away from the middle, but never as far as the camera.
      expect(Math.hypot(...last)).toBeGreaterThan(1.25);
      expect(Math.hypot(...last)).toBeLessThan(3.2);
    }
    const mean = (some: readonly Piece[], falling: number) =>
      some.reduce((sum, piece) => sum + gone(piece, 1, falling), 0) / some.length;
    const [near, far] = [
      pieces.filter(({ angle }) => angle < 0.7),
      pieces.filter(({ angle }) => angle > 2.4),
    ];
    expect(mean(near, 0.2)).toBeGreaterThan(5 * mean(far, 0.2));
    expect(mean(near, 1)).toBeGreaterThan(1.5 * mean(far, 1));
  });
});
