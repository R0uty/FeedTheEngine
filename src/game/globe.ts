import { BREAKS, type FarewellPicture } from './farewell';
import type { PlanetPicture } from './planetPicture';
import type { Scenery } from './scenery';

/** The globe fills this much of the canvas. The rest is for the air around it. */
export const GLOBE_SHARE = 0.86;
/** Seconds for a whole turn. */
const TURN = 90;

const complain = (error: unknown) => console.error('Could not draw the planet.', error);

/** The colour of the air, from 0 to 1. */
export const AIR: Readonly<Record<Scenery, readonly [number, number, number]>> = {
  cinder: [1, 0.42, 0.16],
  green: [0.55, 0.75, 0.62],
  rime: [0.36, 0.6, 1],
};

const VERTEX = `#version 300 es
in vec2 corner;
out vec2 at;
void main() {
  at = corner / ${GLOBE_SHARE.toFixed(2)};
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

// The middle of the map faces the viewer at first, and its edge meets itself on the far side. The
// distance from the middle is chosen so that no part of the map takes more room than another.
const FRAGMENT = `#version 300 es
precision highp float;
const float BREAKS = ${BREAKS.toFixed(3)};
in vec2 at;
out vec4 colour;
uniform sampler2D ground;
uniform sampler2D height;
uniform float turn;
uniform float share;
uniform float marker;
uniform float crack;
uniform vec3 air;

const vec3 SUN = vec3(-0.52, 0.58, 0.63);
const float TILT = 0.32;
const vec3 FIRE = vec3(1.0, 0.34, 0.08);

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Mountains and valleys that no map shows, from wide to narrow.
float relief(vec3 p) {
  return noise(p * 7.0) + 0.5 * noise(p * 17.0) + 0.25 * noise(p * 41.0) + 0.12 * noise(p * 97.0);
}
vec3 turned(vec3 p) {
  float c = cos(TILT), s = sin(TILT);
  p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
  c = cos(turn);
  s = sin(turn);
  return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}
