import { TILE_SIZE as TILE } from '../../shared/grid';

// Where a point of the map lies on the screen, for the shaders and for the CPU. Screens are measured in
// CSS pixels, as camera and pointer are; `ratio` says how many pixels of the canvas each has. The map is
// measured in world pixels, `TILE` for each tile.

interface Screen {
  width: number;
  height: number;
  ratio: number;
}

/** `left` and `top` are the world point at the upper left corner of the screen. */
export interface FlatView extends Screen {
  kind: 'flat';
  left: number;
  top: number;
  zoom: number;
}

/**
 * A belt around a ball, seen from above. North is always up. The ball has the radius 1, and what the
 * camera looks at lies in the middle of the screen.
 */
export interface BallView extends Screen {
  kind: 'ball';
  /** What the camera looks at, in world pixels. */
  x: number;
  y: number;
  /** How far the camera is from there. Without tilt, that is its height above the ground. */
  altitude: number;
  /** In radians. 0 looks straight down, more looks towards the northern horizon. */
  tilt: number;
}

export type Projection = FlatView | BallView;

export interface Point {
  x: number;
  y: number;
}

/** The belt in tiles, as in `src/world/grid.ts`. */
export const BELT = { around: 384, across: 124 } as const;
/** Of the ball, in world pixels. Tiles have their full size on its equator. */
const BALL_RADIUS = (BELT.around * TILE) / (2 * Math.PI);
const EQUATOR = (BELT.across * TILE) / 2;
/** Half the height of the screen, as seen from a distance of 1: the field of view is 40 degrees. */
const HALF = Math.tan((20 * Math.PI) / 180);

/** The canvas pixels that show this: what the canvas and the viewport must measure. */
export function canvasSize({ width, height, ratio }: Screen): { width: number; height: number } {
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) };
}

/** The altitude from which the equator has this zoom, in a screen this high. */
export const altitudeAt = (zoom: number, height: number): number =>
  height / (2 * HALF * zoom * BALL_RADIUS);

/** The zoom at the equator. */
export const zoomFrom = ({ altitude, height }: Pick<BallView, 'altitude' | 'height'>): number =>
  altitudeAt(altitude, height);

/** The altitude from which the ball fills this share of the shorter side of the screen. */
export function altitudeOfWhole({ width, height }: Omit<Screen, 'ratio'>, share = 1): number {
  const side = HALF * share * Math.min(width / height, 1);
  return Math.hypot(side, 1) / side - 1;
}

/** How much smaller a tile of a row looks than one at the equator, from 0 to 1. */
export const shrinkOf = (y: number): number => 1 / Math.cosh((EQUATOR - y) / BALL_RADIUS);

function anglesOf({ y, tilt }: BallView) {
  const [sinTilt, cosTilt] = [Math.sin(tilt), Math.cos(tilt)];
  return { sinTilt, cosTilt, sinRow: Math.tanh((EQUATOR - y) / BALL_RADIUS), cosRow: shrinkOf(y) };
}

/**
 * Where the line of sight through a point of the screen meets the ball: towards the east, the north and
 * away from the ground, as seen from what the camera looks at. Beside the ball, where it comes nearest
 * to it. `steep` is as in `underScreen` below: 0 or less there.
 */
function sight(p: BallView, x: number, y: number) {
  const { sinTilt, cosTilt } = anglesOf(p);
  const { altitude: h, width, height } = p;
  const [right, up] = [(x * 2 - width) / height, 1 - (y * 2) / height].map((o) => o * HALF) as [
    number,
    number,
  ];
  const o2 = right ** 2 + up ** 2;
  // As in `underScreen` below, where it is explained.
  const a = 1 + o2;
  const b = up * sinTilt - cosTilt + h * o2;
  const c = 2 * h * up * sinTilt + h ** 2 * o2;
  const d = b ** 2 - a * c;
  const beyond = d <= 0 ? -b / a : c / (Math.sqrt(d) - b);
  const rise = (h + beyond) * up;
  return {
    steep: d / a,
    far: h + beyond,
    east: (h + beyond) * right,
    north: rise * cosTilt + beyond * sinTilt,
    out: rise * sinTilt - beyond * cosTilt,
  };
}

