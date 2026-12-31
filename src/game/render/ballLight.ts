import { altitudeOfWhole, type BallView } from './projection';

// The sun and the air of a ball, which ground, caps and sky share.

/** A colour, each part from 0 to 1. */
export type Colour = readonly [red: number, green: number, blue: number];

export interface BallLight {
  readonly air: Colour;
  /** The first picture of the lowest layer that shines by itself, and with it all that follow. */
  readonly shinesFrom: number | null;
  /** Leaves out the shade of the night, as `LightPass` lays it over everything together with all lights. */
  readonly isLitLater?: boolean;
}

/** The altitude at which the night begins to show. */
const NIGHT_BEGINS = 1.5;

/** How far the camera has come away from the ground, from 0 to 1, where the whole ball is in view. */
export function farnessOf(view: Pick<BallView, 'altitude' | 'width' | 'height'>): number {
  const share = (view.altitude - NIGHT_BEGINS) / (altitudeOfWhole(view) - NIGHT_BEGINS);
  const t = Math.min(Math.max(share, 0), 1);
  return t * t * (3 - 2 * t);
}

/** As in `BALL_LIGHT` below. */
export const airBefore = (sine: number) => (1 - sine) ** 3;

/** GLSL. Lava is grey rock and fire. Only the rock needs the sun. */
export const LAVA_LIGHT = `
vec3 lavaAt(vec3 colour, float day) {
  return colour.b * day + (colour - colour.b);
}`;

/** GLSL. `up` and `steep` are those of a `Place`. */
export const BALL_LIGHT = `
uniform vec3 air;
uniform float night; // 0 close by, where it is day everywhere, to 1
uniform float shade; // the same, or 0 where the night is laid over it later
// To the right, to the top of the screen, and towards the viewer: the light comes from the north-west.
const vec3 SUN = normalize(vec3(-0.52, 0.58, 0.63));

float daylightAt(vec3 up) {
  return mix(1.0, 0.05 + 1.45 * smoothstep(-0.1, 1.0, dot(up, SUN)), shade);
}
vec3 airlightAt(vec3 up) {
  return air * 0.6 * mix(1.0, 0.12 + 0.88 * smoothstep(-0.5, 0.7, dot(up, SUN)), night);
}
// The flatter the look at the ground, the more air lies before it. The sine of the angle, from 0 to 1.
float airBefore(float sine) {
  float thick = 1.0 - sine;
  return thick * thick * thick;
}
vec3 throughAir(vec3 colour, vec3 up, float steep) {
  return mix(colour, airlightAt(up), airBefore(sqrt(steep)));
}
`;

/** Gives the program in use what `BALL_LIGHT` needs. Without `air`, it must not ask for its light. */
export function setBallLight(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  view: BallView,
  { air, isLitLater = false }: Partial<BallLight>,
): void {
  const night = farnessOf(view);
  if (air) gl.uniform3f(gl.getUniformLocation(program, 'air'), ...air);
  gl.uniform1f(gl.getUniformLocation(program, 'night'), night);
  gl.uniform1f(gl.getUniformLocation(program, 'shade'), isLitLater ? 0 : night);
}
