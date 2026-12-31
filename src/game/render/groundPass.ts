import { TILE_SIZE as TILE } from '../../shared/grid';
import { BALL_LIGHT, LAVA_LIGHT, setBallLight, type BallLight } from './ballLight';
import { EVEN_CORNER, EVEN_WORLD, IN_PARTS, type BallScreen } from './ballScreen';
import type { Context, Texture } from './context';
import {
  setProjection,
  UNDER_SCREEN,
  UNDER_SCREEN_ON_BALL,
  type BallView,
  type FlatView,
} from './projection';

/** Which picture lies on each tile of the map. Knows nothing of WebGL. */
export class TileGrid {
  readonly width: number;
  readonly height: number;
  /** One more than the number of the picture, so that 0 is nothing. The highest bit is the tint. */
  readonly cells: Uint16Array;
  /** Goes up with every change. */
  revision = 0;
  /** The revision in which each row last changed. */
  readonly #rows: Float64Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cells = new Uint16Array(width * height);
    this.#rows = new Float64Array(height);
  }

  /** Puts a picture on a tile, or nothing if it is -1. `tint` 1 darkens it. */
  set(x: number, y: number, tile: number, tint: 0 | 1 = 0): void {
    if (!this.#has(x, y)) throw new RangeError(`There is no tile ${x}, ${y}.`);
    const cell = tile < 0 ? 0 : (tile + 1) | (tint << 15);
    const at = y * this.width + x;
    if (this.cells[at] === cell) return;
    this.cells[at] = cell;
    this.revision += 1;
    this.#rows[y] = this.revision;
  }

  /** The number of the picture, or -1 where there is none. */
  get(x: number, y: number): number {
    if (!this.#has(x, y)) return -1;
    return ((this.cells[y * this.width + x] ?? 0) & 0x7fff) - 1;
  }

  /** The revision in which a row last changed. */
  changedAt(y: number): number {
    return this.#rows[y] ?? 0;
  }

  #has(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }
}

/** What was sent of a grid: everything up to this revision. -1 is nothing. */
interface Sent {
  readonly tiles: TileGrid;
  revision: number;
}

/** The rows that changed in any of the grids since they were sent, neighbours together. */
export function rowsToSend(sent: readonly Sent[]): { first: number; count: number }[] {
  const parts: { first: number; count: number }[] = [];
  const height = sent[0]?.tiles.height ?? 0;
  for (let y = 0; y < height; y++) {
    if (!sent.some(({ tiles, revision }) => tiles.changedAt(y) > revision)) continue;
    const last = parts.at(-1);
    if (last && last.first + last.count === y) last.count += 1;
    else parts.push({ first: y, count: 1 });
  }
  return parts;
}

/** Pictures in a row on a sheet of ground. Each measures as much as a tile of the map. */
export const GROUND_COLUMNS = 16;
/**
 * Pixels around every picture on a sheet that repeat its edge. Without them, colours of the next
 * picture would show as thin lines between tiles.
 */
export const GROUND_GAP = 32;
/** What `tint` 1 multiplies the colour by: 0x6a6460. */
const SPENT = [0x6a, 0x64, 0x60].map((part) => (part / 255).toFixed(6)).join(', ');
/** As many as fit into one texture of grids. */
const MOST_LAYERS = 4;

const vertexShader = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, 0.0, 1.0);
}
`;

interface Size {
  readonly width: number;
  readonly height: number;
}
const vec2 = ({ width, height }: Size) => `vec2(${width}, ${height})`;

/** The parts of the shaders that differ between a flat map and a ball. */
interface Shape {
  readonly vertex: string;
  /** `underScreen` and whatever the other parts need. */
  readonly head: string;
  /** Declares which of the smaller copies of the sheets is read, if it is the same everywhere. */
  readonly level: string;
  /** Finds the name of a tile, and refuses those outside the map. */
  readonly nameTile: string;
  /** Finds `world` for the pixel, and `level` if it differs. */
  readonly findWorld: string;
  /** Pixels of the canvas for each world pixel. */
  readonly zoom: string;
  /** What sun and air make of a picture of the lowest layer, of those above, and of all together. */
  readonly lightLowest: (picture: string) => string;
  readonly lightAbove: string;
  readonly finish: string;
}
const flat = (map: Size): Shape => ({
  vertex: vertexShader,
  head: UNDER_SCREEN,
  level: 'uniform float level;\n',
  nameTile: `  // Those before the first are very large as numbers without a sign.
  if (any(greaterThanEqual(uvec2(tile), u${vec2(map)}))) return uvec4(0u);`,
  findWorld: '  vec2 world = underScreen(gl_FragCoord.xy);',
  zoom: '* view.z * viewPixels.x / viewSize.x',
  lightLowest: (picture) => picture,
  lightAbove: '',
  finish: '',
});
/**
 * Pictures of this size and smaller ones would show those beside them: each has half the pixels of the
 * one before, and `GROUND_GAP` as well.
 */
export const SMALLEST_GROUND = Math.log2(GROUND_GAP);
const LIT = `${LAVA_LIGHT}
vec4 lit(vec4 colour, uint cell, float day) {
  return vec4(cell < shining ? colour.rgb * day : lavaAt(colour.rgb, day), colour.a);
}`;
const ball = (map: Size): Shape => ({
  vertex: IN_PARTS,
  head: `${UNDER_SCREEN_ON_BALL}${BALL_LIGHT}
