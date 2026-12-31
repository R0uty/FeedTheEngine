import { BALL_LIGHT, setBallLight, type BallLight, type Colour } from './ballLight';
import type { Context, Vertices } from './context';
import {
  after,
  cloudAt,
  FOLLOWS,
  FRONT,
  makePieces,
  moved,
  PIECE_PARTS,
  THICKNESS,
  turned,
  WIDEST,
  type Breaking,
  type Pieces,
  type Turn,
  type Vector,
} from './pieces';
import {
  axesAt,
  canvasSize,
  IN_SPACE,
  setProjection,
  type BallView,
  type Direction,
  type Point,
} from './projection';

/** What is seen of a ball that breaks. */
export interface Burst extends Breaking {
  /** From 0 to 1. */
  readonly flash: number;
  /** How far the ball is off its place, in CSS pixels to the right and up. The stars stay. */
  readonly off: Point;
}

/** The glowing inside, a little below the deepest rock. */
const INSIDE = 0.84;
/** Of the triangles it is made of, as an angle. */
const FINE = Math.PI / 80;

const COMMON = `
const vec3 FIRE = vec3(1.0, 0.33, 0.07);
const vec3 WHITE = vec3(1.0, 0.86, 0.6);
uniform float opening;
uniform float falling;
`;

const pieceVertex = `#version 300 es
precision highp float;
${IN_SPACE}${COMMON}
layout(location = 0) in vec3 place;
layout(location = 1) in vec3 normal;
layout(location = 2) in float gives;
layout(location = 3) in float delay;
layout(location = 4) in float edge;
layout(location = 5) in float depth;
uniform vec2 off;
uniform mat3 whole; // from the axes of the pieces to those of the view
uniform mat3 turn; // the same for the piece in its new place
uniform vec3 move;
uniform vec3 middle;
out vec3 photographed; // where it lay on the screen, as a clip position
out vec3 was; // which way was up there
out vec3 up; // and which way its face looks now
out float sine; // of the angle at which it was looked at
out float reached;
out float inwards;
out float deep;
void main() {
  // The crack takes the ground away from the border.
  vec3 away = place - middle * dot(place, middle);
  reached = smoothstep(0.0, ${FOLLOWS.toFixed(3)}, opening * ${FRONT.toFixed(3)} - delay);
  float width = reached * ${WIDEST.toFixed(3)} * (0.12 + 0.6 * opening * opening + 0.28 * falling);
  vec3 way = normalize(place - away * (gives * width / max(length(away), 0.0001)));
  was = whole * way;
  vec4 at = inSpace(was);
  photographed = at.xyw;
  sine = sineInSpace(was, was);
  up = turn * (edge < 0.0 ? normal : way);
  inwards = edge;
  deep = depth;
  gl_Position = inSpace(turn * way * (1.0 - ${THICKNESS.toFixed(3)} * depth) + move);
  gl_Position.xy += off * gl_Position.w;
}
`;

const pieceFragment = `#version 300 es
precision highp float;
${BALL_LIGHT}${COMMON}
uniform sampler2D photo;
uniform vec3 space;
uniform mat3 whole;
in vec3 photographed;
in vec3 was;
in vec3 up;
in float sine;
in float reached;
in float inwards;
in float deep;
out vec4 result;
const vec3 ROCK = vec3(0.2, 0.17, 0.155);
void main() {
  float day = daylightAt(normalize(up));
  float cool = pow(1.0 - falling, 1.5);
  vec3 colour;
  if (inwards < 0.0) {
    // Broken rock, the hotter the deeper.
    float heat = min(0.4 * pow(1.0 - falling, 6.0) + 0.7 * deep * deep, 1.0) * cool * cool;
    colour = ROCK * day * (1.0 - 0.6 * heat) + mix(FIRE, WHITE, 0.55 * heat * heat) * heat * reached;
  } else {
    // What was not in view had the colour of the air, as the horizon has. The air is lost, and below it
    // there is rock.
    vec3 air = airlightAt(normalize(was));
    vec3 seen = texture(photo, photographed.xy / photographed.z * 0.5 + 0.5).rgb;
    seen = mix(air, seen, smoothstep(0.0, 0.03, sine));
    float hidden = airBefore(clamp(sine, 0.0, 1.0)) * smoothstep(0.0, 0.3, falling);
    float before = daylightAt(normalize(was));
    colour = max(seen + hidden * (ROCK * before - air), 0.0);
    // The photo has the light of the old place.
    colour *= clamp(day / before, 0.25, 2.5);
    colour += FIRE * exp(-inwards * 26.0) * reached * opening * cool;
    // The Engine burns through.
    float near = max(dot(whole[2], normalize(was)), 0.0);
    colour += WHITE * (pow(near, 700.0) * 0.9 + pow(near, 90.0) * 0.12) * smoothstep(0.0, 0.2, opening) * cool;
  }
  colour *= 1.0 - 0.45 * smoothstep(0.0, 0.8, falling);
  result = vec4(mix(colour, space, smoothstep(0.75, 1.0, falling)), 1.0);
}
`;

