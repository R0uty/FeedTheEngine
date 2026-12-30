import type { Context } from './context';
import { ON_SCREEN, setProjection, type Projection } from './projection';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * The numbers of one shape. A box: its middle, the direction of its first side, half of both sides,
 * half the width of its line or 0 if it is filled, the radius of its corners. A triangle: its three
 * corners, 0 and -1. Then for both the colour and three opacities, one for each corner of a triangle.
 */
export const STRIDE = 14;

/** Shapes in the world, in the order in which they are drawn. Knows nothing of WebGL. */
export class ShapeList {
  data = new Float32Array(64 * STRIDE);
  count = 0;
  /** Goes up with every change. */
  revision = 0;

  /** From point to point, each piece cut off square at its ends, without joints. */
  line(points: readonly Point[], width: number, colour: number, alpha = 1): void {
    points.forEach((to, i) => {
      const from = points[i - 1];
      if (!from) return;
      const [x, y] = [to.x - from.x, to.y - from.y];
      const length = Math.hypot(x, y);
      if (length === 0) return;
      const middle = [(from.x + to.x) / 2, (from.y + to.y) / 2] as const;
      const along = [x / length, y / length] as const;
      this.#add([...middle, ...along, length / 2, width / 2, 0, 0], colour, [alpha, alpha, alpha]);
    });
  }

  rect(x: number, y: number, w: number, h: number, colour: number, alpha = 1): void {
    const [right, bottom] = [
      { x: x + w, y },
      { x, y: y + h },
    ];
    this.triangle({ x, y }, right, bottom, colour, [alpha, alpha, alpha]);
    this.triangle(right, bottom, { x: x + w, y: y + h }, colour, [alpha, alpha, alpha]);
  }

  /** The middle of the line runs along the rectangle. */
  outline(x: number, y: number, w: number, h: number, width: number, colour: number): void {
    this.#add([x + w / 2, y + h / 2, 1, 0, w / 2, h / 2, width / 2, 0], colour, [1, 1, 1]);
  }

  circle(x: number, y: number, radius: number, colour: number, alpha = 1): void {
    this.#add([x, y, 1, 0, radius, radius, 0, radius], colour, [alpha, alpha, alpha]);
  }

  /** The middle of the line runs along the circle. */
  ring(x: number, y: number, radius: number, width: number, colour: number): void {
    this.#add([x, y, 1, 0, radius, radius, width / 2, radius], colour, [1, 1, 1]);
  }

  /** `alphas` are the opacities at the three corners. */
  triangle(
    a: Point,
    b: Point,
    c: Point,
    colour: number,
    alphas: readonly [number, number, number],
  ): void {
    this.#add([a.x, a.y, b.x, b.y, c.x, c.y, 0, -1], colour, alphas);
  }

  clear(): void {
    this.count = 0;
    this.revision += 1;
  }

  #add(place: readonly number[], colour: number, alphas: readonly number[]): void {
    const start = this.count * STRIDE;
    if (start === this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    this.data.set(place, start);
    this.data[start + 8] = ((colour >> 16) & 0xff) / 255;
    this.data[start + 9] = ((colour >> 8) & 0xff) / 255;
    this.data[start + 10] = (colour & 0xff) / 255;
    this.data.set(alphas, start + 11);
    this.count += 1;
    this.revision += 1;
  }
}

