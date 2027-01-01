import type { Frame } from './atlas';
import { BALL_LIGHT, setBallLight } from './ballLight';
import { PICK_SHEET, SMALLEST } from './batch';
import type { Context, Texture } from './context';
import { cutFor, forPieces, type Cut } from './cut';
import { ON_BALL, setProjection, zoomFrom, type BallView, type Projection } from './projection';
import { GROUND_LEVEL, RELIEF_SCALE } from './reliefSheet';

// Painted buildings that stand up: each picture is drawn again and again, a little higher every time, and
// each time only where the building is at least that high. Pits begin below the ground. What is down there is
// seen only where the line of sight goes through the opening. An upright picture leans back from its foot.
// It is drawn in strips, one for each height, so that what is higher covers it and it what is lower.

const vertexShader = (sheets: number) => `#version 300 es
${ON_BALL}${BALL_LIGHT}
uniform vec2 sheetSizes[${sheets}];
uniform int reliefSheet;
uniform float rise; // world pixels from one slice to the next
uniform int below; // slices below the ground
uniform float share; // how far the buildings are up, from 0 to 1
layout(location = 0) in vec2 place;
layout(location = 1) in vec2 part;
layout(location = 2) in vec2 reliefPart;
layout(location = 3) in float sheet;
layout(location = 4) in float alpha;
layout(location = 5) in float most;
layout(location = 6) in float least;
layout(location = 7) in vec4 reliefFrame;
layout(location = 8) in float upright; // how long the whole picture is, or 0 for any other
out vec2 uv;
out vec2 reliefUv;
out vec4 tint;
out float level;
flat out int onSheet;
flat out vec4 frame; // where its heights begin and end
flat out float height;
flat out int isUpright;
out vec2 aside; // from here to the same place at the ground, in pixels of the canvas
void main() {
  height = float(gl_InstanceID - below) * rise;
  // Nothing of it is so high or so deep: all corners in one point. At the ground there is the flat picture
  // already, but around a pit it hides what shows a little beyond the opening.
  isUpright = int(upright > 0.0);
  if (height > most || height < least || (height == 0.0 && least == 0.0 && upright == 0.0)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  onSheet = int(sheet + 0.5);
  vec2 foot = vec2(0.0);
  float lift = height;
  if (upright > 0.0) {
    // From this height to the next.
    if ((gl_VertexID & 2) == 0) lift = min(height + rise, most);
    foot.y = -lift / most * upright;
  }
  uv = (part + foot) / sheetSizes[onSheet];
  reliefUv = reliefPart / sheetSizes[reliefSheet];
  frame = reliefFrame / sheetSizes[reliefSheet].xyxy;
  Spot spot = onBall(place + foot);
  tint = vec4(alpha * (1.0 - airBefore(clamp(spot.steep, 0.0, 1.0))));
  tint.rgb *= daylightAt(spot.up);
  if (upright > 0.0) tint.rgb *= mix(1.0 - 0.35 * share, 1.0, lift / most);
  level = min(log2(spot.scale), ${SMALLEST}.0);
  gl_Position = raised(spot, lift * share);
  aside = (spot.at.xy / spot.at.w - gl_Position.xy / gl_Position.w) * viewPixels * 0.5;
}
`;

const fragmentShader = (sheets: number) => `#version 300 es
precision highp float;
uniform sampler2D sheets[${sheets}];
uniform sampler2D relief;
uniform float rise;
in vec2 uv;
in vec2 reliefUv;
in vec4 tint;
in float level;
flat in int onSheet;
flat in vec4 frame;
flat in float height;
flat in int isUpright;
in vec2 aside;
out vec4 result;
float heightAt(vec4 found) {
  return found.r * 255.0 - ${GROUND_LEVEL}.0;
}
void main() {
${PICK_SHEET(sheets)}
  float smaller = max(level - ${Math.log2(RELIEF_SCALE)}.0, 0.0);
  vec2 atGround = reliefUv - dFdx(reliefUv) * aside.x - dFdy(reliefUv) * aside.y;
  vec4 here = textureLod(relief, reliefUv, smaller);
  float top = heightAt(here);
  if (isUpright == 1) {
    result = texel * tint;
    return;
  }
  // The floor of a pit is exactly as high as the lowest slice.
  if (height < 0.0) {
    if (atGround != clamp(atGround, frame.xy, frame.zw)) discard;
    vec4 opening = textureLod(relief, atGround, smaller);
    if (heightAt(opening) >= 0.0 || opening.g < 0.5) discard;
    top += 0.5;
  }
  if (top < height || here.g < 0.5) discard;
  // What lies well below the top is the side of a wall, and darker towards its foot. At the edge of a
  // wall, heights are mixed from its top and its foot, so this asks for the nearest one as it is.
  vec2 size = vec2(textureSize(relief, 0));
  float nearest = heightAt(textureLod(relief, (floor(reliefUv * size) + 0.5) / size, 0.0));
  // A little off is a slope.
  float off = max(top - height, abs(nearest - height) - 8.0);
  float side = smoothstep(rise * 1.25, rise * 1.25 + 6.5, off);
  texel.rgb *= 1.0 - side * (0.62 - 0.3 * clamp(height / max(top, 1.0), 0.0, 1.0));
  // The light does not reach far down a shaft.
  texel.rgb *= 1.0 - side * 0.9 * clamp(-height / 5.0, 0.0, 1.0);
  result = texel * tint;
}
`;

