import { TILE_SIZE as TILE } from '../../shared/grid';
import { BALL_LIGHT, setBallLight, type BallLight, type Colour } from './ballLight';
import { FRAYED, IN_PARTS, type BallScreen } from './ballScreen';
import type { Context } from './context';
import {
  BELT,
  canvasSize,
  setProjection,
  UNDER_SCREEN_ON_BALL,
  type BallView,
  type Point,
} from './projection';

/** What lies around the poles, where nobody can build. */
export type CapKind = 'molten' | 'ice';

export interface SkyColours {
  readonly space: Colour;
  readonly star: Colour;
}

/** Pixels on each side of the picture of plates, which is made once and repeats. */
const SIDE = 1024;
/** The picture is laid over a cap twice: large plates, and small ones as large as painted lava. */
const LARGE = 1.3;
const SMALL = 9.1;

// Numbers that repeat after a period, so that what is made of them meets itself.
const NOISE = `
float hash(ivec2 cell) {
  uvec2 q = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  return float((n ^ (n >> 15)) >> 8) / 16777216.0;
}
float noise(vec2 at, int period) {
  ivec2 cell = ivec2(floor(at));
  vec2 f = at - floor(at);
  f = f * f * (3.0 - 2.0 * f);
  ivec2 low = (cell % period + period) % period;
  ivec2 high = (low + 1) % period;
  return mix(
    mix(hash(low), hash(ivec2(high.x, low.y)), f.x),
    mix(hash(ivec2(low.x, high.y)), hash(high), f.x), f.y);
}
`;

const wholePicture = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0, 0.0, 1.0);
}
`;

// Red: how light the ground is. Green: how near the next crack is, 1 in its middle.
const paintPlates = `#version 300 es
precision highp float;
precision highp int;
out vec4 result;
${NOISE}
// From 0 to 1, with details of three sizes. The largest repeats so often in the picture.
float cloud(vec2 at, int cells) {
  float sum = 0.0;
  float share = 0.57;
  for (int i = 0; i < 3; i++) {
    sum += share * noise(at * float(cells) + 0.37 * float(i), cells);
    cells *= 2;
    share *= 0.5;
  }
  return sum;
}
// How far the border to the next plate is, and a number of the plate itself.
vec2 plate(vec2 at, int cells) {
  at *= float(cells);
  ivec2 cell = ivec2(floor(at));
  float nearest = 9.0;
  float second = 9.0;
  float number = 0.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      ivec2 other = cell + ivec2(x, y);
      ivec2 name = (other + cells) % cells;
      vec2 middle = vec2(other) + 0.1 + 0.8 * vec2(hash(name), hash(name + 71));
      float far = distance(at, middle);
      if (far < nearest) {
        second = nearest;
        nearest = far;
        number = hash(name + 137);
      } else second = min(second, far);
    }
  return vec2(second - nearest, number);
}
void main() {
  vec2 at = gl_FragCoord.xy / ${SIDE}.0;
  vec2 bend = vec2(cloud(at, 16), cloud(at + 0.5, 16)) - 0.5;
  bend += 0.4 * (vec2(cloud(at, 60), cloud(at + 0.5, 60)) - 0.5);
  vec2 large = plate(at + bend * 0.055, 13);
  vec2 small = plate(at + bend * 0.03, 34);
  float crack = max(exp(-large.x * 7.0), 0.62 * exp(-small.x * 9.0));
  // Edges of the plates catch the light on one side.
  float slope = cloud(at, 30) - cloud(at + vec2(-0.006, 0.006), 30);
  float light = 0.42 + 0.22 * large.y + 0.12 * small.y + 1.1 * slope
    + 0.45 * (cloud(at, 70) - 0.5);
  result = vec4(clamp(light, 0.0, 1.0), crack, 0.0, 1.0);
}
`;

/** GLSL: the ground of a cap, from the picture of both sizes of plates. */
const GROUND: Readonly<Record<CapKind, string>> = {
  // Crusts of rock drift on what is molten and glows between them, most of all along large cracks.
  molten: `
vec3 groundAt(vec2 large, vec2 small, float day) {
  float river = smoothstep(0.5, 0.95, large.y);
  float heat = smoothstep(0.62 - 0.42 * river, 0.98 - 0.35 * river, small.y);
  vec3 rock = vec3(0.30, 0.265, 0.255) * small.x * (0.55 + 0.9 * large.x) * (1.0 - 0.5 * small.y);
  vec3 ember = vec3(0.30, 0.055, 0.008) * small.y * small.y * (0.5 + river);
  vec3 fire = mix(vec3(0.80, 0.21, 0.02), vec3(1.0, 0.60, 0.20), heat * (0.55 + 0.45 * river));
  return mix(rock * day + ember, fire, heat);
}`,
  // Snow on plates of ice, with deep cracks between them. Darker than snow is, as the brightest thing
  // of all is the Engine.
  ice: `