uniform uint shining; // the first cell of the lowest layer that shines by itself
float level;
${LIT}`,
  level: '',
  nameTile: `  tile += middleTile;
  if (uint(tile.y) >= ${map.height}u) return uvec4(0u);
  tile.x += tile.x < 0 ? ${map.width} : tile.x >= ${map.width} ? -${map.width} : 0;`,
  findWorld: `  Place place = underScreen(gl_FragCoord.xy);
  if (place.steep <= 0.0) discard;
  vec2 world = place.world;
  level = clamp(log2(place.scale), 0.0, ${SMALLEST_GROUND}.0);
  float day = daylightAt(place.up);`,
  zoom: '/ place.scale',
  lightLowest: (picture) => `lit(${picture}, cells.r, day)`,
  lightAbove: '  above.rgb *= day;\n',
  finish: '  result.rgb = throughAir(result.rgb, place.up, place.steep);\n',
});
/** The same in even squares, where only the corners are looked at closely: see `PARTS`. */
const even = (map: Size): Shape => ({
  ...ball(map),
  vertex: `#version 300 es
${UNDER_SCREEN_ON_BALL}${BALL_LIGHT}${EVEN_CORNER}
out float level;
out float scale;
out float day;
out vec4 haze;
void main() {
  passSquare();
  Place place = underScreen((corner * 0.5 + 0.5) * viewPixels);
  scale = place.scale;
  level = clamp(log2(scale), 0.0, ${SMALLEST_GROUND}.0);
  day = daylightAt(place.up);
  float air = airBefore(sqrt(max(place.steep, 0.0)));
  haze = vec4(airlightAt(place.up) * air, air);
  gl_Position = vec4(corner, 0.0, 1.0);
}
`,
  head: `
uniform highp ivec2 middleTile;
uniform uint shining;
in float level;
in float scale;
in float day;
in vec4 haze;
${EVEN_WORLD}${LIT}`,
  findWorld: '  vec2 world = evenWorld();',
  zoom: '/ scale',
  finish: '  result.rgb = result.rgb * (1.0 - haze.a) + haze.rgb;\n',
});
const SHAPES = { flat, ball, even };

// All sizes are written into the shader. Read as uniforms or from the textures, they would make the
// ground take a fifth longer without a graphics card.
function fragmentShader(shape: Shape, sheets: readonly Size[]): string {
  const picture = (layer: number, size: Size, at: string) =>
    `picture(cells[${layer}], sheets[${layer}], ${vec2(size)}, ${at})`;
  const [lowest, ...others] = sheets;
  return `#version 300 es
precision highp float;
${shape.head}
// The cells of all layers, the lowest in the first channel.
uniform highp usampler2D tiles;
uniform sampler2D sheets[${sheets.length}];
${shape.level}out vec4 result;

