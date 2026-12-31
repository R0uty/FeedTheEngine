import { TILE_SIZE as TILE } from '../../shared/grid';
import { airBefore } from './ballLight';
import type { Context, Vertices } from './context';
import { BELT, canvasSize, groundUnder, rowUnder, type BallView } from './projection';

/**
 * What can be seen of a ball: its belt, its caps, the rows where these fray into it, and the sky. The
 * belt is `even` where the place on the map need not be found anew for each pixel. That takes much of the
 * time without a graphics card.
 */
export const PARTS = ['even', 'belt', 'cap', 'fray', 'sky'] as const;
export type Part = (typeof PARTS)[number];

/** Rows of the belt that lie partly under a cap. */
export const FRAYED = 3;
/** The screen is looked at in squares of about so many pixels. */
const SQUARE = 32;
/** Even squares may be so many times as large. */
const LARGER = 4;
/** So many pixels may the ground in an even square be off its place. */
export const OFF = 0.1;
/** So far may the share of the air and the scale be off in the middle of it. */
const HAZY = 0.004;
const UNEVEN = 0.02;

/** In pixels of the canvas, from its upper left corner. */
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * A square in which the place on the map is a simple sum of where a pixel is in it: x and y from -1 to 1
 * towards the right and the bottom. The numbers are pairs of world pixels, counted from the corner of
 * the tile that the camera looks at, for 1, x, y, xx, yy and xy.
 */
export interface Even extends Rect {
  readonly sum: readonly number[];
}

type Exact = Exclude<Part, 'even'>;
export type Parts = Record<Exact, Rect[]> & { even: Even[] };

/**
 * Where on the screen each part lies. A little more than it needs, but never less. Without a graphics
 * card, a pixel that a shader leaves out costs as much as one that it draws. With one, looking for even
 * squares would take longer than they save.
 */
export function partsOf(view: BallView, hasEven: boolean): Parts {
  const { width, height } = canvasSize(view);
  const columns = Math.ceil(view.width / SQUARE);
  const lines = Math.ceil(view.height / SQUARE);
  const xOf = (column: number) => Math.round((column / columns) * width);
  const yOf = (line: number) => Math.round((line / lines) * height);
  const rectOf = (line: number, column: number, size: number): Rect => ({
    left: xOf(column),
    top: yOf(line),
    right: xOf(Math.min(column + size, columns)),
    bottom: yOf(Math.min(line + size, lines)),
  });
  const known: ReturnType<typeof rowUnder>[] = [];
  const cornerAt = (line: number, column: number) =>
    (known[line * (columns + 1) + column] ??= rowUnder(
      view,
      (xOf(column) * view.width) / width,
      (yOf(line) * view.height) / height,
    ));
  const parts: Parts = { even: [], belt: [], cap: [], fray: [], sky: [] };
  const add = (part: Exact, rect: Rect) => {
    const last = parts[part].at(-1);
    // Neighbours become one.
    if (last?.top === rect.top && last.right === rect.left)
      parts[part][parts[part].length - 1] = { ...last, right: rect.right };
    else parts[part].push(rect);
  };
  /** Looks at the four quarters of what is not even. */
  const look = (line: number, column: number, size: number): void => {
    if (line >= lines || column >= columns) return;
    const rect = rectOf(line, column, size);
    const even = hasEven && evenIn(view, rect);
    if (even) parts.even.push(even);
    else if (size > 1) {
      const half = size / 2;
      for (const down of [0, half])
        for (const right of [0, half]) look(line + down, column + right, half);
    } else {
      const around = [line, line + 1].flatMap((l) => [
        cornerAt(l, column),
        cornerAt(l, column + 1),
      ]);
      for (const part of partsWithin(around)) add(part, rect);
    }
  };
  for (let line = 0; line < lines; line += LARGER)
    for (let column = 0; column < columns; column += LARGER) look(line, column, LARGER);
  return parts;
}

type Ground = NonNullable<ReturnType<typeof groundUnder>>;