vec3 groundAt(vec2 large, vec2 small, float day) {
  float deep = smoothstep(0.70, 0.98, small.y) * 0.7;
  float open = smoothstep(0.80, 0.98, large.y);
  vec3 plate = mix(vec3(0.24, 0.31, 0.33), vec3(0.47, 0.52, 0.52), large.x);
  plate *= 0.46 + 0.46 * small.x;
  return mix(plate, vec3(0.06, 0.14, 0.16), max(deep, open)) * day;
}`,
};

/** GLSL: how much of the ground the cap covers. */
const FRAY = `
  float line = place.world.y / ${TILE}.0 + float(middleTile.y);
  float inside = min(line, ${BELT.across}.0 - line);
  if (inside >= ${FRAYED}.0) discard;
  float cover = 1.0;
  if (inside > 0.0) {
    // The numbers repeat after one way around the belt.
    vec2 at = vec2(place.world.x / ${TILE}.0 + float(middleTile.x), line);
    float reach = 0.25 + 1.8 * noise(at / 4.0, ${BELT.around / 4})
      + 0.7 * noise(at * 2.0, ${BELT.around * 2});
    float soft = clamp(place.scale / ${TILE}.0, 0.05, 0.25);
    cover = 1.0 - smoothstep(reach - soft, reach + soft, inside);
  }`;

/**
 * With `isFrayed` for the squares of the screen where the cap ends. Elsewhere there is nothing but cap,
 * and a short shader is a fast one without a graphics card.
 */
const capShader = (kind: CapKind, isFrayed: boolean) => `#version 300 es
precision highp float;
precision highp int;
${UNDER_SCREEN_ON_BALL}${BALL_LIGHT}${isFrayed ? NOISE : ''}
uniform sampler2D plates;
uniform vec2 turn; // sine and cosine of the longitude that the camera looks at
out vec4 result;
${GROUND[kind]}

