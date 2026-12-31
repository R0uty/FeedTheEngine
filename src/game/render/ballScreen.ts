import { TILE_SIZE as TILE } from '../../shared/grid';
import type { Context } from './context';
import { BELT, canvasSize, rowUnder, type BallView } from './projection';

/** What can be seen of a ball: its belt, its caps, the rows where these fray into it, and the sky. */
export const PARTS = ['belt', 'cap', 'fray', 'sky'] as const;
export type Part = (typeof PARTS)[number];

/** Rows of the belt that lie partly under a cap. */
export const FRAYED = 3;
/** The screen is looked at in squares of about so many pixels. */
const SQUARE = 32;

/** In pixels of the canvas, from its upper left corner. */
export interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Where on the screen each part lies. A little more than it needs, but never less. Without a graphics
 * card, a pixel that a shader leaves out costs as much as one that it draws.
 */
export function partsOf(view: BallView): Record<Part, Rect[]> {
  const { width, height } = canvasSize(view);
  const columns = Math.ceil(view.width / SQUARE);
  const lines = Math.ceil(view.height / SQUARE);
  const xOf = (column: number) => Math.round((column / columns) * width);
  const yOf = (line: number) => Math.round((line / lines) * height);
  const corners = Array.from({ length: lines + 1 }, (_, line) =>
    Array.from({ length: columns + 1 }, (_, column) =>
      rowUnder(view, (xOf(column) * view.width) / width, (yOf(line) * view.height) / height),
    ),
  );
  const parts: Record<Part, Rect[]> = { belt: [], cap: [], fray: [], sky: [] };
  for (let line = 0; line < lines; line++) {
    const [top, bottom] = [yOf(line), yOf(line + 1)];
    for (let column = 0; column < columns; column++) {
      const around = [line, line + 1].flatMap(
        (row) => corners[row]?.slice(column, column + 2) ?? [],
      );
      const [left, right] = [xOf(column), xOf(column + 1)];
      for (const part of partsWithin(around)) {
        const last = parts[part].at(-1);
        // Neighbours become one.
        if (last?.top === top && last.right === left)
          parts[part][parts[part].length - 1] = { ...last, right };
        else parts[part].push({ left, top, right, bottom });
      }
    }
  }
  return parts;
}

/** What may be seen in a square with these corners. */
function partsWithin(corners: readonly { y: number; steep: number }[]): Part[] {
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
  const parts: Part[] = [];
  if (south > 0 && north < end) parts.push('belt');
  const isFray = (from: number, to: number) => south > from && north < to;
  // The cap is drawn together with the frayed rows where both may be seen.
  if (isFray(0, FRAYED) || isFray(end - FRAYED, end)) parts.push('fray');
  else if (north < 0 || south > end) parts.push('cap');
  if (isSky) parts.push('sky');
  return parts;
}

/** Fills the parts of the screen, one after the other, each with the program in use. */
export class BallScreen {
  readonly #context: Context;
  readonly #array: WebGLVertexArrayObject;
  readonly #buffer: WebGLBuffer;
  #ranges: Record<Part, { first: number; count: number }> = {
    belt: { first: 0, count: 0 },
    cap: { first: 0, count: 0 },
    fray: { first: 0, count: 0 },
    sky: { first: 0, count: 0 },
  };

  constructor(context: Context) {
    const { gl } = context;
    this.#context = context;
    this.#array = gl.createVertexArray();
    this.#buffer = gl.createBuffer();
    gl.bindVertexArray(this.#array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  /** Works out where the parts lie. To be called before anything of this view is drawn. */
  show(view: BallView): void {
    const { gl } = this.#context;
    const { width, height } = canvasSize(view);
    const parts = partsOf(view);
    const corners: number[] = [];
    for (const part of PARTS) {
      this.#ranges[part] = { first: corners.length / 8, count: parts[part].length };
      for (const { left, top, right, bottom } of parts[part])
        for (const y of [top, bottom])
          for (const x of [left, right]) corners.push((x / width) * 2 - 1, 1 - (y / height) * 2);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STREAM_DRAW);
  }

  has(part: Part): boolean {
    return this.#ranges[part].count > 0;
  }

  /** The program must have `IN_PARTS` as its vertex shader. */
  fill(part: Part): void {
    const { gl } = this.#context;
    const { first, count } = this.#ranges[part];
    if (count === 0) return;
    gl.bindVertexArray(this.#array);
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