/** As in the shader: place, part of the picture, part of the heights, sheet, alpha, highest and lowest point, all of the heights, length of an upright picture. */
const PARTS = [2, 2, 2, 1, 1, 1, 1, 4, 1] as const;
const STRIDE = PARTS.reduce((sum, size) => sum + size, 0);
/** World pixels between slices. Each is twice the one before, so few of them move when it changes. */
const RISES = [8, 4, 2, 1] as const;
/** Pixels of the canvas that may lie between two slices, if they were seen from the side. */
const WIDEST = 1;

/** World pixels from one slice to the next. Small on the screen, fewer will do. */
export const riseFor = (view: BallView): number =>
  RISES.find((rise) => rise * zoomFrom(view) * view.ratio <= WIDEST) ?? 1;

/** Draws raised buildings over the flat ones. Only on a ball. */
export class RaisedPass {
  readonly #context: Context;
  readonly #frames: ReadonlyMap<string, Frame>;
  readonly #sheets: readonly Texture[];
  readonly #array: WebGLVertexArrayObject;
  readonly #buffer: WebGLBuffer;
  #data = new Float32Array(64 * 4 * STRIDE);
  #count = 0;
  #most = 0;
  #least = 0;
  /** Which sheet holds the heights. */
  #reliefSheet = 0;
  #cut: Cut | null = null;
  /** How far the buildings are up, from 0 to 1. */
  share = 0;

  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    this.#context = context;
    this.#frames = frames;
    this.#sheets = sheets;
    ({ array: this.#array, buffer: this.#buffer } = context.vertices(PARTS));
  }

  begin(projection: Projection): void {
    this.#count = 0;
    this.#most = 0;
    this.#least = 0;
    this.share = 0;
    this.#cut = cutFor(projection);
  }

  /** Later ones cover earlier ones where both are equally high. `left` and `bottom` are of the picture. */
  add(
    name: string,
    left: number,
    bottom: number,
    alpha: number,
    {
      frame: heights,
      isUpright,
      most,
      least,
    }: { frame: Frame; isUpright: boolean; most: number; least: number },
  ): void {
    const frame = this.#frames.get(name);
    const cut = this.#cut;
    if (!frame || !cut) return;
    this.#most = Math.max(this.#most, most);
    this.#least = Math.min(this.#least, least);
    this.#reliefSheet = heights.sheet;
    // Its top may be in view when its foot is not.
    const isSeen = (x: number, y: number, reach: number) => cut.isSeen(x, y, reach + most);
    const { x, y, w, h, sheet } = frame;
    const top = bottom - h;
    // The shader cuts an upright one into strips.
    const longest = isUpright ? Infinity : cut.longest;
    forPieces({ longest, isSeen }, left, top, w, h, (x0, y0, x1, y1) => {
      let at = this.#count * 4 * STRIDE;
      if (at === this.#data.length) {
        const larger = new Float32Array(this.#data.length * 2);
        larger.set(this.#data);
        this.#data = larger;
      }
      for (let corner = 0; corner < 4; corner++) {
        const [px, py] = [corner & 1 ? x1 : x0, corner > 1 || isUpright ? y1 : y0];
        const [u, v] = [px - left, py - top];
        this.#data.set(
          [
            px,
            py,
            x + u,
            y + v,
            heights.x + u / RELIEF_SCALE,
            heights.y + v / RELIEF_SCALE,
            sheet,
            alpha,
            most,
            least,
            heights.x,
            heights.y,
            heights.x + heights.w,
            heights.y + heights.h,
            isUpright ? h : 0,
          ],
          at,
        );
        at += STRIDE;
      }
      this.#count += 1;
    });
  }

  draw(projection: Projection): void {
    if (this.#count === 0 || this.share <= 0 || projection.kind === 'flat') return;
    const { gl } = this.#context;
    const { length } = this.#sheets;
    const program = this.#context.program(vertexShader(length), fragmentShader(length));
    const at = (name: string) => gl.getUniformLocation(program, name);
    const rise = riseFor(projection);
    gl.useProgram(program);
    setProjection(gl, program, projection);
    setBallLight(gl, program, projection, { isLitLater: true });
    gl.uniform2fv(
      at('sheetSizes'),
      this.#sheets.flatMap(({ width, height }) => [width, height]),
    );
    gl.uniform1iv(
      at('sheets'),
      this.#sheets.map((_, unit) => unit),
    );
    gl.uniform1i(at('relief'), this.#reliefSheet);
    gl.uniform1i(at('reliefSheet'), this.#reliefSheet);
    gl.uniform1f(at('rise'), rise);
    const below = Math.floor(-this.#least / rise);
    gl.uniform1i(at('below'), below);
    gl.uniform1f(at('share'), this.share);
    this.#sheets.forEach(({ texture }, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.#array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.#data, gl.STREAM_DRAW, 0, this.#count * 4 * STRIDE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // One height after the other, each for all buildings: what is higher is nearer to the eye.
    this.#context.drawQuads(0, this.#count, below + Math.floor(this.#most / rise) + 1);
    gl.bindVertexArray(null);
  }
}
