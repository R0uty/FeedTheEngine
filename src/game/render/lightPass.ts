import { TILE_SIZE as TILE } from '../../shared/grid';
import type { Frame } from './atlas';
import { Batch } from './batch';
import { BALL_LIGHT, setBallLight } from './ballLight';
import type { Context, Texture } from './context';
import {
  BELT,
  canvasSize,
  setProjection,
  UNDER_SCREEN,
  UNDER_SCREEN_ON_BALL,
  zoomFrom,
  type BallView,
  type FlatView,
  type Projection,
} from './projection';

/** One pixel of light for so many CSS pixels. Light is soft, so nobody can tell. */
const COARSE = 8;
/** How many rows of a cap can be made out beyond a part of the belt that is in sight. */
const CAP_IN_SIGHT = 20;

/** Premultiplied, each part from 0 to 1. */
export type Shade = readonly [red: number, green: number, blue: number, alpha: number];

/** Light is soft, so larger pieces than those of pictures will do, and from afar still larger ones. */
const longestLight = (projection: Projection) =>
  projection.kind === 'flat' ? Infinity : TILE * Math.max(4, 2 / zoomFrom(projection));

/**
 * Where the light is painted: a small screen with one more pixel on each side, for the edge. A ball has
 * none, as it lies around the middle of the screen: its pixels fill the screen exactly.
 */
export function coarse(projection: FlatView): FlatView;
export function coarse(projection: Projection): Projection;
export function coarse(projection: Projection): Projection {
  if (projection.kind === 'ball') return { ...projection, ratio: 1 / COARSE };
  const { left, top, zoom, width, height } = projection;
  const unit = COARSE / zoom;
  return {
    kind: 'flat',
    left: left - unit,
    top: top - unit,
    zoom: 1 / unit,
    width: Math.ceil(width / COARSE) + 2,
    height: Math.ceil(height / COARSE) + 2,
    ratio: 1,
  };
}