/** `null` if the map bends too much there, or if anything but the clean belt may be seen. */
function evenIn(view: BallView, { left, top, right, bottom }: Rect): Even | null {
  const { width, height } = canvasSize(view);
  const [middleX, middleY] = [(left + right) / 2, (top + bottom) / 2];
  const [halfX, halfY] = [(right - left) / 2, (bottom - top) / 2];
  const at = (x: number, y: number) =>
    groundUnder(
      view,
      ((middleX + x * halfX) * view.width) / width,
      ((middleY + y * halfY) * view.height) / height,
    );
  const middle = at(0, 0);
  // Most squares that are not even are told by their middle or their first corner.
  const far = middle && at(-1, -1);
  if (!far) return null;
  const [west, east, north, south, corner] = [at(-1, 0), at(1, 0), at(0, -1), at(0, 1), at(1, 1)];
  const [northEast, southWest] = [at(1, -1), at(-1, 1)];
  if (!west || !east || !north || !south || !corner || !northEast || !southWest) return null;
  const diagonal: readonly [Ground, number, number][] = [
    [far, -1, -1],
    [corner, 1, 1],
    [northEast, 1, -1],
    [southWest, -1, 1],
  ];
  const corners = diagonal.map(([place]) => place);
  const rows = [...corners, north, south].map(({ y }) => y / TILE);
  if (Math.min(...rows) < FRAYED + 1 || Math.max(...rows) > BELT.across - FRAYED - 1) return null;
  const mean = (of: (place: Ground) => number) =>
    corners.reduce((sum, place) => sum + of(place), 0) / 4;
  const airOf = ({ sine }: Ground) => airBefore(sine);
  if (Math.abs(mean(airOf) - airOf(middle)) > HAZY) return null;
  if (Math.abs(mean(({ scale }) => scale) / middle.scale - 1) > UNEVEN) return null;

  const sumOf = (axis: 'x' | 'y') => {
    const c = middle[axis];
    const [x, y] = [(east[axis] - west[axis]) / 2, (south[axis] - north[axis]) / 2];
    const [xx, yy] = [(east[axis] + west[axis]) / 2 - c, (south[axis] + north[axis]) / 2 - c];
    const xy = (corner[axis] + far[axis] - northEast[axis] - southWest[axis]) / 4;
    // The sum meets the middles of all sides. At the corners it is off the most.
    const off = Math.max(
      ...diagonal.map(([place, u, v]) =>
        Math.abs(place[axis] - (c + x * u + y * v + xx + yy + xy * u * v)),
      ),
    );
    return { sum: [c, x, y, xx, yy, xy], off };
  };
  const [x, y] = [sumOf('x'), sumOf('y')];
  if (Math.max(x.off, y.off) > OFF * middle.scale) return null;
  const from = { x: Math.floor(view.x / TILE) * TILE, y: Math.floor(view.y / TILE) * TILE };
  const sum = x.sum.flatMap((number, i) => [
    number - (i === 0 ? from.x : 0),
    (y.sum[i] ?? 0) - (i === 0 ? from.y : 0),
  ]);
  return { left, top, right, bottom, sum };
}

/** What may be seen in a square with these corners. */
function partsWithin(corners: readonly { y: number; steep: number }[]): Exact[] {
  const isSky = corners.some(({ steep }) => steep <= 0);
  // The ball may still bulge into the square a little between two corners.
  if (corners.every(({ steep }) => steep < -0.02)) return ['sky'];
  const rows = corners.map(({ y }) => y / TILE);
  let [north, south] = [Math.min(...rows), Math.max(...rows)];
  // Between the corners, the rows bend. They do so most at the edge of the ball.
  const spare = 0.05 + (south - north) * (isSky ? 1 : 0.25);
  // Not a number if both are the pole itself.
  if (spare >= 0) [north, south] = [north - spare, south + spare];
  const end = BELT.across;
  const parts: Exact[] = [];
  if (south > 0 && north < end) parts.push('belt');
  const isFray = (from: number, to: number) => south > from && north < to;
  // The cap is drawn together with the frayed rows where both may be seen.
  if (isFray(0, FRAYED) || isFray(end - FRAYED, end)) parts.push('fray');
  else if (north < 0 || south > end) parts.push('cap');
  if (isSky) parts.push('sky');
  return parts;
}

