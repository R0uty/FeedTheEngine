import { TILE_SIZE as TILE } from '../../shared/grid';
import type { Context, Texture } from './context';
import { setProjection, UNDER_SCREEN, type Projection } from './projection';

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

const fragmentShader = (layers: number) => `#version 300 es
precision highp float;
${UNDER_SCREEN}
// The cells of all layers, the lowest in the first channel.
uniform highp usampler2D tiles;
uniform sampler2D sheets[${layers}];
uniform float level;
out vec4 result;

uvec4 cellsAt(ivec2 tile) {
  if (any(lessThan(tile, ivec2(0))) || any(greaterThanEqual(tile, textureSize(tiles, 0))))
    return uvec4(0u);
  return texelFetch(tiles, tile, 0);
}

// The colour of a cell at a place on its tile. That place jumps from tile to tile, where the driver
// would guess a wrong level and draw thin lines.
vec4 picture(uint cell, sampler2D sheet, vec2 at) {
  int number = int(cell & 0x7fffu) - 1;
  vec2 corner = vec2(number % ${GROUND_COLUMNS}, number / ${GROUND_COLUMNS});
  vec2 place = corner * ${TILE + 2 * GROUND_GAP}.0 + ${GROUND_GAP}.0 + at;
  vec4 colour = textureLod(sheet, place / vec2(textureSize(sheet, 0)), level);
  if ((cell & 0x8000u) != 0u) colour.rgb *= vec3(${SPENT});
  return colour;
}

void main() {
  vec2 world = underScreen(gl_FragCoord.xy);
  vec2 tile = floor(world / ${TILE}.0);
  uvec4 cells = cellsAt(ivec2(tile));
  if (cells.r == 0u) discard;
  vec2 at = world - tile * ${TILE}.0;

  // The lowest layer has no gaps. Within half a pixel of the next tile the two are mixed, or their
  // edge would show. A corner is mixed with one of its neighbours only.
  vec2 inner = clamp(at, 0.5, ${TILE}.0 - 0.5);
  result = picture(cells.r, sheets[0], inner);
  vec2 over = at - inner;
  vec2 side = abs(over.x) >= abs(over.y) ? vec2(sign(over.x), 0.0) : vec2(0.0, sign(over.y));
  float share = max(abs(over.x), abs(over.y));
  if (share > 0.0) {
    uint next = cellsAt(ivec2(tile + side)).r;
    vec2 there = inner - side * ${TILE - 1}.0;
    if (next != 0u) result = mix(result, picture(next, sheets[0], there), share);
  }

  // The other layers end sharply. A pixel less than half a pixel from the next tile shows a share of
  // both, or all such edges would jump at once while the view moves. As a loop, this costs less
  // without a graphics card than as a branch.
  vec2 far = min(at, ${TILE}.0 - at) * view.z * viewPixels.x / viewSize.x;
  vec2 to = sign(at - ${TILE / 2}.0) * (far.x <= far.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  float beyond = max(0.5 - min(far.x, far.y), 0.0);
  vec4 lowest = result;
  result = vec4(0.0);
  int count = beyond > 0.0 ? 2 : 1;
  for (int i = 0; i < count; i++) {
    if (i == 1) {
      cells = cellsAt(ivec2(tile + to));
      at -= to * ${TILE}.0;
    }
    vec4 colour = lowest;
${Array.from({ length: layers - 1 }, (_, i) => {
  const layer = i + 1;
  return `    if (cells[${layer}] != 0u) {
      vec4 above = picture(cells[${layer}], sheets[${layer}], at);
      colour = above + colour * (1.0 - above.a);
    }`;
}).join('\n')}
    result += colour * (i == 0 ? 1.0 - beyond : beyond);
  }
}
`;

/** The ground, all its layers at once: one rectangle over the screen that looks up each pixel. */
export class GroundPass {
  readonly #context: Context;
  /** By the number of layers. */
  readonly #programs = new Map<number, WebGLProgram>();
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
   * the same size. The lowest layer is opaque, and nothing is drawn where it has no tile.
   */
  draw(layers: readonly { sheet: Texture; tiles: TileGrid }[], projection: Projection): void {
    const { gl } = this.#context;
    const program = this.#program(layers.length);
    gl.useProgram(program);
    setProjection(gl, program, projection);
    // Only sheets with smaller copies heed it.
    const level = Math.max(-Math.log2(projection.zoom * projection.ratio), 0);
    gl.uniform1f(gl.getUniformLocation(program, 'level'), level);
    gl.activeTexture(gl.TEXTURE0 + MOST_LAYERS);
    this.#send(layers.map(({ tiles }) => tiles));
    layers.forEach(({ sheet }, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.#array);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  #program(layers: number): WebGLProgram {
    const known = this.#programs.get(layers);
    if (known) return known;
    if (layers < 1 || layers > MOST_LAYERS) throw new RangeError(`${layers} layers of ground`);
    const { gl } = this.#context;
    const program = this.#context.program(vertexShader, fragmentShader(layers));
    gl.useProgram(program);
    gl.uniform1iv(
      gl.getUniformLocation(program, 'sheets'),
      Array.from({ length: layers }, (_, unit) => unit),
    );
    gl.uniform1i(gl.getUniformLocation(program, 'tiles'), MOST_LAYERS);
    this.#programs.set(layers, program);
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