uvec4 cellsAt(ivec2 tile) {
${shape.nameTile}
  return texelFetch(tiles, tile, 0);
}

// The colour of a cell at a place on its tile. That place jumps from tile to tile, where the driver
// would guess a wrong level and draw thin lines.
vec4 picture(uint cell, sampler2D sheet, vec2 size, vec2 at) {
  int number = int(cell & 0x7fffu) - 1;
  vec2 corner = vec2(number % ${GROUND_COLUMNS}, number / ${GROUND_COLUMNS});
  vec2 place = corner * ${TILE + 2 * GROUND_GAP}.0 + ${GROUND_GAP}.0 + at;
  return textureLod(sheet, place / size, level);
}

void main() {
${shape.findWorld}
  vec2 tile = floor(world / ${TILE}.0);
  uvec4 cells = cellsAt(ivec2(tile));
  if (cells.r == 0u) discard;
  vec2 at = world - tile * ${TILE}.0;

  // A pixel at the edge of a tile shows a share of the next one too. The lowest layer has no gaps, but
  // its tiles are mixed within half a pixel of the map, or their edge would show. The others end
  // sharply, but less than half a pixel of the screen from the edge both tiles count, or all such edges
  // would jump at once while the view moves. A corner is mixed with one of its neighbours only. All of
  // it in one loop, as every other branch costs time without a graphics card.
  vec2 far = min(at, ${TILE}.0 - at);
  vec2 to = sign(at - ${TILE / 2}.0) * (far.x <= far.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  float nearest = min(far.x, far.y);
  float under = max(0.5 - nearest, 0.0);
  float over = max(0.5 - nearest ${shape.zoom}, 0.0);
  vec4 lowest = vec4(0.0);
  vec4 above = vec4(0.0);
  int count = max(under, over) > 0.0 ? 2 : 1;
  for (int i = 0; i < count; i++) {
    if (i == 1) {
      cells = cellsAt(ivec2(tile + to));
      at -= to * ${TILE}.0;
    }
    if (cells.r != 0u) {
      vec2 inner = clamp(at, 0.5, ${TILE}.0 - 0.5);
      lowest += ${lowest ? shape.lightLowest(picture(0, lowest, 'inner')) : 'vec4(0.0)'} * (i == 0 ? 1.0 - under : under);
    }
    vec4 colour = vec4(0.0);
${others
  .map(
    (size, i) => `    if (cells[${i + 1}] != 0u) {
      vec4 next = ${picture(i + 1, size, 'at')};
      if ((cells[${i + 1}] & 0x8000u) != 0u) next.rgb *= vec3(${SPENT});
      colour = next + colour * (1.0 - next.a);
    }`,
  )
  .join('\n')}
    above += colour * (i == 0 ? 1.0 - over : over);
  }
${shape.lightAbove}  // Beyond the map there is no ground to mix with, so what there is counts in full.
  result = above + lowest * ((1.0 - above.a) / max(lowest.a, 0.001));
${shape.finish}}
`;
}

export interface Layer {
  readonly sheet: Texture;
  readonly tiles: TileGrid;
}

/** The ground, all its layers at once: one rectangle over the screen that looks up each pixel. */
export class GroundPass {
  readonly #context: Context;
  /** By the shape and the sizes of the map and of the sheets. */
  readonly #programs = new Map<string, WebGLProgram>();
  /** Without attributes, as the vertex shader counts the corners. */
  readonly #array: WebGLVertexArrayObject;
  #tiles: WebGLTexture | null = null;
  /** What the texture holds. */
  #sent: Sent[] = [];

  constructor(context: Context) {
    this.#context = context;
    this.#array = context.gl.createVertexArray();
  }

  /**
   * Draws one to four layers, from below, into the bound framebuffer and viewport. All grids have
   * the same size. The lowest layer is opaque and never darkened, and nothing is drawn where it has
   * no tile.
   */
  draw(layers: readonly Layer[], projection: FlatView): void {
    const { gl } = this.#context;
    const program = this.#program(layers, 'flat');
    gl.useProgram(program);
    setProjection(gl, program, projection);
    // Only sheets with smaller copies heed it.
    const level = Math.max(-Math.log2(projection.zoom * projection.ratio), 0);
    gl.uniform1f(gl.getUniformLocation(program, 'level'), level);
    this.#bind(layers);
    gl.bindVertexArray(this.#array);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /** The same on a ball, except for its caps. `screen` must show the same view. */
  drawOnBall(layers: readonly Layer[], screen: BallScreen, view: BallView, light: BallLight): void {
    const { gl } = this.#context;
    for (const [part, kind] of [
      ['even', 'even'],
      ['belt', 'ball'],
    ] as const) {
      if (!screen.has(part)) continue;
      const program = this.#program(layers, kind);
      gl.useProgram(program);
      setProjection(gl, program, view);
      setBallLight(gl, program, view, light);
      // One more than the number of the picture, as in `TileGrid`, which has none so high.
      const shining = light.shinesFrom === null ? 0xffff : light.shinesFrom + 1;
      gl.uniform1ui(gl.getUniformLocation(program, 'shining'), shining);
      this.#bind(layers);
      screen.fill(part);
    }
  }

  #bind(layers: readonly Layer[]): void {
    const { gl } = this.#context;
    gl.activeTexture(gl.TEXTURE0 + MOST_LAYERS);
    this.#send(layers.map(({ tiles }) => tiles));
    layers.forEach(({ sheet }, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
  }

  #program(layers: readonly Layer[], kind: keyof typeof SHAPES): WebGLProgram {
    const { length } = layers;
    const [lowest] = layers;
    if (!lowest || length > MOST_LAYERS) throw new RangeError(`${length} layers of ground`);
    const sheets = layers.map(({ sheet }) => sheet);
    const key = [kind, ...[lowest.tiles, ...sheets].map(vec2)].join();
    const known = this.#programs.get(key);
    if (known) return known;
    const { gl } = this.#context;
    const shape = SHAPES[kind](lowest.tiles);
    const program = this.#context.program(shape.vertex, fragmentShader(shape, sheets));
    gl.useProgram(program);
    gl.uniform1iv(
      gl.getUniformLocation(program, 'sheets'),
      sheets.map((_, unit) => unit),
    );
    gl.uniform1i(gl.getUniformLocation(program, 'tiles'), MOST_LAYERS);
    this.#programs.set(key, program);
    return program;
  }

  /** Binds the texture of the grids, after sending the rows that changed since the last time. */
  #send(grids: readonly TileGrid[]): void {
    const { gl } = this.#context;
    const [lowest] = grids;
    if (!lowest) return;
    const { width, height } = lowest;
    const isSame =
      grids.length === this.#sent.length &&
      grids.every((tiles, layer) => tiles === this.#sent[layer]?.tiles);
    if (isSame) gl.bindTexture(gl.TEXTURE_2D, this.#tiles);
    else {
      if (grids.some((grid) => grid.width !== width || grid.height !== height))
        throw new RangeError('The layers of the ground have different sizes.');
      gl.deleteTexture(this.#tiles);
      this.#tiles = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.#tiles);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16UI, width, height);
      // Whole numbers cannot be read in any other way.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.#sent = grids.map((tiles) => ({ tiles, revision: -1 }));
    }
    if (this.#sent.every(({ tiles, revision }) => tiles.revision === revision)) return;
    for (const { first, count } of rowsToSend(this.#sent))
      this.#sendRows(grids, width, first, count);
    for (const sent of this.#sent) sent.revision = sent.tiles.revision;
  }

  #sendRows(grids: readonly TileGrid[], width: number, first: number, count: number): void {
    const { gl } = this.#context;
    const start = first * width;
    const rows = new Uint16Array(count * width * 4);
    grids.forEach(({ cells }, layer) => {
      for (let i = 0; i < count * width; i++) rows[i * 4 + layer] = cells[start + i] ?? 0;
    });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const [format, type] = [gl.RGBA_INTEGER, gl.UNSIGNED_SHORT];
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, first, width, count, format, type, rows);
  }
}
