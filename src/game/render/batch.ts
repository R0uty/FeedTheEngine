import type { Frame } from './atlas';
import { BALL_LIGHT, setBallLight } from './ballLight';
import type { Context, Texture } from './context';
import { cutFor, WHOLE, type Cut } from './cut';
import { ON_BALL, ON_SCREEN, setProjection, type Projection } from './projection';

export type Blend = 'normal' | 'add' | 'screen' | 'multiply';

export interface Look {
  /** The point of the picture that lies at x and y, from 0 to 1. The middle if not given. */
  originX?: number;
  originY?: number;
  scale?: number;
  /** 0xRRGGBB, multiplied into the picture. */
  tint?: number;
  alpha?: number;
  blend?: Blend;
}

/** Pictures next to each other that are blended alike. */
export interface Run {
  blend: Blend;
  first: number;
  count: number;
}

/**
 * The numbers of one corner of a picture: x and y in the world; x and y on its sheet; its colour,
 * premultiplied; its sheet; pixels of the sheet for one unit of the world.
 */
export const STRIDE = 10;

/** What a batch packs for the GPU. Knows nothing of WebGL. */
export class Packer {
  readonly #frames: ReadonlyMap<string, Frame>;
  readonly #reported = new Set<string>();
  data = new Float32Array(256 * 4 * STRIDE);
  count = 0;
  readonly runs: Run[] = [];
  /** Into which pieces large pictures are cut. */
  cut: Cut = WHOLE;

  constructor(frames: ReadonlyMap<string, Frame>) {
    this.#frames = frames;
  }

  add(name: string, x: number, y: number, look: Look = {}): void {
    const frame = this.#frames.get(name);
    if (!frame) {
      if (!this.#reported.has(name)) console.error(`There is no picture named ${name}.`);
      this.#reported.add(name);
      return;
    }
    const { originX = 0.5, originY = 0.5, scale = 1 } = look;
    const width = frame.w * scale;
    const height = frame.h * scale;
    const left = x - originX * width;
    const top = y - originY * height;
    const { longest, isSeen } = this.cut;
    const first = this.count;
    if (width <= longest && height <= longest)
      this.#pack(frame, look, left, top, left + width, top + height, 0, 0, 1, 1);
    else {
      const [columns, lines] = [Math.ceil(width / longest), Math.ceil(height / longest)];
      const reach = Math.hypot(width / columns, height / lines) / 2;
      // Neighbours reckon the same numbers for the corners that they share, so no gap opens.
      for (let line = 0; line < lines; line++)
        for (let column = 0; column < columns; column++) {
          const [u0, u1] = [column / columns, (column + 1) / columns];
          const [v0, v1] = [line / lines, (line + 1) / lines];
          const [x0, x1] = [left + u0 * width, left + u1 * width];
          const [y0, y1] = [top + v0 * height, top + v1 * height];
          if (isSeen((x0 + x1) / 2, (y0 + y1) / 2, reach))
            this.#pack(frame, look, x0, y0, x1, y1, u0, v0, u1, v1);
        }
    }
    if (this.count > first) this.#extend(look.blend ?? 'normal', first);
  }

  /**
   * One rectangle: its borders in the world, and those of its part of the picture, from 0 to 1. Not as
   * objects: a large factory shows thousands of them in every frame.
   */
  #pack(
    { x, y, w, h, sheet }: Frame,
    { scale = 1, tint = 0xffffff, alpha = 1 }: Look,
    left: number,
    top: number,
    right: number,
    bottom: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ): void {
    let at = this.count * 4 * STRIDE;
    if (at === this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    const { data } = this;
    const red = (((tint >> 16) & 0xff) / 255) * alpha;
    const green = (((tint >> 8) & 0xff) / 255) * alpha;
    const blue = ((tint & 0xff) / 255) * alpha;
    for (let corner = 0; corner < 4; corner++) {
      const isRight = (corner & 1) === 1;
      const isLower = corner > 1;
      data[at] = isRight ? right : left;
      data[at + 1] = isLower ? bottom : top;
      data[at + 2] = x + (isRight ? u1 : u0) * w;
      data[at + 3] = y + (isLower ? v1 : v0) * h;
      data[at + 4] = red;
      data[at + 5] = green;
      data[at + 6] = blue;
      data[at + 7] = alpha;
      data[at + 8] = sheet;
      data[at + 9] = 1 / scale;
      at += STRIDE;
    }
    this.count += 1;
  }

  #extend(blend: Blend, first: number): void {
    const count = this.count - first;
    const run = this.runs.at(-1);
    if (run?.blend === blend) run.count += count;
    else this.runs.push({ blend, first, count });
  }

  clear(): void {
    this.count = 0;
    this.runs.length = 0;
  }
}

const vertexShader = (sheets: number) => `#version 300 es
${ON_SCREEN}
uniform vec2 sheetSizes[${sheets}];
layout(location = 0) in vec2 place;
layout(location = 1) in vec2 part;
layout(location = 2) in vec4 colour;
layout(location = 3) in float sheet;
layout(location = 4) in float density;
out vec2 uv;
out vec4 tint;
flat out int onSheet;
flat out float level;
void main() {
  onSheet = int(sheet + 0.5);
  uv = part / sheetSizes[onSheet];
  tint = colour;
  // Pixels of the sheet for one of the canvas. Pictures keep their proportions, so it is the same in
  // both directions and all over the picture.
  level = log2(density * viewSize.x / (view.z * viewPixels.x));
  gl_Position = onScreen(place);
}
`;