const insideVertex = `#version 300 es
precision highp float;
${IN_SPACE}${COMMON}
layout(location = 0) in vec3 place;
layout(location = 1) in float heat;
uniform vec2 off;
uniform mat3 whole;
out float hot;
out float sine;
void main() {
  vec3 up = whole * place;
  vec3 at = up * ${INSIDE.toFixed(2)} * (1.0 + 0.2 * falling);
  hot = heat;
  sine = sineInSpace(at, up);
  gl_Position = inSpace(at);
  gl_Position.xy += off * gl_Position.w;
}
`;

const insideFragment = `#version 300 es
precision highp float;
${COMMON}
in float hot;
in float sine;
out vec4 result;
void main() {
  // It burns out, the coolest first, and is thin at its edge by then.
  float left = 1.1 * hot + 0.75 - 2.05 * falling;
  vec3 colour = mix(FIRE * vec3(0.3, 0.16, 0.12), FIRE, smoothstep(0.0, 0.75, left));
  colour = mix(colour, WHITE, smoothstep(0.7, 1.6, left) * (0.45 + 0.4 * opening));
  float thick = smoothstep(0.0, 0.5, left) * mix(1.0, smoothstep(0.0, 0.8, sine), smoothstep(0.0, 0.15, falling));
  result = vec4(colour, 1.0) * thick;
}
`;

