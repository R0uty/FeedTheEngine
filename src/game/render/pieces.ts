// Into which pieces a ball breaks, and where each of them goes. Knows nothing of WebGL. All of it is
// counted from the middle of the ball, whose radius is 1, along three axes: to the east and to the north
// of the place where the cracks begin, and up from there.

export type Vector = readonly [number, number, number];
/** Three columns, as WebGL takes them. */
export type Turn = readonly [...Vector, ...Vector, ...Vector];

/**
 * The numbers of one corner of a piece: which way it lies from the middle of the ball; which way its
 * face looks; how much it gives way when a crack opens; when the cracks reach it; how far the border of
 * the piece is, or -1 where it is broken rock; how deep it lies.
 */
export const PIECE_PARTS = [3, 3, 1, 1, 1, 1] as const;
export const PIECE_STRIDE = 10;

export interface Piece {
  readonly middle: Vector;
  /** The angle between it and the place where the cracks begin. */
  readonly angle: number;
  /** In the mean, from its middle to its border. */
  readonly radius: number;
  /** Its corners in the list of all triangles: first those of the broken rock, then of the ground. */
  readonly first: number;
  readonly rock: number;
  readonly ground: number;
  /** Numbers from 0 to 1 that make it differ from the others. */
  readonly rolls: readonly [number, number, number, number];
}

export interface Pieces {
  readonly corners: Float32Array<ArrayBuffer>;
  readonly triangles: Uint32Array<ArrayBuffer>;
  readonly pieces: readonly Piece[];
}

const COUNT = 120;
/** More than 1 makes the pieces smaller where the cracks begin. */
const CROWDED = 1.55;
/** The borders are lines of about this length, and so far off a straight one, as a share of their length. */
const STEP = 0.045;
const JAGGED = 0.3;
/** Rings of corners from the middle of a piece to its border. */
const RINGS = [0.4, 0.7, 0.88, 1] as const;
/**
 * The lower side is narrower than the ground, its middle lies deeper, and it has one corner for so many
 * of the border, so that broken rock has large, flat faces.
 */
const LOWER = { width: 0.72, depth: 1.9, corners: 4 };
/** How deep the broken rock reaches at the border of a piece. */
export const THICKNESS = 0.085;
/** The most that a border gives way. No piece loses more than half of its radius. */
export const WIDEST = 0.034;

export const add = (a: Vector, b: Vector, share = 1): Vector => [
  a[0] + b[0] * share,
  a[1] + b[1] * share,
  a[2] + b[2] * share,
];
export const times = (a: Vector, factor: number): Vector => [
  a[0] * factor,
  a[1] * factor,
  a[2] * factor,
];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vector): Vector => times(a, 1 / Math.hypot(...a));
const angleBetween = (a: Vector, b: Vector) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

/** The same numbers from 0 to 1 for the same seed. */
function dice(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), 1 | state);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Clouds from 0 to 1 whose size is about 1. */
export function cloudAt([x, y, z]: Vector): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [smooth(x - i), smooth(y - j), smooth(z - k)];
  let sum = 0;
  for (let corner = 0; corner < 8; corner++) {
    const [a, b, c] = [corner & 1, (corner >> 1) & 1, corner >> 2];
    const seed =
      Math.imul(i + a, 73856093) ^ Math.imul(j + b, 19349663) ^ Math.imul(k + c, 83492791);
    sum += dice(seed)() * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  }
  return sum;
}

/** Everything nearer to one of these than to any other is a piece. */
function sitesOf(roll: () => number): Vector[] {
  return Array.from({ length: COUNT }, (_, i) => {
    const share = ((i + 0.2 + 0.6 * roll()) / COUNT) ** CROWDED;
    const up = 1 - 2 * share;
    const around = i * Math.PI * (3 - Math.sqrt(5)) + (roll() - 0.5) * 0.9;
    const ring = Math.sqrt(1 - up * up);
    return [ring * Math.cos(around), ring * Math.sin(around), up];
  });
}