/** The numbers of a corner of an even square: where it is on the screen and in the square, and its sum. */
const EVEN = [2, 2, 4, 4, 4] as const;

/** Fills the parts of the screen, one after the other, each with the program in use. */
export class BallScreen {
  readonly #context: Context;
  readonly #squares: Vertices;
  readonly #even: Vertices;
  readonly #ranges = Object.fromEntries(
    PARTS.map((part) => [part, { first: 0, count: 0 }]),
  ) as Record<Part, { first: number; count: number }>;

  #shown = '';

  constructor(context: Context) {
    this.#context = context;
    this.#squares = context.vertices([2]);
    this.#even = context.vertices(EVEN);
  }

  /** Works out where the parts lie. To be called before anything of this view is drawn. */
  show(view: BallView): void {
    // Most of the time the view rests.
    const name = JSON.stringify(view);
    if (name === this.#shown) return;
    this.#shown = name;
    const { gl, isSlow } = this.#context;
    const { width, height } = canvasSize(view);
    const { even, ...parts } = partsOf(view, isSlow);
    const cornersOf = ({ left, top, right, bottom }: Rect) =>
      [top, bottom].flatMap((y) =>
        [left, right].map((x) => [(x / width) * 2 - 1, 1 - (y / height) * 2]),
      );
    const squares: number[] = [];
    for (const part of ['belt', 'cap', 'fray', 'sky'] as const) {
      this.#ranges[part] = { first: squares.length / 8, count: parts[part].length };
      for (const rect of parts[part]) squares.push(...cornersOf(rect).flat());
    }
    this.#ranges.even = { first: 0, count: even.length };
    const evens = even.flatMap((square) =>
      cornersOf(square).flatMap((corner, i) => [
        ...corner,
        (i & 1) * 2 - 1,
        (i >> 1) * 2 - 1,
        ...square.sum,
      ]),
    );
    for (const [{ buffer }, numbers] of [
      [this.#squares, squares],
      [this.#even, evens],
    ] as const) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.STREAM_DRAW);
    }
  }

  has(part: Part): boolean {
    return this.#ranges[part].count > 0;
  }

  /** The program must have `IN_PARTS` as its vertex shader, for `even` one with `EVEN_CORNER`. */
  fill(part: Part): void {
    const { gl } = this.#context;
    const { first, count } = this.#ranges[part];
    if (count === 0) return;
    gl.bindVertexArray((part === 'even' ? this.#even : this.#squares).array);
    this.#context.drawQuads(first, count);
    gl.bindVertexArray(null);
  }
}

/** The vertex shader for `BallScreen`. */
export const IN_PARTS = `#version 300 es
layout(location = 0) in vec2 corner;
void main() {
  gl_Position = vec4(corner, 0.0, 1.0);
}
`;

/** GLSL: what the vertex shader for even squares is given, and passes on for `EVEN_WORLD`. */
export const EVEN_CORNER = `
layout(location = 0) in vec2 corner;
layout(location = 1) in vec2 inSquare;
layout(location = 2) in vec4 sum0;
layout(location = 3) in vec4 sum1;
layout(location = 4) in vec4 sum2;
out highp vec2 onSquare;
flat out highp vec4 first;
flat out highp vec4 second;
flat out highp vec4 third;
void passSquare() {
  onSquare = inSquare;
  first = sum0;
  second = sum1;
  third = sum2;
}
`;

/** GLSL: `vec2 evenWorld()`, the world pixels from the corner of `middleTile`, as in a `Place`. */
export const EVEN_WORLD = `
in highp vec2 onSquare;
flat in highp vec4 first;
flat in highp vec4 second;
flat in highp vec4 third;
highp vec2 evenWorld() {
  return first.xy
    + onSquare.x * (first.zw + onSquare.x * second.zw + onSquare.y * third.zw)
    + onSquare.y * (second.xy + onSquare.y * third.xy);
}
`;
