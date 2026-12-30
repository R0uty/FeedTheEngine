import { TILE_SIZE as TILE } from '../../shared/grid';
import type { Frame } from './atlas';
import { Batch } from './batch';
import type { Context, Texture } from './context';
import { canvasSize, setProjection, UNDER_SCREEN, type Projection } from './projection';

/** One pixel of light for so many CSS pixels. Light is soft, so nobody can tell. */
const COARSE = 8;

/** Where the light is painted: a small screen with one more pixel on each side, for the edge. */
export function coarse({ left, top, zoom, width, height }: Projection): Projection {
  const unit = COARSE / zoom;
  return {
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

const layVertex = `#version 300 es
uniform vec2 screen; // CSS pixels
uniform vec2 light; // pixels of the light
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  // Counted from the upper left, where the spare pixel is one wide. Elsewhere it may be more.
  at = (corner * screen / ${COARSE}.0 + 1.0) / light;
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
  readonly #dark: WebGLProgram;
  readonly #lay: WebGLProgram;
  readonly #array: WebGLVertexArrayObject;
  readonly #framebuffer: WebGLFramebuffer;
  readonly #texture: WebGLTexture;
  #size = { width: 0, height: 0 };
  #projection: Projection | null = null;
  #ambient = 0;
  #cover: Texture | null = null;

  /** `frames` and `sheets` hold the pictures of the lights. */
  constructor(context: Context, frames: ReadonlyMap<string, Frame>, sheets: readonly Texture[]) {
    const { gl } = context;
    this.#gl = gl;
    this.#frames = frames;
    this.#lights = new Batch(context, frames, sheets);
    this.#dark = context.program(darkVertex, darkFragment);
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
    this.#lights.clear();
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

  /** Lays a picture of the whole map over all the light, with one pixel for each tile. */
  cover(dark: Texture): void {
    this.#cover = dark;
  }

  /**
   * Paints the light and multiplies it over the world. Leaves the framebuffer, the viewport and the
   * blending as they were.
   */
  end(): void {
    const gl = this.#gl;
    const projection = this.#projection;
    if (!projection) return;
    const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const viewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const isBlending = gl.isEnabled(gl.BLEND);
    const source = gl.getParameter(gl.BLEND_SRC_RGB) as number;
    const destination = gl.getParameter(gl.BLEND_DST_RGB) as number;
    const light = coarse(projection);
    const { width, height } = canvasSize(light);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#framebuffer);
    this.#resize(width, height);
    gl.viewport(0, 0, width, height);
    const colour = [16, 8, 0].map((shift) => ((this.#ambient >> shift) & 0xff) / 255);
    gl.clearBufferfv(gl.COLOR, 0, [...colour, 1]);
    this.#lights.draw(light);

    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.#array);
    if (this.#cover) {
      gl.useProgram(this.#dark);
      setProjection(gl, this.#dark, light);
      gl.bindTexture(gl.TEXTURE_2D, this.#cover.texture);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(viewport[0] ?? 0, viewport[1] ?? 0, viewport[2] ?? 0, viewport[3] ?? 0);
    gl.useProgram(this.#lay);
    gl.uniform2f(gl.getUniformLocation(this.#lay, 'screen'), projection.width, projection.height);
    gl.uniform2f(gl.getUniformLocation(this.#lay, 'light'), width, height);
    gl.bindTexture(gl.TEXTURE_2D, this.#texture);
    gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.blendFunc(source, destination);
    if (!isBlending) gl.disable(gl.BLEND);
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