/** The neighbours of a site, counterclockwise as seen from outside. */
function neighboursOf(site: Vector, sites: readonly Vector[]): number[] {
  // The piece is cut out of a plane that touches the ball at the site. Each corner knows its place there
  // and which neighbour lies beyond the line to the next corner.
  const east = unit(cross(Math.abs(site[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], site));
  const north = cross(site, east);
  let corners = (
    [
      [-9, -9],
      [9, -9],
      [9, 9],
      [-9, 9],
    ] as const
  ).map(([x, y]) => ({ at: add(add(site, east, x), north, y), beyond: -1 }));
  sites.forEach((other, number) => {
    if (other === site) return;
    const nearer = add(site, other, -1);
    corners = corners.flatMap((corner, i) => {
      const next = corners[(i + 1) % corners.length] ?? corner;
      const [here, there] = [dot(corner.at, nearer), dot(next.at, nearer)];
      const between = () =>
        add(times(corner.at, there / (there - here)), next.at, -here / (there - here));
      if (here >= 0) return there >= 0 ? [corner] : [corner, { at: between(), beyond: number }];
      return there >= 0 ? [{ at: between(), beyond: corner.beyond }] : [];
    });
  });
  return corners.map(({ beyond }) => beyond);
}

/** Cuts the ball. The same seed makes the same pieces. */
export function makePieces(seed: number): Pieces {
  const roll = dice(seed);
  const sites = sitesOf(roll);
  const siteAt = (number: number): Vector => sites[number] ?? [0, 0, 1];
  /** Where three pieces meet. Reckoned in the same order for all three, so that no gap opens. */
  const cornerOf = (...numbers: [number, number, number]) => {
    const names = numbers.sort((a, b) => a - b);
    const [a, b, c] = names.map(siteAt) as [Vector, Vector, Vector];
    const at = unit(cross(add(b, a, -1), add(c, a, -1)));
    return { name: names.join(), at: dot(at, a) < 0 ? times(at, -1) : at };
  };
  type Corner = ReturnType<typeof cornerOf>;
  const lines = new Map<string, readonly Vector[]>();
  /** From one corner to another, without the last point. Both pieces beside it get the same points. */
  const lineBetween = (from: Corner, to: Corner): readonly Vector[] => {
    const isTurned = from.name > to.name;
    const [first, last] = isTurned ? [to, from] : [from, to];
    const name = `${first.name} ${last.name}`;
    let line = lines.get(name);
    if (!line) lines.set(name, (line = [...jagged(first.at, last.at, roll), last.at]));
    return isTurned ? line.slice(1).reverse() : line.slice(0, -1);
  };

  // Uneven, but the same on both sides of a crack.
  const elsewhere = roll() * 100;
  const uneven = (at: Vector, scale: number) => 2 * cloudAt(add([elsewhere, 0, 0], at, scale)) - 1;
  const middleOfAll: Vector = [0, 0, 1];
  const corners: number[] = [];
  const triangles: number[] = [];
  const pieces = sites.map((site, number): Piece => {
    const around = neighboursOf(site, sites);
    const meeting = around.map((next, i) => cornerOf(number, around.at(i - 1) ?? next, next));
    const rim = meeting.flatMap((from, i) =>
      lineBetween(from, meeting[(i + 1) % meeting.length] ?? from),
    );
    const middle = unit(rim.reduce((sum, at) => add(sum, at), [0, 0, 0] as Vector));
    const radii = rim.map((at) => angleBetween(middle, at));
    const border = rim.map((at, i) => {
      const wide = 1 + 0.75 * uneven(at, 9);
      return {
        at,
        radius: radii[i] ?? 0,
        gives: Math.min(wide, ((radii[i] ?? 0) * 0.5) / WIDEST),
        delay: angleBetween(middleOfAll, at) * (1 + 0.4 * uneven(at, 4.5)),
      };
    });
    type OfBorder = (typeof border)[number];
    const put = (
      at: Vector,
      normal: Vector,
      of: OfBorder,
      share: number,
      edge: number,
      depth: number,
    ) => corners.push(...at, ...normal, of.gives * share, of.delay, edge, depth) / PIECE_STRIDE - 1;
    const towards = (at: Vector, share: number) => unit(add(times(middle, 1 - share), at, share));
    const first = triangles.length;

    // The broken rock. Its faces are flat, so none of them share a corner.
    type Place = readonly [at: Vector, of: OfBorder, share: number, depth: number];
    const placeOf = ([at, , , depth]: Place) => times(at, 1 - THICKNESS * depth);
    const normalOf = (...places: [Place, Place, Place]) => {
      const [a, b, c] = [placeOf(places[0]), placeOf(places[1]), placeOf(places[2])];
      return unit(cross(add(b, a, -1), add(c, a, -1)));
    };
    const face = (normal: Vector, ...places: [Place, Place, Place]) => {
      for (const [at, of, share, depth] of places)
        triangles.push(put(at, normal, of, share, -1, depth));
    };
    const upper = border.map((of): Place => [of.at, of, 1, 0]);
    const starts = border.flatMap((_, i) => (i % LOWER.corners === 0 ? [i] : []));
    const lower = starts.map((i): Place => {
      const of = border[i] as OfBorder;
      const inwards = LOWER.width + 0.2 * (roll() - 0.5);
      return [towards(of.at, inwards), of, 1, 0.8 + 0.6 * roll()];
    });
    const deepest: Place = [middle, border[0] as OfBorder, 0, LOWER.depth];
    lower.forEach((here, side) => {
      const next = lower[(side + 1) % lower.length] as Place;
      const [from, to] = [starts[side] ?? 0, starts[side + 1] ?? border.length];
      const [begin, end] = [upper[from] as Place, upper[to % upper.length] as Place];
      const outwards = normalOf(begin, here, next);
      for (let i = from; i < to; i++)
        face(outwards, upper[i] as Place, here, upper[(i + 1) % upper.length] as Place);
      face(outwards, end, here, next);
      face(normalOf(deepest, next, here), deepest, next, here);
    });
    const rock = triangles.length - first;

    // The ground.
    const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length;
    const centre = put(middle, middle, border[0] as OfBorder, 0, Math.min(...radii), 0);
    const start = corners.length / PIECE_STRIDE;
    for (const of of border)
      for (const share of RINGS) {
        const at = share === 1 ? of.at : towards(of.at, share);
        const edge = share === 1 ? 0 : Math.acos(Math.max(...rim.map((other) => dot(at, other))));
        put(at, at, of, share, edge, 0);
      }
    border.forEach((_, i) => {
      const nameOf = (column: number, ring: number) =>
        start + (column % border.length) * RINGS.length + ring;
      triangles.push(centre, nameOf(i, 0), nameOf(i + 1, 0));
      for (let ring = 1; ring < RINGS.length; ring++) {
        const [a, b] = [nameOf(i, ring - 1), nameOf(i, ring)];
        const [c, d] = [nameOf(i + 1, ring - 1), nameOf(i + 1, ring)];
        triangles.push(a, b, d, a, d, c);
      }
    });
    return {
      middle,
      angle: angleBetween(middleOfAll, middle),
      radius: mean,
      first,
      rock,
      ground: triangles.length - first - rock,
      rolls: [roll(), roll(), roll(), roll()],
    };
  });
  return { corners: new Float32Array(corners), triangles: new Uint32Array(triangles), pieces };
}

/** From one point to another along the ball, without the last one. */
function jagged(from: Vector, to: Vector, roll: () => number): Vector[] {
  const way = add(to, from, -1);
  const length = Math.hypot(...way);
  if (length < STEP) return [from];
  const aside = cross(unit(add(from, to)), way);
  const middle = unit(add(add(from, to), aside, 2 * (roll() - 0.5) * JAGGED));
  return [...jagged(from, middle, roll), ...jagged(middle, to, roll)];
}

/** Each from 0 to 1. */
export interface Breaking {
  /** How far the cracks have opened, while the ball still holds together. */
  readonly opening: number;
  /** After that, how far it has fallen apart. */
  readonly falling: number;
}

/** The cracks have gone all the way round before `opening` is 1. */
export const FRONT = 4.6;
/** How far behind the first glow a crack is open. */
export const FOLLOWS = 0.7;

const share = (value: number, from: number, to: number) =>
  Math.min(Math.max((value - from) / (to - from), 0), 1);
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Where a piece has gone: a point `p` of the whole ball now lies at `turn * p + move`. */
export function moved(
  { middle, angle, radius, rolls }: Piece,
  { opening, falling }: Breaking,
): { turn: Turn; move: Vector } {
  const near = 1 - angle / Math.PI;
  // Pressed up first, most of all where the cracks began.
  const pressed = smooth(share(opening * FRONT - angle, 0, FOLLOWS)) * opening ** 2;
  const lift = pressed * (0.015 + 0.07 * near ** 4);
  // Then thrown out: there first, and faster. Small pieces fly further.
  const late = 0.4 * (1 - near);
  const gone = 1 - (1 - share(falling, late, 1)) ** 2;
  const speed = 0.35 + 0.8 * near ** 3 + 0.3 * rolls[0] + 0.05 / (radius + 0.05);
  const aside: Vector = [middle[0], middle[1], 0];
  const way = add(times(middle, lift + gone * speed), aside, gone * speed * 0.35 * near);
  // It tips over away from the first crack, and then tumbles.
  const tipped = turnAround(unit([-middle[1] + 1e-6, middle[0], 0]), pressed * 0.1 * near ** 3);
  const axis = unit([rolls[1] - 0.5, rolls[2] - 0.5, (rolls[3] - 0.5) * 0.4 + 0.01]);
  const tumbled = turnAround(axis, gone * (0.5 + 1.1 * rolls[0] + 0.06 / (radius + 0.04)));
  const turn = after(tumbled, tipped);
  // It turns around its own middle.
  const heart = times(middle, 1 - THICKNESS / 2);
  return { turn, move: add(add(heart, way), turned(turn, heart), -1) };
}

/** Counterclockwise, as seen from where the axis points. */
function turnAround([x, y, z]: Vector, angle: number): Turn {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const rest = 1 - c;
  return [
    ...[c + x * x * rest, y * x * rest + z * s, z * x * rest - y * s],
    ...[x * y * rest - z * s, c + y * y * rest, z * y * rest + x * s],
    ...[x * z * rest + y * s, y * z * rest - x * s, c + z * z * rest],
  ] as unknown as Turn;
}

export function turned(turn: Turn, at: Vector): Vector {
  const row = (i: 0 | 1 | 2) =>
    (turn[i] ?? 0) * at[0] + (turn[i + 3] ?? 0) * at[1] + (turn[i + 6] ?? 0) * at[2];
  return [row(0), row(1), row(2)];
}

/** First `inner`, then `outer`. */
export function after(outer: Turn, inner: Turn): Turn {
  const column = (i: 0 | 3 | 6) =>
    turned(outer, [inner[i] ?? 0, inner[i + 1] ?? 0, inner[i + 2] ?? 0]);
  return [...column(0), ...column(3), ...column(6)];
}