// Both rectangles cover all that is drawn into. They have no attributes: the shader counts corners.
const darkVertex = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, 0.0, 1.0);
}
`;

const darkFragment = `#version 300 es
precision highp float;
${UNDER_SCREEN}
uniform sampler2D dark;
out vec4 result;
void main() {
  vec2 at = underScreen(gl_FragCoord.xy) / (vec2(textureSize(dark, 0)) * ${TILE}.0);
  // Nothing is dark beyond the map.
  if (any(lessThan(at, vec2(0.0))) || any(greaterThanEqual(at, vec2(1.0)))) discard;
  result = textureLod(dark, at, 0.0);
}
`;

// The light where nothing shines: that of the day or the night. The air before the ground hides what is
// dark behind it, so it takes no part in this.
const dayFragment = `#version 300 es
precision highp float;
${UNDER_SCREEN_ON_BALL}${BALL_LIGHT}
uniform vec3 ambient;
out vec4 result;
void main() {
  Place place = underScreen(gl_FragCoord.xy);
  float clear = 1.0 - airBefore(sqrt(max(place.steep, 0.0)));
  result = vec4(mix(vec3(1.0), ambient * daylightAt(place.up), clear), 1.0);
}
`;

// The texture of the dark repeats in the east and west.
const darkFragmentOnBall = `#version 300 es
precision highp float;
precision highp int;
${UNDER_SCREEN_ON_BALL}${BALL_LIGHT}
uniform sampler2D dark;
uniform vec4 beyond; // the dark where the map ends
out vec4 result;
void main() {
  Place place = underScreen(gl_FragCoord.xy);
  if (place.steep <= 0.0) discard;
  vec2 map = vec2(${BELT.around}.0, ${BELT.across}.0);
  vec2 at = place.world / ${TILE}.0 + vec2(middleTile);
  // So near to a pole, the row is too large a number.
  if (abs(place.onGlobe.y) > 0.98) at.y = place.onGlobe.y > 0.0 ? -map.y : 2.0 * map.y;
  // From afar, one pixel covers several tiles.
  float apart = min(place.scale / ${TILE}.0, 8.0) * 0.25;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 to = vec2(i & 1, i >> 1) * 2.0 - 1.0;
    sum += textureLod(dark, (at + to * apart) / map, 0.0);
  }
  // On a cap the dark of the last row goes on, until it is as dark as where nobody has been.
  float outside = max(-at.y, at.y - map.y);
  result = mix(sum * 0.25, beyond, smoothstep(0.0, ${CAP_IN_SIGHT}.0, outside));
  result *= 1.0 - airBefore(sqrt(place.steep));
}
`;

const layVertex = `#version 300 es
uniform vec2 screen; // CSS pixels
uniform vec2 light; // pixels of the light
uniform float spare; // pixels of the light beyond each edge of the screen
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // Counted from the upper left, where the spare pixel is one wide. Elsewhere it may be more.
  at = (corner * screen / ${COARSE}.0 + spare) / light;
  at.y = 1.0 - at.y;
  gl_Position = vec4(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0.0, 1.0);
}
`;

const layFragment = `#version 300 es
precision highp float;
uniform sampler2D lights;
in vec2 at;
out vec4 result;
void main() {
  result = texture(lights, at);
}
`;

/** Darkens what is drawn so far, except where something shines. */
export class LightPass {
  readonly #gl: WebGL2RenderingContext;
  readonly #frames: ReadonlyMap<string, Frame>;
  readonly #lights: Batch;
  readonly #context: Context;
  readonly #lay: WebGLProgram;
  // Kept, as the context looks them up by all of their source.
  #day: WebGLProgram | null = null;
  readonly #darks: Partial<Record<Projection['kind'], WebGLProgram>> = {};
  readonly #array: WebGLVertexArrayObject;
  readonly #framebuffer: WebGLFramebuffer;
  readonly #texture: WebGLTexture;
  #size = { width: 0, height: 0 };
  #projection: Projection | null = null;
  #ambient = 0;
  #cover: Texture | null = null;
  #beyond: Shade = [0, 0, 0, 0];

  /** `frames` and `sheets` hold the pictures of the lights. */
  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    const { gl } = context;
    this.#gl = gl;
    this.#frames = frames;
    this.#lights = new Batch(context, frames, sheets);
    this.#context = context;
    this.#lay = context.program(layVertex, layFragment);
    this.#array = gl.createVertexArray();
    this.#framebuffer = gl.createFramebuffer();
    this.#texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.#texture);
    for (const [name, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, name, value);
  }

  /** `ambient` is the light where nothing shines, as 0xRRGGBB. Nothing is drawn before `end`. */
  begin(projection: Projection, ambient: number): void {
    this.#projection = projection;
    this.#ambient = ambient;
    this.#cover = null;
    // A frame that broke off leaves its lights behind.
    this.#lights.begin(projection, longestLight(projection));
  }

  /** `frame` is a round picture that is as wide as `radius` says, whatever its own size. */
  add(
    x: number,
    y: number,
    radius: number,
    colour: number,
    strength: number,
    frame = 'glow',
  ): void {
    this.#lights.add(frame, x, y, {
      scale: (radius * 2) / (this.#frames.get(frame)?.w ?? 1),
      tint: colour,
      alpha: Math.min(strength, 1),
      // Many lights together stay warm. Added up, they would turn yellow.
      blend: 'screen',
    });
  }

  /**
   * Lays a picture of the whole map over all the light, with one pixel for each tile. `beyond` is the
   * dark on the caps of a ball, far from the map.
   */
  cover(dark: Texture, beyond: Shade = [0, 0, 0, 0]): void {
    this.#cover = dark;
    this.#beyond = beyond;
  }

  /**
   * Paints the light and multiplies it over the world, which is on the canvas and fills it. Asks the
   * GPU for nothing, as the answer would be waited for in every frame.
   */
  end(): void {
    const gl = this.#gl;
    const projection = this.#projection;
    if (!projection) return;
    const light = coarse(projection);
    const { width, height } = canvasSize(light);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    this.#resize(width, height);
    gl.viewport(0, 0, width, height);
    const colour = [16, 8, 0].map((shift) => ((this.#ambient >> shift) & 0xff) / 255);
    if (light.kind === 'flat') gl.clearBufferfv(gl.COLOR, 0, [...colour, 1]);
    else this.#paintDay(light, colour);
    this.#lights.draw(light);

    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.#array);
    if (this.#cover) {
      this.#useDark(light);
      gl.bindTexture(gl.TEXTURE_2D, this.#cover.texture);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    const canvas = canvasSize(projection);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(this.#lay);
    const isFlat = projection.kind === 'flat';
    const shown = isFlat ? projection : { width: width * COARSE, height: height * COARSE };
    gl.uniform2f(gl.getUniformLocation(this.#lay, 'screen'), shown.width, shown.height);
    gl.uniform2f(gl.getUniformLocation(this.#lay, 'light'), width, height);
    gl.uniform1f(gl.getUniformLocation(this.#lay, 'spare'), isFlat ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, this.#texture);
    gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /** Fills the light of a ball, where it differs from place to place. */
  #paintDay(view: BallView, ambient: readonly number[]): void {
    const gl = this.#gl;
    const program = (this.#day ??= this.#context.program(darkVertex, dayFragment));
    gl.useProgram(program);
    setProjection(gl, program, view);
    setBallLight(gl, program, view, {});
    gl.uniform3fv(gl.getUniformLocation(program, 'ambient'), ambient);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.#array);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  #useDark(light: Projection): void {
    const gl = this.#gl;
    const isFlat = light.kind === 'flat';
    const program = (this.#darks[light.kind] ??= this.#context.program(
      darkVertex,
      isFlat ? darkFragment : darkFragmentOnBall,
    ));
    gl.useProgram(program);
    setProjection(gl, program, light);
    if (!isFlat) gl.uniform4f(gl.getUniformLocation(program, 'beyond'), ...this.#beyond);
  }

  /** Expects the framebuffer to be bound. */
  #resize(width: number, height: number): void {
    if (this.#size.width === width && this.#size.height === height) return;
    this.#size = { width, height };
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#texture, 0);
  }
}