/** Smaller copies of a sheet than this would show the pictures beside, which are 8 pixels away. */
const SMALLEST = 3;

// Each corner lies where it belongs, and what is between them is flat: see `Cut`.
const vertexShaderOnBall = (sheets: number) => `#version 300 es
${ON_BALL}${BALL_LIGHT}
uniform vec2 sheetSizes[${sheets}];
layout(location = 0) in vec2 place;
layout(location = 1) in vec2 part;
layout(location = 2) in vec4 colour;
layout(location = 3) in float sheet;
layout(location = 4) in float density;
out vec2 uv;
out vec4 tint;
flat out int onSheet;
// Neighbouring pieces have the same at their common corners, or the seam would show.
out float level;
void main() {
  onSheet = int(sheet + 0.5);
  uv = part / sheetSizes[onSheet];
  Spot spot = onBall(place);
  // The ground behind has the colour of the air already.
  tint = colour * (1.0 - airBefore(clamp(spot.steep, 0.0, 1.0)));
  tint.rgb *= daylightAt(spot.up);
  level = min(log2(density * spot.scale), ${SMALLEST}.0);
  gl_Position = spot.at;
}
`;

// A sampler can only be picked by a constant. Inside a branch the level is undefined unless it is given,
// and giving the derivatives instead would cost much more without a graphics card.
const fragmentShader = (sheets: number, level: 'flat in' | 'in') => `#version 300 es
precision highp float;
uniform sampler2D sheets[${sheets}];
in vec2 uv;
in vec4 tint;
flat in int onSheet;
${level} float level;
out vec4 result;
void main() {
  vec4 texel = vec4(0.0);
  switch (onSheet) {
${Array.from(
  { length: sheets },
  (_, i) => `    case ${i}: texel = textureLod(sheets[${i}], uv, level); break;`,
).join('\n')}
  }
  result = texel * tint;
}
`;

// For premultiplied colours.
const BLENDS = {
  normal: ['ONE', 'ONE_MINUS_SRC_ALPHA'],
  add: ['ONE', 'ONE'],
  screen: ['ONE', 'ONE_MINUS_SRC_COLOR'],
  multiply: ['DST_COLOR', 'ONE_MINUS_SRC_ALPHA'],
} as const;

/** The sizes of the attributes of the vertex shader, in the order of the packed numbers. */
const PARTS = [2, 2, 4, 1, 1] as const;

/** Pictures in the order in which they are added, drawn with as few calls as the blends allow. */
export class Batch {
  readonly #context: Context;
  readonly #sheets: readonly Texture[];
  readonly #packer: Packer;
  readonly #programs: Partial<Record<Projection['kind'], WebGLProgram>> = {};
  readonly #buffer: WebGLBuffer;
  readonly #array: WebGLVertexArrayObject;

  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    this.#context = context;
    this.#sheets = sheets;
    this.#packer = new Packer(frames);
    ({ array: this.#array, buffer: this.#buffer } = context.vertices(PARTS));
  }

  add(name: string, x: number, y: number, look?: Look): void {
    this.#packer.add(name, x, y, look);
  }

  /** Drops what was added. What is added from now on is meant for this view. */
  begin(projection: Projection, longest?: number): void {
    this.#packer.clear();
    this.#packer.cut = cutFor(projection, longest);
  }

  /**
   * Draws what was added into the bound framebuffer and viewport, then is empty again. On a ball,
   * `isInSun` darkens it where it is night.
   */
  draw(projection: Projection, isInSun = false): void {
    const { gl } = this.#context;
    const { data, count, runs } = this.#packer;
    if (count === 0) return;
    const program = this.#program(projection.kind);
    gl.useProgram(program);
    setProjection(gl, program, projection);
    if (projection.kind === 'ball') setBallLight(gl, program, projection, { isLitLater: !isInSun });
    gl.uniform2fv(
      gl.getUniformLocation(program, 'sheetSizes'),
      this.#sheets.flatMap(({ width, height }) => [width, height]),
    );
    this.#sheets.forEach(({ texture }, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.#array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW, 0, count * 4 * STRIDE);
    gl.enable(gl.BLEND);
    for (const run of runs) {
      const [source, destination] = BLENDS[run.blend];
      gl.blendFunc(gl[source], gl[destination]);
      this.#context.drawQuads(run.first, run.count);
    }
    gl.bindVertexArray(null);
    this.#packer.clear();
  }

  #program(kind: Projection['kind']): WebGLProgram {
    const known = this.#programs[kind];
    if (known) return known;
    const { gl } = this.#context;
    const { length } = this.#sheets;
    const program =
      kind === 'flat'
        ? this.#context.program(vertexShader(length), fragmentShader(length, 'flat in'))
        : this.#context.program(vertexShaderOnBall(length), fragmentShader(length, 'in'));
    gl.useProgram(program);
    gl.uniform1iv(
      gl.getUniformLocation(program, 'sheets'),
      this.#sheets.map((_, unit) => unit),
    );
    this.#programs[kind] = program;
    return program;
  }
}