void main() {
  Place place = underScreen(gl_FragCoord.xy);
  if (place.steep <= 0.0) discard;
${isFrayed ? FRAY : '  const float cover = 1.0;'}
  // Seen from the pole, a cap is a disc, and nothing on it is stretched to one side.
  vec3 p = place.onGlobe;
  float size = 1.0 / (1.0 + abs(p.y));
  vec2 disc = vec2(turn.y * p.x + turn.x * p.z, turn.y * p.z - turn.x * p.x) * size;
  if (p.y < 0.0) disc = disc.yx + 0.37;
  // Pixels of the picture for each of the canvas. A driver cannot work it out behind an "if".
  float pixels = place.scale * length(p.xz) / RADIUS * size * ${SIDE}.0;
  vec2 large = textureLod(plates, disc * ${LARGE}, log2(pixels * ${LARGE})).rg;
  vec2 small = textureLod(plates, disc.yx * ${SMALL}, log2(pixels * ${SMALL})).rg;
  vec3 colour = groundAt(large, small, daylightAt(place.up));
  result = vec4(throughAir(colour, place.up, place.steep), 1.0) * cover;
}
`;

/** GLSL: what the sky is given of a ball that breaks. */
const AFTERGLOW = `uniform vec2 off; // how far the ball is off its place, in pixels of the canvas
uniform float airLeft;
uniform vec3 fire; // that the inside sheds on what is around it
`;

/** With `isWhole`, also behind the ball, for when it breaks. */
const skyShader = (isWhole: boolean) => `#version 300 es
precision highp float;
precision highp int;
${UNDER_SCREEN_ON_BALL}${BALL_LIGHT}${NOISE}
uniform float ratio; // pixels of the canvas for each CSS pixel
uniform vec3 space;
uniform vec3 star;
${isWhole ? AFTERGLOW : ''}out vec4 result;
void main() {
  Place place = underScreen(gl_FragCoord.xy${isWhole ? ' - off' : ''});
${isWhole ? '' : '  if (place.steep > 0.0) discard;\n'}  // Each star has a square of the sky to itself.
  vec2 pixel = gl_FragCoord.xy / ratio;
  ivec2 cell = ivec2(pixel / 46.0);
  float size = 0.7 + 1.1 * pow(hash(cell + 311), 4.0);
  vec2 middle = (vec2(cell) + 0.06 + 0.88 * vec2(hash(cell), hash(cell + 101))) * 46.0;
  float shine = 1.0 - smoothstep(size - 0.5, size + 0.5, distance(pixel, middle));
  vec3 sky = space + star * shine * (0.15 + 0.6 * hash(cell + 211));
  float outside = sqrt(1.0 - place.steep) - 1.0;
${
  isWhole
    ? `  sky = mix(sky, airlightAt(place.up), exp(-abs(outside) * 26.0) * airLeft);
  result = vec4(sky + fire * exp(-max(outside + 0.1, 0.0) * 3.2), 1.0);`
    : '  result = vec4(mix(sky, airlightAt(place.up), exp(-outside * 26.0)), 1.0);'
}
}
`;

/** All of a ball that is not its belt: the caps, which fray into it, the air and the stars. */
export class CapPass {
  readonly #context: Context;
  readonly #programs: Readonly<Record<'cap' | 'fray' | 'sky', WebGLProgram>>;
  readonly #plates: WebGLTexture;
  #wholeSky: WebGLProgram | null = null;
  /** Without attributes, as the vertex shader counts the corners. */
  readonly #nothing: WebGLVertexArrayObject;

  constructor(context: Context, kind: CapKind) {
    this.#context = context;
    this.#nothing = context.gl.createVertexArray();
    this.#plates = this.#paint();
    this.#programs = {
      cap: context.program(IN_PARTS, capShader(kind, false)),
      fray: context.program(IN_PARTS, capShader(kind, true)),
      sky: context.program(IN_PARTS, skyShader(false)),
    };
  }

  /**
   * To be drawn over the ground, into the bound framebuffer and viewport. `screen` must show the same
   * view.
   */
  drawCaps(screen: BallScreen, view: BallView, light: BallLight): void {
    const { gl } = this.#context;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#plates);
    const longitude = (view.x / (BELT.around * TILE)) * 2 * Math.PI;
    for (const part of ['cap', 'fray'] as const) {
      if (!screen.has(part)) continue;
      const program = this.#use(part, view, light);
      const turn = gl.getUniformLocation(program, 'turn');
      gl.uniform2f(turn, Math.sin(longitude), Math.cos(longitude));
      screen.fill(part);
    }
  }

  /** The same for all that is beside the ball. It hides what stands beyond the horizon. */
  drawSky(screen: BallScreen, view: BallView, light: BallLight, { space, star }: SkyColours): void {
    if (!screen.has('sky')) return;
    const { gl } = this.#context;
    const program = this.#use('sky', view, light);
    const at = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform1f(at('ratio'), canvasSize(view).height / view.height);
    gl.uniform3f(at('space'), ...space);
    gl.uniform3f(at('star'), ...star);
    screen.fill('sky');
  }

  /**
   * The sky over all of the screen, for a ball that breaks: what is not covered by its pieces. The air
   * goes from 1 to 0, and `fire` is the light of the inside around the ball.
   */
  drawWholeSky(
    view: BallView,
    light: BallLight,
    { space, star }: SkyColours,
    { off, airLeft, fire }: { off: Point; airLeft: number; fire: Colour },
  ): void {
    const { gl } = this.#context;
    // Only at the end of a planet, so not made before.
    const program = (this.#wholeSky ??= this.#context.program(wholePicture, skyShader(true)));
    gl.disable(gl.BLEND);
    gl.useProgram(program);
    setProjection(gl, program, view);
    setBallLight(gl, program, view, light);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const ratio = canvasSize(view).height / view.height;
    gl.uniform1f(at('ratio'), ratio);
    gl.uniform3f(at('space'), ...space);
    gl.uniform3f(at('star'), ...star);
    gl.uniform2f(at('off'), off.x * ratio, off.y * ratio);
    gl.uniform1f(at('airLeft'), airLeft);
    gl.uniform3f(at('fire'), ...fire);
    gl.bindVertexArray(this.#nothing);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  #use(part: 'cap' | 'fray' | 'sky', view: BallView, light: BallLight): WebGLProgram {
    const { gl } = this.#context;
    const program = this.#programs[part];
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(program);
    setProjection(gl, program, view);
    setBallLight(gl, program, view, light);
    return program;
  }

  #paint(): WebGLTexture {
    const { gl, isSlow } = this.#context;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(SIDE) + 1, gl.RG8, SIDE, SIDE);
    // Mixing two sizes takes a fifth of the time of a cap without a graphics card. On wild ground nobody
    // sees where one size gives way to the next.
    const filter = isSlow ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    const framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, SIDE, SIDE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.#context.program(wholePicture, paintPlates));
    gl.bindVertexArray(this.#nothing);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(framebuffer);
    gl.generateMipmap(gl.TEXTURE_2D);
    return texture;
  }
}