const vertexShader = `#version 300 es
${ON_SCREEN}
layout(location = 0) in vec4 place;
layout(location = 1) in vec4 size;
layout(location = 2) in vec3 colour;
layout(location = 3) in vec3 alphas;
out vec4 tint;
// Seen from the middle of the box, along its sides.
out vec2 at;
flat out vec4 box;
void main() {
  int vertex = gl_VertexID & 3;
  box = size;
  at = vec2(0.0);
  vec2 world;
  float alpha = alphas.x;
  if (size.w < 0.0) {
    // The fourth corner lies on the third.
    int corner = min(vertex, 2);
    world = corner == 0 ? place.xy : corner == 1 ? place.zw : size.xy;
    alpha = alphas[corner];
  } else {
    // One pixel larger, as the edge is smoothed on both of its sides.
    float pixel = viewSize.x / (viewPixels.x * view.z);
    vec2 corner = vec2(vertex & 1, vertex >> 1) * 2.0 - 1.0;
    at = corner * (size.xy + size.z + pixel);
    world = place.xy + place.zw * at.x + vec2(-place.w, place.z) * at.y;
  }
  tint = vec4(colour * alpha, alpha);
  gl_Position = onScreen(world);
}
`;

// Triangles have smooth edges because the canvas has several samples for each pixel. Those would be
// too few for thin lines, so the edge of a box is reckoned: how much of the pixel lies inside.
const fragmentShader = `#version 300 es
precision highp float;
in vec4 tint;
in vec2 at;
flat in vec4 box;
out vec4 result;

// Of a pixel whose middle is so far outside an edge.
float inside(float distance, float pixel) {
  return clamp(0.5 - distance / pixel, 0.0, 1.0);
}

void main() {
  // How far a pixel reaches along both sides of the box.
  vec2 pixel = vec2(length(vec2(dFdx(at.x), dFdy(at.x))), length(vec2(dFdx(at.y), dFdy(at.y))));
  float share = 1.0;
  if (box.w >= 0.0) {
    float line = box.z;
    vec2 beyond = abs(at) - box.xy + box.w;
    vec2 outwards = beyond.x > beyond.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    if (box.w > 0.0 && min(beyond.x, beyond.y) > 0.0) outwards = normalize(beyond);
    float distance = dot(beyond, outwards) - box.w;
    float across = length(outwards * pixel);
    share = inside(distance - line, across);
    if (line > 0.0) share -= inside(distance + line, across);
    // Something thinner than a pixel has both of its edges in it.
    vec2 outer = box.xy + line;
    vec2 both =
      clamp(0.5 - (abs(at) - outer) / pixel, 0.0, 1.0) -
      clamp(0.5 - (abs(at) + outer) / pixel, 0.0, 1.0);
    share = min(share, both.x * both.y);
  }
  result = tint * share;
}
`;

/** The sizes of the attributes of the vertex shader, in the order of the packed numbers. */
const PARTS = [4, 4, 3, 3] as const;

/** The numbers of each shape once for each of its corners. */
function fourTimes(shapes: Float32Array, count: number): Float32Array {
  const corners = new Float32Array(count * 4 * STRIDE);
  for (let from = 0, to = 0; from < count * STRIDE; from += STRIDE)
    for (let corner = 0; corner < 4; corner++)
      for (let i = 0; i < STRIDE; i++) corners[to++] = shapes[from + i] ?? 0;
  return corners;
}

/** Lines, rectangles, circles and triangles. They stay until they are cleared. */
export class Shapes extends ShapeList {
  readonly #context: Context;
  readonly #program: WebGLProgram;
  readonly #buffer: WebGLBuffer;
  readonly #array: WebGLVertexArrayObject;
  /** The revision that the buffer holds. */
  #sent = 0;

  constructor(context: Context) {
    super();
    const { gl } = context;
    this.#context = context;
    this.#program = context.program(vertexShader, fragmentShader);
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

  /** Draws all of them into the bound framebuffer and viewport. */
  draw(projection: Projection): void {
    const { gl } = this.#context;
    if (this.count === 0) return;
    if (this.#sent !== this.revision) {
      this.#sent = this.revision;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
      gl.bufferData(gl.ARRAY_BUFFER, fourTimes(this.data, this.count), gl.DYNAMIC_DRAW);
    }
    gl.useProgram(this.#program);
    setProjection(gl, this.#program, projection);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.#array);
    this.#context.drawQuads(0, this.count);
    gl.bindVertexArray(null);
  }
}