/** To the right, to the top of the screen, and towards the viewer, from the middle of the ball. */
export type Direction = readonly [number, number, number];

/** Which way is up at a place of the map. */
function upAt(p: BallView, x: number, y: number): Direction {
  const { sinTilt, cosTilt, sinRow, cosRow } = anglesOf(p);
  const turn = (x - p.x) / BALL_RADIUS;
  const [axis, ring] = [Math.tanh((EQUATOR - y) / BALL_RADIUS), shrinkOf(y)];
  const front = ring * Math.cos(turn);
  const north = axis * cosRow - front * sinRow;
  const out = axis * sinRow + front * cosRow;
  return [ring * Math.sin(turn), north * cosTilt + out * sinTilt, out * cosTilt - north * sinTilt];
}

/** Which ways are east, north and up at a place of the map. */
export function axesAt(
  p: BallView,
  x: number,
  y: number,
): readonly [east: Direction, north: Direction, up: Direction] {
  const { sinTilt, cosTilt, sinRow, cosRow } = anglesOf(p);
  const up = upAt(p, x, y);
  const turn = (x - p.x) / BALL_RADIUS;
  const east: Direction = [
    Math.cos(turn),
    Math.sin(turn) * (sinRow * cosTilt - cosRow * sinTilt),
    -Math.sin(turn) * (cosRow * cosTilt + sinRow * sinTilt),
  ];
  const north: Direction = [
    up[1] * east[2] - up[2] * east[1],
    up[2] * east[0] - up[0] * east[2],
    up[0] * east[1] - up[1] * east[0],
  ];
  return [east, north, up];
}

/** `null` behind the horizon. On a flat map there is none. `lift` is in world pixels above the ground. */
export function toScreen(p: FlatView, x: number, y: number): Point;
export function toScreen(p: Projection, x: number, y: number, lift?: number): Point | null;
export function toScreen(p: Projection, x: number, y: number, lift = 0): Point | null {
  if (p.kind === 'flat') return { x: (x - p.left) * p.zoom, y: (y - p.top) * p.zoom };
  const { sinTilt, cosTilt } = anglesOf(p);
  const [right, up, back] = upAt(p, x, y);
  const eye = cosTilt + p.altitude;
  if (up * sinTilt + back * eye <= 1) return null;
  const out = 1 + lift / BALL_RADIUS;
  const size = p.height / (2 * HALF * (eye - back * out));
  return {
    x: p.width / 2 + right * out * size,
    y: p.height / 2 - (up * out - sinTilt) * size,
  };
}

/**
 * Tells whether something can be seen that lies around a place of the map and reaches no further than
 * `reach` world pixels from it. It may say so of something just out of view, but never the reverse.
 */
export function seenOnBall(p: BallView): (x: number, y: number, reach: number) => boolean {
  const { sinTilt, cosTilt, sinRow, cosRow } = anglesOf(p);
  const eye = cosTilt + p.altitude;
  // How far the horizon is.
  const horizon = Math.sqrt(sinTilt ** 2 + eye ** 2 - 1);
  const wide = (HALF * p.width) / p.height;
  return (x, y, reach) => {
    const turn = (x - p.x) / BALL_RADIUS;
    const [axis, ring] = [Math.tanh((EQUATOR - y) / BALL_RADIUS), shrinkOf(y)];
    const front = ring * Math.cos(turn);
    const north = axis * cosRow - front * sinRow;
    const out = axis * sinRow + front * cosRow;
    const up = north * cosTilt + out * sinTilt;
    const back = out * cosTilt - north * sinTilt;
    const r = reach / BALL_RADIUS;
    if (up * sinTilt + back * eye <= 1 - r * (horizon + r / 2)) return false;
    const far = eye - back + r;
    return (
      Math.abs(ring * Math.sin(turn)) - r <= wide * far && Math.abs(up - sinTilt) - r <= HALF * far
    );
  };
}

/**
 * The world point under a point of the screen, or `null` beside the ball. Counted from what the camera
 * looks at, so `x` may go on beyond the last column. On a cap, `y` lies beyond the map.
 */
