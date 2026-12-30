import type { Frame } from './atlas';
import type { Context, Texture } from './context';
import { ON_SCREEN, setProjection, type Projection } from './projection';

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
    const { originX = 0.5, originY = 0.5, scale = 1, tint = 0xffffff, alpha = 1 } = look;
    const blend = look.blend ?? 'normal';
    let at = this.count * 4 * STRIDE;
    if (at === this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    const width = frame.w * scale;
    const height = frame.h * scale;
    const left = x - originX * width;
    const top = y - originY * height;
    const red = (((tint >> 16) & 0xff) / 255) * alpha;
    const green = (((tint >> 8) & 0xff) / 255) * alpha;
    const blue = ((tint & 0xff) / 255) * alpha;
    const { data } = this;
    for (let corner = 0; corner < 4; corner++) {
      const right = corner & 1;
      const lower = corner >> 1;
      data[at] = left + right * width;
      data[at + 1] = top + lower * height;
      data[at + 2] = frame.x + right * frame.w;
      data[at + 3] = frame.y + lower * frame.h;
      data[at + 4] = red;
      data[at + 5] = green;
      data[at + 6] = blue;
      data[at + 7] = alpha;
      data[at + 8] = frame.sheet;
      data[at + 9] = 1 / scale;
      at += STRIDE;
    }
    const run = this.runs.at(-1);
    if (run?.blend === blend) run.count += 1;
    else this.runs.push({ blend, first: this.count, count: 1 });
    this.count += 1;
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

// A sampler can only be picked by a constant. Inside a branch the level is undefined unless it is given,
// and giving the derivatives instead would cost much more without a graphics card.
const fragmentShader = (sheets: number) => `#version 300 es
precision highp float;
uniform sampler2D sheets[${sheets}];
in vec2 uv;
in vec4 tint;
flat in int onSheet;
flat in float level;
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
  readonly #program: WebGLProgram;
  readonly #buffer: WebGLBuffer;
  readonly #array: WebGLVertexArrayObject;

  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    const { gl } = context;
    this.#context = context;
    this.#sheets = sheets;
    this.#packer = new Packer(frames);
    this.#program = context.program(vertexShader(sheets.length), fragmentShader(sheets.length));
    gl.useProgram(this.#program);
    gl.uniform1iv(
      gl.getUniformLocation(this.#program, 'sheets'),
      sheets.map((_, unit) => unit),
    );
    this.#buffer = gl.createBuffer();
    this.#array = gl.createVertexArray();
    gl.bindVertexArray(this.#array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    let offset = 0;
    PARTS.forEach((size, location) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE * 4, offset);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
  }

  add(name: string, x: number, y: number, look?: Look): void {
    this.#packer.add(name, x, y, look);
  }

  /** Drops what was added. */
  clear(): void {
    this.#packer.clear();
  }

  /** Draws what was added into the bound framebuffer and viewport, then is empty again. */
  draw(projection: Projection): void {
    const { gl } = this.#context;
    const { data, count, runs } = this.#packer;
    if (count === 0) return;
    gl.useProgram(this.#program);
    setProjection(gl, this.#program, projection);
    gl.uniform2fv(
      gl.getUniformLocation(this.#program, 'sheetSizes'),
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
}