const flashVertex = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, 0.0, 1.0);
}
`;
const flashFragment = `#version 300 es
precision mediump float;
uniform vec4 light;
out vec4 result;
void main() {
  result = light;
}
`;

/**
 * A ball that breaks into pieces. It is drawn once as always, and what is then on the canvas is kept.
 * Each piece carries its part of that picture away, with all that stands on it, and with light and dark.
 */
export class BreakPass {
  readonly #context: Context;
  readonly #pieces: Pieces;
  readonly #ground: Vertices;
  readonly #triangles: WebGLBuffer;
  readonly #inside: Vertices;
  readonly #insideTriangles: { buffer: WebGLBuffer; count: number };
  readonly #programs: Readonly<Record<'piece' | 'inside' | 'flash', WebGLProgram>>;
  readonly #photo: WebGLTexture;
  readonly #nothing: WebGLVertexArrayObject;
  /** Of which view the photo is. */
  #shown = '';

  /** The same `seed` breaks a ball into the same pieces. */
  constructor(context: Context, seed: number) {
    this.#context = context;
    const { gl } = context;
    this.#programs = {
      piece: context.program(pieceVertex, pieceFragment),
      inside: context.program(insideVertex, insideFragment),
      flash: context.program(flashVertex, flashFragment),
    };
    const listOf = (triangles: Uint32Array<ArrayBuffer>) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
      return buffer;
    };
    this.#pieces = makePieces(seed);
    this.#ground = context.vertices(PIECE_PARTS);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#ground.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.#pieces.corners, gl.STATIC_DRAW);
    this.#triangles = listOf(this.#pieces.triangles);
    const inside = insideOf();
    this.#inside = context.vertices([3, 1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#inside.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, inside.corners, gl.STATIC_DRAW);
    const count = inside.triangles.length;
    this.#insideTriangles = { buffer: listOf(inside.triangles), count };
    this.#nothing = gl.createVertexArray();
    this.#photo = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#photo);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, name, value);
    // Until there is a photo.
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
  }

  /** Whether the photo is of this view. */
  has(view: BallView): boolean {
    return this.#shown === JSON.stringify(view);
  }

  /** Keeps what is on the canvas: this view of the whole ball. */
  photograph(view: BallView): void {
    const { gl } = this.#context;
    const { width, height } = canvasSize(view);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#photo);
    // The canvas has no opacity to copy.
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 0, 0, width, height, 0);
    this.#shown = JSON.stringify(view);
  }

  /**
   * Draws all but the sky, over it. The cracks begin at `from`, in world pixels. There has to be a photo
   * of this view.
   */
  draw(
    view: BallView,
    from: Point,
    burst: Burst,
    light: BallLight,
    { space, flash }: { space: Colour; flash: Colour },
  ): void {
    const { gl } = this.#context;
    const whole = axesAt(view, from.x, from.y).flat() as unknown as Turn;
    const begin = (program: WebGLProgram) => {
      gl.useProgram(program);
      setProjection(gl, program, view);
      const at = (name: string) => gl.getUniformLocation(program, name);
      gl.uniform2f(at('off'), (burst.off.x * 2) / view.width, (burst.off.y * 2) / view.height);
      gl.uniform1f(at('opening'), burst.opening);
      gl.uniform1f(at('falling'), burst.falling);
      gl.uniformMatrix3fv(at('whole'), false, whole);
      return at;
    };
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);

    const eye: Direction = [0, Math.sin(view.tilt), Math.cos(view.tilt) + view.altitude];
    const placed = this.#pieces.pieces
      .map((piece) => {
        const { turn, move } = moved(piece, burst);
        const there = turned(whole, add(turned(turn, piece.middle), move));
        return { piece, turn, move, far: Math.hypot(...add(there, eye, -1)) };
      })
      .sort((a, b) => b.far - a.far);
    const inside = Math.hypot(...eye);
    const drawPieces = (some: typeof placed, parts: readonly ('rock' | 'ground' | 'all')[]) => {
      const at = begin(this.#programs.piece);
      setBallLight(gl, this.#programs.piece, view, light);
      gl.uniform3f(at('space'), ...space);
      const [turnAt, moveAt, middleAt] = [at('turn'), at('move'), at('middle')];
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.#photo);
      gl.bindVertexArray(this.#ground.array);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.#triangles);
      for (const part of parts)
        for (const { piece, turn, move } of some) {
          gl.uniformMatrix3fv(turnAt, false, after(whole, turn));
          gl.uniform3f(moveAt, ...turned(whole, move));
          gl.uniform3f(middleAt, ...piece.middle);
          const { first, rock, ground } = piece;
          const from = part === 'ground' ? first + rock : first;
          const count = { rock, ground, all: rock + ground }[part];
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, from * 4);
        }
    };
    drawPieces(
      placed.filter(({ far }) => far > inside),
      ['all'],
    );
    begin(this.#programs.inside);
    gl.bindVertexArray(this.#inside.array);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.#insideTriangles.buffer);
    gl.drawElements(gl.TRIANGLES, this.#insideTriangles.count, gl.UNSIGNED_INT, 0);
    // While they lie side by side, the ground of each hides the rock of the others.
    drawPieces(
      placed.filter(({ far }) => far <= inside),
      burst.falling > 0 ? ['all'] : ['rock', 'ground'],
    );
    gl.disable(gl.CULL_FACE);

    if (burst.flash > 0) {
      gl.useProgram(this.#programs.flash);
      const [r, g, b] = flash;
      const a = burst.flash;
      const at = gl.getUniformLocation(this.#programs.flash, 'light');
      gl.uniform4f(at, r * a, g * a, b * a, a);
      gl.bindVertexArray(this.#nothing);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
  }
}

const add = (a: Vector, b: Vector, share = 1): Vector => [
  a[0] + b[0] * share,
  a[1] + b[1] * share,
  a[2] + b[2] * share,
];

const times = (a: Vector, factor: number): Vector => [a[0] * factor, a[1] * factor, a[2] * factor];

/** A ball of its own, with how hot it is at each corner. Clouds in it, that are wider than its triangles. */
function insideOf() {
  const [lines, columns] = [Math.round(Math.PI / FINE), Math.round((2 * Math.PI) / FINE)];
  const corners: number[] = [];
  const triangles: number[] = [];
  for (let line = 0; line <= lines; line++)
    for (let column = 0; column <= columns; column++) {
      const [down, around] = [(line / lines) * Math.PI, (column / columns) * 2 * Math.PI];
      const ring = Math.sin(down);
      const at: Vector = [ring * Math.cos(around), ring * Math.sin(around), Math.cos(down)];
      const hot =
        0.55 * cloudAt(times(at, 4)) + 0.3 * cloudAt(times(at, 9)) + 0.15 * cloudAt(times(at, 20));
      // They reach from about 0.2 to 0.8. Hotter where the cracks begin.
      corners.push(...at, Math.min(Math.max((hot - 0.2) / 0.6 + 0.2 * at[2] ** 3, 0), 1));
      if (line === lines || column === columns) continue;
      const here = line * (columns + 1) + column;
      const below = here + columns + 1;
      triangles.push(here, below, below + 1, here, below + 1, here + 1);
    }
  return { corners: new Float32Array(corners), triangles: new Uint32Array(triangles) };
}