export function underPoint(p: FlatView, x: number, y: number): Point;
export function underPoint(p: Projection, x: number, y: number): Point | null;
export function underPoint(p: Projection, x: number, y: number): Point | null {
  if (p.kind === 'flat') return { x: p.left + x / p.zoom, y: p.top + y / p.zoom };
  const ground = groundUnder(p, x, y);
  return ground && { x: ground.x, y: ground.y };
}

/**
 * As `underPoint`, with the `scale` of a `Place` in the shaders below, and the sine of the angle at which
 * the line of sight meets the ground.
 */
export function groundUnder(
  p: BallView,
  x: number,
  y: number,
): { x: number; y: number; scale: number; sine: number } | null {
  const at = sight(p, x, y);
  if (at.steep <= 0) return null;
  const { sinRow, cosRow } = anglesOf(p);
  const along = at.north * cosRow + at.out * sinRow;
  const front = cosRow + at.out * cosRow - at.north * sinRow;
  return {
    x: p.x + Math.atan2(at.east, front) * BALL_RADIUS,
    y: p.y - Math.atanh(along / (cosRow ** 2 - sinRow * along)) * BALL_RADIUS,
    scale:
      ((at.far * HALF * 2) / canvasSize(p).height / Math.hypot(at.east, front)) *
      (BALL_RADIUS / Math.sqrt(Math.max(Math.sqrt(at.steep), 0.05))),
    sine: Math.sqrt(Math.min(at.steep, 1)),
  };
}

/**
 * Which row the camera has to look at, so that the row `y` comes to lie under a point of the screen. If
 * none does, the nearest. `null` if that point is beside the ball.
 */
export function rowToLookAt(p: BallView, y: number, at: Point): number | null {
  const seen = sight(p, at.x, at.y);
  if (seen.steep <= 0) return null;
  const [north, out] = [seen.north, 1 + seen.out];
  const sine = Math.tanh((EQUATOR - y) / BALL_RADIUS) / Math.hypot(north, out);
  const latitude = Math.asin(Math.min(Math.max(sine, -1), 1)) - Math.atan2(north, out);
  return EQUATOR - Math.atanh(Math.sin(latitude)) * BALL_RADIUS;
}

/**
 * The row under a point of the screen, and how steeply the line of sight meets it: the square of the
 * sine of the angle. Beside the ball, that is 0 or less, and the row is that of the nearest place.
 */
export function rowUnder(p: BallView, x: number, y: number): { y: number; steep: number } {
  const { steep, east, north, out } = sight(p, x, y);
  const { sinRow, cosRow } = anglesOf(p);
  const length = steep <= 0 ? Math.hypot(east, north, 1 + out) : 1;
  const axis = (sinRow + north * cosRow + out * sinRow) / length;
  return { y: EQUATOR - Math.atanh(Math.min(Math.max(axis, -1), 1)) * BALL_RADIUS, steep };
}

// Guarded, so that one shader may have both directions.
const UNIFORMS = `
#ifndef PROJECTION
#define PROJECTION
uniform highp vec3 view; // left, top, zoom
uniform highp vec2 viewSize; // CSS pixels
uniform highp vec2 viewPixels; // canvas pixels
#endif
`;

/** GLSL: `vec4 onScreen(vec2 world)`, the clip position of a world point of a flat map. */
export const ON_SCREEN = `${UNIFORMS}
highp vec4 onScreen(highp vec2 world) {
  highp vec2 at = (world - view.xy) * view.z / viewSize;
  return vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
}
`;

/**
 * GLSL: `vec2 underScreen(vec2 pixel)`, the world point of a flat map under a pixel of the canvas. The
 * pixel is given as `gl_FragCoord.xy` is: from the lower left corner.
 */
export const UNDER_SCREEN = `${UNIFORMS}
highp vec2 underScreen(highp vec2 pixel) {
  highp vec2 at = vec2(pixel.x / viewPixels.x, 1.0 - pixel.y / viewPixels.y);
  return view.xy + at * viewSize / view.z;
}
`;