vec2 onMap(vec3 p) {
  float r = sqrt(max(0.5 - 0.5 * p.z, 0.0));
  vec2 way = vec2(p.x, -p.y);
  return 0.5 + way / max(length(way), 1e-4) * r * share;
}
void main() {
  // How far it has broken. Then the pieces drift apart, and the light between them goes out.
  float broken = smoothstep(BREAKS, 1.0, crack);
  vec2 here = at / (1.0 + 0.16 * broken);
  float d = length(here);
  float edge = fwidth(d);
  vec2 sunward = normalize(SUN.xy);
  float side = 0.35 + 0.65 * smoothstep(-0.9, 0.8, dot(here / max(d, 1e-4), sunward));
  float halo = exp(-max(d - 1.0, 0.0) * 26.0) * 0.55 * side;
  // Nothing may be left at the border of the canvas.
  halo *= 1.0 - smoothstep(1.06, ${(1 / GLOBE_SHARE).toFixed(3)}, d);
  float inside = 1.0 - smoothstep(1.0 - edge, 1.0 + edge * 0.5, d);
  vec3 lit = vec3(0.0);
  if (inside > 0.0) {
    vec3 n = vec3(here, sqrt(max(1.0 - d * d, 0.0)));
    vec3 p = turned(n);
    // Frays the borders of the tiles.
    vec3 fray = vec3(noise(p * 60.0), noise(p * 60.0 + 7.0), noise(p * 60.0 + 13.0)) - 0.5;
    vec3 q = normalize(p + fray * 0.022);
    vec2 uv = onMap(q);
    vec4 tile = texture(ground, uv);
    vec3 up = turned(SUN);
    float slope =
      texture(height, uv).r - texture(height, onMap(normalize(q + up * 0.02))).r;
    float land = relief(p);
    slope += (land - relief(p + up * 0.018)) * 1.8;
    float grain = 0.62 + 0.42 * land;
    float sun = max(dot(n, SUN), 0.0);
    float light = 0.05 + 1.6 * smoothstep(0.0, 1.0, sun) * clamp(1.0 + slope * 1.1, 0.3, 1.8);
    lit = tile.rgb * grain * light * (1.0 - tile.a);
    // Lava shines by itself, also at night. Darker crusts drift on it.
    lit += tile.rgb * tile.a * (0.4 + 0.85 * noise(p * 26.0 + 3.0 * noise(p * 11.0)));
    float rim = pow(1.0 - n.z, 3.0);
    lit += air * rim * (0.1 + 0.85 * sun);
    // Where the Engine stands.
    float far = distance(p, vec3(0.0, 0.0, 1.0));
    lit += marker * vec3(1.0, 0.8, 0.5) * (exp(-far * far * 2200.0) * 1.6 + exp(-far * 16.0) * 0.5);
  }
  vec3 rgb = mix(air * halo, lit, inside);
  float solid = max(inside, halo);
  if (crack > 0.0) {
    vec3 p = turned(vec3(here, sqrt(max(1.0 - d * d, 0.0))));
    float vein = noise(p * 3.1 + 1.7) + 0.5 * noise(p * 7.0) + 0.22 * noise(p * 19.0);
    float off = abs(vein - 0.86);
    // The first cracks open at the Engine, the last ones on the far side.
    float reached = smoothstep(0.0, 0.5, crack * 4.6 - distance(p, vec3(0.0, 0.0, 1.0)));
    float opening = min(crack / BREAKS, 1.0);
    float width = reached * (0.012 + 0.1 * opening * opening + 0.17 * broken);
    float open = reached * (1.0 - smoothstep(width * 0.7, width + 0.006, off)) * inside;
    float ember = (1.0 - broken) * (1.0 - broken);
    float core = 1.0 - smoothstep(0.0, width + 0.001, off);
    vec3 heat = mix(FIRE, vec3(1.0, 0.88, 0.66), core * (1.0 - broken));
    float glow = reached * opening * exp(-max(off - width, 0.0) * 16.0) * inside;
    vec3 piece = rgb * (1.0 - 0.7 * broken) + FIRE * glow * 0.8 * ember;
    // Between the pieces, the stars come through.
    float left = 1.0 - smoothstep(0.75, 1.0, broken);
    rgb = mix(piece, heat * (1.0 + 0.5 * opening) * ember, open) * left;
    solid *= mix(1.0, ember, open) * left;
  }
  colour = vec4(rgb, solid);
}`;

/** A planet as a ball that turns, lit from the north-west like everything else. */
export class Globe {
  readonly #canvas: HTMLCanvasElement;
  readonly #gl: WebGL2RenderingContext;
  #uniform: (name: string) => WebGLUniformLocation | null = () => null;
  /** Whether everything is on the GPU. */
  #isReady = false;
  /** What `show` was last given. */
  #shown: Parameters<Globe['show']> | null = null;
  /** Seconds that it has turned. */
  #turned = 0;
  #last: number | null = null;
  /** Whether something changed since it was drawn. */
  #isStale = true;
  #isClosed = false;

  /** `null` if the browser or the driver cannot draw it. */
  static on(canvas: HTMLCanvasElement): Globe | null {
    const gl = canvas.getContext('webgl2', { antialias: false });
    if (!gl) return null;
    try {
      return new Globe(canvas, gl);
    } catch (error) {
      complain(error);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.#canvas = canvas;
    this.#gl = gl;
    // Before the listeners, so that none are left if it fails.
    this.#prepare();
    canvas.addEventListener('webglcontextlost', (event) => {
      // Otherwise it would never come back.
      event.preventDefault();
      // Some browsers show it all white now.
      canvas.style.visibility = 'hidden';
    });
    canvas.addEventListener('webglcontextrestored', () => {
      // One that was lost when the globe was closed comes back once more.
      if (this.#isClosed) {
        this.#release();
        return;
      }
      try {
        this.#prepare();
      } catch (error) {
        // The canvas stays hidden.
        complain(error);
      }
    });
  }

  /** Makes everything on the GPU, at the start and whenever the graphics context is back. */
  #prepare(): void {
    this.#isReady = false;
    try {
      this.#putOnGpu();
      this.#isReady = true;
      this.#canvas.style.visibility = '';
      if (this.#shown) this.show(...this.#shown);
    } catch (error) {
      if (!this.#gl.isContextLost()) throw error;
    }
  }

  #putOnGpu(): void {
    const gl = this.#gl;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('No shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader) ?? 'Broken shader');
    }
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.#uniform = (name) => gl.getUniformLocation(program, name);
    gl.uniform1i(this.#uniform('ground'), 0);
    gl.uniform1i(this.#uniform('height'), 1);
    for (const unit of [0, 1]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
  }

  /** `radius` is that of the planet, in tiles. */
  show(
    ...shown: [picture: PlanetPicture, radius: number, scenery: Scenery, marker: boolean]
  ): void {
    this.#shown = shown;
    if (!this.#isReady) return;
    const [picture, radius, scenery, marker] = shown;
    const gl = this.#gl;
    const { width, height, colours, heights } = picture;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const [unit, format, data] of [
      [0, gl.RGBA, colours],
      [1, gl.LUMINANCE, heights],
    ] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, format, gl.UNSIGNED_BYTE, data);
    }
    // A little less than all, or the outermost pixels would mix with the nothing beside them.
    gl.uniform1f(this.#uniform('share'), (radius - 1.5) / width);
    gl.uniform1f(this.#uniform('marker'), marker ? 1 : 0);
    gl.uniform3fv(this.#uniform('air'), AIR[scenery]);
    this.#isStale = true;
  }

  /** Turns with the time, or stands still. Then it is only drawn again if something changed. */
  frame(nowMs: number, isCalm: boolean, farewell: FarewellPicture | null = null): void {
    // After a while in the background it goes on where it was.
    if (this.#last !== null && !isCalm && !farewell)
      this.#turned += Math.min(Math.max(nowMs - this.#last, 0), 100) / 1000;
    this.#last = nowMs;
    // Once it is back, it is drawn again in any case.
    if (!this.#isReady || this.#gl.isContextLost()) return;
    if (isCalm && !this.#isStale && !farewell) return;
    this.#isStale = false;
    const gl = this.#gl;
    gl.viewport(0, 0, this.#canvas.width, this.#canvas.height);
    // The Engine faces the viewer by the time the first cracks open there.
    const turns = this.#turned / TURN;
    const turn = turns + (Math.round(turns) - turns) * (farewell?.zoom ?? 0);
    gl.uniform1f(this.#uniform('turn'), turn * 2 * Math.PI);
    gl.uniform1f(this.#uniform('crack'), farewell?.crack ?? 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Draws it again, also when it stands still. */
  refresh(): void {
    this.#isStale = true;
  }

  /** It is not needed any more. */
  close(): void {
    this.#isClosed = true;
    this.#release();
  }

  /** Browsers allow only a few contexts, and take their time to notice that one is not needed. */
  #release(): void {
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