const BALL_UNIFORMS = `
#ifndef BALL
#define BALL
uniform highp vec2 viewPixels; // canvas pixels
uniform highp vec2 lens; // half the screen, as seen from a distance of 1
uniform highp float altitude;
uniform highp vec2 tilt; // sine and cosine
uniform highp vec2 row; // sine and cosine of the latitude that the camera looks at
uniform highp ivec2 middleTile; // the tile there
uniform highp vec2 middleRest; // and the world pixels from its corner
const highp float RADIUS = ${BALL_RADIUS.toFixed(4)};
#endif
`;

/**
 * GLSL: `Spot onBall(vec2 world)`, where a world point lies on the screen, by any name of its column.
 * Counted as in `underScreen` below. A driver's own sine may be coarse, so it is worked out here.
 */
export const ON_BALL = `${BALL_UNIFORMS}
struct Spot {
  highp vec4 at; // the clip position
  highp float scale; // world pixels that a pixel of the canvas covers, as in Place
  highp float steep; // the sine of the angle at which it is looked at, 0 or less behind the horizon
  highp vec3 up; // as in Place
};

Spot onBall(highp vec2 world) {
  const highp float AROUND = ${(BELT.around * TILE).toFixed(1)};
  highp vec2 way = world - vec2(middleTile * ${TILE}) - middleRest;
  way.x -= AROUND * round(way.x / AROUND);
  // Half of the angle to the east, and of the way to the north.
  highp vec2 u = vec2(way.x, -way.y) * 0.5 / RADIUS;
  highp vec2 u2 = u * u;
  highp float s = u.x * (1.0 - u2.x / 6.0 * (1.0 - u2.x / 20.0 * (1.0 - u2.x / 42.0 * (1.0 - u2.x / 72.0))));
  highp float sh = u.y * (1.0 + u2.y / 6.0 * (1.0 + u2.y / 20.0 * (1.0 + u2.y / 42.0 * (1.0 + u2.y / 72.0))));
  highp float cosh1 = 2.0 * sh * sh; // the hyperbolic cosine of the whole way, less 1
  highp float t = 2.0 * sh * sqrt(1.0 + sh * sh) / (1.0 + cosh1);
  highp float share = 1.0 + row.x * t;
  highp float ring = row.y / ((1.0 + cosh1) * share);
  // From what the camera looks at: along the axis, and in front of it.
  highp float along = t * row.y * row.y / share;
  highp float front = -row.y * (cosh1 / (1.0 + cosh1) + row.x * t) / share - ring * 2.0 * s * s;
  highp float north = along * row.y - front * row.x;
  highp float outward = along * row.x + front * row.y;
  highp vec3 from = vec3(
    ring * 2.0 * s * sqrt(max(1.0 - s * s, 0.0)),
    north * tilt.y + outward * tilt.x,
    outward * tilt.y - north * tilt.x
  );
  highp float far = altitude - from.z;
  Spot spot;
  spot.at = vec4(from.xy / lens, 0.0, far);
  spot.up = from + vec3(0.0, tilt);
  spot.steep = (from.y * tilt.x + from.z * (tilt.y + altitude) + altitude * tilt.y) / length(vec3(from.xy, far));
  spot.scale = far * lens.y * 2.0 / viewPixels.y * RADIUS / ring / sqrt(max(spot.steep, 0.05));
  return spot;
}

// The clip position of a point so many world pixels above that place.
highp vec4 raised(Spot spot, highp float lift) {
  highp float rise = lift / RADIUS;
  return vec4(spot.at.xy + spot.up.xy * rise / lens, 0.0, spot.at.w - spot.up.z * rise);
}
`;

/**
 * GLSL: `Place underScreen(vec2 pixel)`, the same for a ball. Numbers in a shader are too coarse to
 * count from the middle of the ball or from the first column: the ground would tremble when seen from
 * close by. So everything is counted from what the camera looks at.
 */
export const UNDER_SCREEN_ON_BALL = `${BALL_UNIFORMS}
struct Place {
  // The square of the sine of the angle at which the line of sight meets the ground. Below 0, it passes
  // the ball at a distance of sqrt(1 - steep) from its middle.
  highp float steep;
  // Which way is up there: to the right on the screen, to its top, and towards the viewer.
  highp vec3 up;
  // The same in the east, along the axis to the north pole, and in front of the axis.
  highp vec3 onGlobe;
  // World pixels from the corner of middleTile.
  highp vec2 world;
  // How many of them a pixel of the canvas covers, in the mean of both directions.
  highp float scale;
};

Place underScreen(highp vec2 pixel) {
  highp vec2 to = (pixel / viewPixels * 2.0 - 1.0) * lens;
  highp float to2 = dot(to, to);
  // The line of sight reaches the depth of the middle at a point beside it. From there, "beyond" is what
  // is left to the ground: the smaller root of a * beyond^2 + 2 * b * beyond + c = 0. Written in this
  // way, no two large numbers are subtracted.
  highp float a = 1.0 + to2;
  highp float b = to.y * tilt.x - tilt.y + altitude * to2;
  highp float c = 2.0 * altitude * to.y * tilt.x + altitude * altitude * to2;
  highp float d = b * b - a * c;
  Place place;
  place.steep = d / a;
  if (d <= 0.0) {
    // Where the line comes nearest to the ball.
    highp float nearest = (altitude + tilt.y - to.y * tilt.x) / a;
    place.up = normalize(vec3(to * nearest, tilt.y + altitude - nearest) + vec3(0.0, tilt.x, 0.0));
    return place;
  }
  highp float beyond = c / (sqrt(d) - b);
  highp float far = altitude + beyond;
  highp vec2 side = far * to;
  highp float north = side.y * tilt.y + beyond * tilt.x;
  highp float outward = side.y * tilt.x - beyond * tilt.y;
  highp float along = north * row.y + outward * row.x;
  place.up = vec3(side.x, tilt.x + side.y, tilt.y - beyond);
  place.onGlobe = vec3(side.x, row.x + along, row.y + outward * row.y - north * row.x);
  highp float q = along / (row.y * row.y - row.x * along);
  place.world = middleRest + RADIUS * vec2(
    atan(place.onGlobe.x, place.onGlobe.z),
    -0.5 * log((1.0 + q) / (1.0 - q))
  );
  highp float ring = max(length(place.onGlobe.xz), 0.001);
  place.scale = far * lens.y * 2.0 / viewPixels.y * RADIUS / ring / sqrt(max(sqrt(place.steep), 0.05));
  return place;
}
`;

/**
 * GLSL: where a point lies on the screen that may have left the ball, counted from the middle of the
 * ball as in `Direction`. Only for a ball seen from afar, as such numbers are too coarse close by.
 */
export const IN_SPACE = `${BALL_UNIFORMS}
highp vec4 inSpace(highp vec3 at) {
  return vec4((at.xy - vec2(0.0, tilt.x)) / lens, 0.0, altitude + tilt.y - at.z);
}
// The sine of the angle at which a face there is looked at, 0 or less from behind.
highp float sineInSpace(highp vec3 at, highp vec3 up) {
  return dot(up, normalize(vec3(0.0, tilt.x, tilt.y + altitude) - at));
}
`;

/** Gives the program in use what `ON_SCREEN` and `UNDER_SCREEN`, or those for a ball, need. */
export function setProjection(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  p: Projection,
): void {
  const at = (name: string) => gl.getUniformLocation(program, name);
  const pixels = canvasSize(p);
  gl.uniform2f(at('viewPixels'), pixels.width, pixels.height);
  if (p.kind === 'flat') {
    gl.uniform3f(at('view'), p.left, p.top, p.zoom);
    gl.uniform2f(at('viewSize'), p.width, p.height);
    return;
  }
  const { sinTilt, cosTilt, sinRow, cosRow } = anglesOf(p);
  const [column, line] = [Math.floor(p.x / TILE), Math.floor(p.y / TILE)];
  gl.uniform2f(at('lens'), (HALF * p.width) / p.height, HALF);
  gl.uniform1f(at('altitude'), p.altitude);
  gl.uniform2f(at('tilt'), sinTilt, cosTilt);
  gl.uniform2f(at('row'), sinRow, cosRow);
  gl.uniform2i(at('middleTile'), column, line);
  gl.uniform2f(at('middleRest'), p.x - column * TILE, p.y - line * TILE);
}
