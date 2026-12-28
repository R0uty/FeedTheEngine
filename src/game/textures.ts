import type Phaser from 'phaser';
import { BUILDINGS } from '../data/buildings';
import { ENGINE_STAGES } from '../data/engine';
import { DEPOSIT_RESOURCES, type DepositResource } from '../data/resources';
import { BUILDING_TYPES, type BuildingType } from '../shared/building';
import { TILE_SIZE } from '../shared/grid';
import { ITEM_IDS, type ItemId } from '../shared/items';
import type { WorldMap } from '../world/generateWorld';
import { hash } from '../world/noise';

// Placeholder art until Milestone 5: flat shapes in the palette of docs/ART_DIRECTION.md.

export const COLORS = {
  iron: '#121214',
  charcoal: '#1d1c1e',
  bronze: '#7a5a36',
  copper: '#4f7d6d',
  furnace: '#e0782a',
  bone: '#e4dccb',
} as const;

const T = TILE_SIZE;
export const TERRAIN_TEXTURE = 'terrain';
export const buildingTexture = (type: BuildingType) => `building-${type}`;
/** Drawn over a building while it works. */
export const activeTexture = (type: BuildingType) => `active-${type}`;
export const itemTexture = (item: ItemId) => `item-${item}`;
export const portsTexture = (type: BuildingType) => `ports-${type}`;

type Draw = (ctx: CanvasRenderingContext2D) => void;

function speckle(ctx: CanvasRenderingContext2D, seed: number, color: string, count: number): void {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const size = 2 + (hash(seed, i, 2) % 4);
    ctx.fillRect(hash(seed, i, 0) % (T - size), hash(seed, i, 1) % (T - size), size, size);
  }
}

const ground =
  (base: string, detail: string, seed: number): Draw =>
  (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, T, T);
    speckle(ctx, seed, detail, 14);
  };

/** Each deposit has its own shape as well as its own colour. */
const DEPOSIT_MARKS: Record<DepositResource, Draw> = {
  iron_ore: (ctx) => {
    ctx.fillStyle = '#8c8f98';
    for (const [x, y] of [
      [8, 10],
      [36, 6],
      [20, 34],
      [44, 42],
    ] as const)
      ctx.fillRect(x, y, 13, 13);
  },
  copper_ore: (ctx) => {
    ctx.fillStyle = COLORS.copper;
    for (const [x, y] of [
      [16, 16],
      [46, 14],
      [30, 38],
      [52, 50],
      [12, 52],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, 7);
      ctx.fill();
    }
  },
  coal: (ctx) => {
    ctx.fillStyle = '#050506';
    for (const [x, y] of [
      [16, 18],
      [46, 20],
      [30, 46],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x, y - 12);
      ctx.lineTo(x + 13, y);
      ctx.lineTo(x, y + 12);
      ctx.lineTo(x - 13, y);
      ctx.fill();
    }
  },
  stone: (ctx) => {
    ctx.fillStyle = '#a39a88';
    for (const [x, y] of [
      [6, 14],
      [34, 24],
      [10, 44],
      [40, 52],
    ] as const)
      ctx.fillRect(x, y, 20, 6);
  },
};

const ASH_VARIANTS = 3;
const ROCK_VARIANTS = 2;
const LAVA_INDEX = ASH_VARIANTS + ROCK_VARIANTS;

const TERRAIN_TILES: Draw[] = [
  ground('#2b292b', '#343134', 1),
  ground('#2b292b', '#343134', 2),
  ground('#2b292b', '#343134', 3),
  ground('#3a3638', '#282527', 4),
  ground('#3a3638', '#282527', 5),
  ground('#b2541c', COLORS.furnace, 6),
  ...DEPOSIT_RESOURCES.map((resource): Draw => (ctx) => {
    ground('#2b292b', '#343134', 1)(ctx);
    DEPOSIT_MARKS[resource](ctx);
  }),
];

/** Which terrain tile to draw at each position, as rows. */
export function terrainTileRows(world: WorldMap): number[][] {
  return Array.from({ length: world.size }, (_, y) =>
    Array.from({ length: world.size }, (_, x) => {
      const deposit = world.depositAt(x, y);
      if (deposit) return LAVA_INDEX + 1 + DEPOSIT_RESOURCES.indexOf(deposit);
      switch (world.terrainAt(x, y)) {
        case 'lava':
          return LAVA_INDEX;
        case 'rock':
          return ASH_VARIANTS + (hash(1, x, y) % ROCK_VARIANTS);
        default:
          return hash(1, x, y) % ASH_VARIANTS;
      }
    }),
  );
}

const BUILDING_BODIES: Record<BuildingType, Draw> = {
  conveyor: (ctx) => {
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(0, 4, T, T - 8);
    ctx.fillStyle = COLORS.bronze;
    ctx.fillRect(0, 4, T, 4);
    ctx.fillRect(0, T - 8, T, 4);
    // Darker than any item, so that what the conveyor carries stands out.
    ctx.strokeStyle = '#57452f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(24, 20);
    ctx.lineTo(38, 32);
    ctx.lineTo(24, 44);
    ctx.stroke();
  },
  extractor: (ctx) => {
    machineBody(ctx);
    ctx.fillStyle = COLORS.iron;
    ctx.beginPath();
    ctx.moveTo(T, T * 1.6);
    ctx.lineTo(T * 0.55, T * 0.55);
    ctx.lineTo(T * 1.45, T * 0.55);
    ctx.fill();
    ctx.fillStyle = COLORS.bone;
    ctx.fillRect(T * 0.5, T * 0.45, T, 6);
  },
  furnace: (ctx) => {
    machineBody(ctx);
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(T * 1.3, 10, 24, 30);
    ctx.beginPath();
    ctx.arc(T, T * 1.3, T * 0.45, Math.PI, 0);
    ctx.fill();
  },
  splitter: (ctx) => {
    ctx.fillStyle = COLORS.bronze;
    ctx.fillRect(2, 2, T - 4, T - 4);
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(8, 8, T - 16, T - 16);
    // One way in, three ways out.
    ctx.fillStyle = COLORS.bone;
    triangle(ctx, [44, 22, 56, 32, 44, 42]);
    triangle(ctx, [22, 20, 32, 8, 42, 20]);
    triangle(ctx, [22, 44, 32, 56, 42, 44]);
    ctx.fillRect(8, 29, 36, 6);
    ctx.fillRect(29, 18, 6, 28);
  },
  junction: (ctx) => {
    ctx.fillStyle = COLORS.bronze;
    ctx.fillRect(2, 2, T - 4, T - 4);
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(2, 18, T - 4, 28);
    ctx.fillRect(18, 2, 28, T - 4);
    // The way across runs over the other.
    ctx.fillStyle = COLORS.bronze;
    ctx.fillRect(14, 16, 36, 4);
    ctx.fillRect(14, 44, 36, 4);
  },
  storage: (ctx) => {
    machineBody(ctx);
    ctx.strokeStyle = COLORS.iron;
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, T * 2 - 48, T * 2 - 48);
    ctx.beginPath();
    ctx.moveTo(24, 24);
    ctx.lineTo(T * 2 - 24, T * 2 - 24);
    ctx.moveTo(T * 2 - 24, 24);
    ctx.lineTo(24, T * 2 - 24);
    ctx.stroke();
  },
  assembler: (ctx) => {
    machineBody(ctx, 3);
    ctx.fillStyle = COLORS.iron;
    wheel(ctx, T * 1.25, T * 1.3, 38);
    wheel(ctx, T * 1.95, T * 1.85, 24);
    ctx.fillStyle = COLORS.bronze;
    disc(ctx, T * 1.25, T * 1.3, 10);
  },
  arc_furnace: (ctx) => {
    machineBody(ctx, 3);
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(T * 0.6, T * 1.5, T * 1.8, T * 0.9);
    // Three electrodes.
    for (const x of [0.85, 1.4, 1.95]) ctx.fillRect(T * x, T * 0.5, T * 0.2, T * 0.85);
  },
  generator: (ctx) => {
    machineBody(ctx);
    ctx.fillStyle = COLORS.iron;
    disc(ctx, T, T, 42);
    ctx.fillStyle = COLORS.bronze;
    disc(ctx, T, T, 32);
    ctx.fillStyle = COLORS.iron;
    triangle(ctx, [70, 34, 46, 70, 62, 70, 56, 96, 84, 58, 66, 58]);
  },
  power_pole: (ctx) => {
    ctx.fillStyle = COLORS.iron;
    disc(ctx, T / 2, T / 2, 20);
    ctx.fillStyle = COLORS.bronze;
    ctx.fillRect(10, 27, 44, 10);
    ctx.fillRect(27, 10, 10, 44);
    ctx.fillStyle = COLORS.bone;
    disc(ctx, T / 2, T / 2, 6);
  },
  core: (ctx) => {
    machineBody(ctx, 4);
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(28, 28, T * 4 - 56, T * 4 - 56);
    ctx.fillStyle = COLORS.bronze;
    ctx.save();
    ctx.translate(T * 2, T * 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-58, -58, 116, 116);
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(-44, -44, 88, 88);
    ctx.fillStyle = COLORS.bone;
    ctx.fillRect(-12, -12, 24, 24);
    ctx.restore();
  },
  engine: (ctx) => {
    const side = T * 8;
    ctx.fillStyle = COLORS.iron;
    ctx.fillRect(0, 0, side, side);
    ctx.strokeStyle = COLORS.bronze;
    ctx.lineWidth = 10;
    ctx.strokeRect(9, 9, side - 18, side - 18);
    // Buttresses along every side.
    ctx.fillStyle = '#2f2a26';
    for (let i = 0; i < 8; i++) {
      const at = i * T + 20;
      ctx.fillRect(at, 14, 24, 60);
      ctx.fillRect(at, side - 74, 24, 60);
      ctx.fillRect(14, at, 60, 24);
      ctx.fillRect(side - 74, at, 60, 24);
    }
    ctx.lineWidth = 14;
    for (const radius of [150, 105]) {
      ctx.beginPath();
      ctx.arc(side / 2, side / 2, radius, 0, 7);
      ctx.stroke();
    }
    ctx.fillStyle = '#050506';
    ctx.beginPath();
    ctx.arc(side / 2, side / 2, 96, 0, 7);
    ctx.fill();
  },
};

const ACTIVE_OVERLAYS: Partial<Record<BuildingType, Draw>> = {
  extractor: (ctx) => {
    ctx.fillStyle = COLORS.bone;
    ctx.fillRect(T * 0.62, T * 0.68, T * 0.76, 5);
    ctx.fillRect(T * 0.72, T * 0.9, T * 0.56, 5);
    ctx.fillRect(T * 0.82, T * 1.12, T * 0.36, 5);
  },
  furnace: (ctx) => {
    ctx.fillStyle = COLORS.furnace;
    ctx.beginPath();
    ctx.arc(T, T * 1.3, T * 0.38, Math.PI, 0);
    ctx.fill();
  },
  assembler: (ctx) => {
    ctx.fillStyle = COLORS.bone;
    wheel(ctx, T * 1.25, T * 1.3, 20);
    disc(ctx, T * 1.95, T * 1.85, 10);
  },
  arc_furnace: (ctx) => {
    ctx.fillStyle = COLORS.furnace;
    ctx.fillRect(T * 0.7, T * 1.75, T * 1.6, T * 0.55);
    ctx.fillStyle = COLORS.bone;
    for (const x of [0.92, 1.47, 2.02]) ctx.fillRect(T * x, T * 1.35, 4, T * 0.4);
  },
  generator: (ctx) => {
    ctx.fillStyle = COLORS.furnace;
    triangle(ctx, [70, 34, 46, 70, 62, 70, 56, 96, 84, 58, 66, 58]);
  },
  engine: (ctx) => {
    const middle = T * 4;
    const glow = ctx.createRadialGradient(middle, middle, 10, middle, middle, 96);
    glow.addColorStop(0, '#ffd9a0');
    glow.addColorStop(0.5, COLORS.furnace);
    glow.addColorStop(1, '#5a2408');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(middle, middle, 96, 0, 7);
    ctx.fill();
  },
};

const MARKS_PER_STAGE = 3;
export const marksTexture = (stage: number) => `engine-marks-${stage}`;

/** The lights around the Engine: more of them with every completed stage. */
function drawMarks(ctx: CanvasRenderingContext2D, stage: number): void {
  const all = ENGINE_STAGES.length * MARKS_PER_STAGE;
  ctx.fillStyle = COLORS.furnace;
  for (let i = 0; i < stage * MARKS_PER_STAGE; i++) {
    ctx.save();
    ctx.translate(T * 4, T * 4);
    ctx.rotate((i * 2 * Math.PI) / all - Math.PI / 2);
    ctx.fillRect(118, -6, 22, 12);
    ctx.restore();
  }
}

const ITEM_SIZE = 22;
type Lump = DepositResource;
const ORE_COLORS: Record<Lump, string> = {
  iron_ore: '#8c8f98',
  copper_ore: COLORS.copper,
  coal: '#050506',
  stone: '#a39a88',
};

const LUMP = [4, 8, 11, 2, 19, 7, 18, 16, 9, 20, 3, 15];

/** Every kind has its own shape: lumps from the ground, bars, a wheel, a relay and a beam. */
const ITEM_SHAPES: Record<Exclude<ItemId, Lump>, Draw> = {
  iron_plate: (ctx) => {
    ctx.fillStyle = COLORS.bone;
    ctx.fillRect(2, 6, 18, 10);
  },
  copper_plate: (ctx) => {
    ctx.fillStyle = COLORS.copper;
    ctx.fillRect(2, 6, 18, 10);
    ctx.fillStyle = COLORS.bone;
    ctx.fillRect(2, 10, 18, 2);
  },
  cog: (ctx) => {
    ctx.fillStyle = '#b08a55';
    wheel(ctx, 11, 11, 7);
    ctx.fillStyle = COLORS.iron;
    disc(ctx, 11, 11, 3);
  },
  relay: (ctx) => {
    ctx.fillStyle = COLORS.copper;
    ctx.fillRect(4, 3, 14, 10);
    ctx.fillStyle = COLORS.bone;
    for (const x of [5, 10, 15]) ctx.fillRect(x, 13, 2, 7);
  },
  steel: (ctx) => {
    ctx.fillStyle = '#aab4c0';
    ctx.fillRect(3, 3, 16, 4);
    ctx.fillRect(9, 7, 4, 8);
    ctx.fillRect(3, 15, 16, 4);
  },
};

const isLump = (item: ItemId): item is Lump =>
  (DEPOSIT_RESOURCES as readonly string[]).includes(item);

function drawItem(ctx: CanvasRenderingContext2D, item: ItemId): void {
  if (!isLump(item)) {
    ITEM_SHAPES[item](ctx);
    return;
  }
  ctx.fillStyle = ORE_COLORS[item];
  triangle(ctx, LUMP);
  ctx.closePath();
  // Coal is as dark as the conveyor and needs a rim.
  ctx.strokeStyle = item === 'coal' ? '#77716a' : COLORS.iron;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function machineBody(ctx: CanvasRenderingContext2D, size = 2): void {
  ctx.fillStyle = COLORS.bronze;
  ctx.fillRect(4, 4, T * size - 8, T * size - 8);
  ctx.strokeStyle = COLORS.iron;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, T * size - 12, T * size - 12);
}

function disc(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 7);
  ctx.fill();
}

/** A toothed wheel. */
function wheel(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  disc(ctx, x, y, radius);
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((i * Math.PI) / 4);
    ctx.fillRect(radius - 3, -radius / 6, radius * 0.35, radius / 3);
    ctx.restore();
  }
}

function triangle(ctx: CanvasRenderingContext2D, points: readonly number[]): void {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i] ?? 0, points[i + 1] ?? 0);
  ctx.fill();
}

/** Port arrows for rotation 0: into the west side, out of the east side. */
function drawPorts(ctx: CanvasRenderingContext2D, type: BuildingType): void {
  const { size, ports } = BUILDINGS[type];
  const arrow = (x: number, row: number, color: string) => {
    const y = row * T + T / 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x + 14, y);
    ctx.lineTo(x, y + 9);
    ctx.fill();
  };
  for (const row of ports.inputs) arrow(2, row, COLORS.copper);
  if (ports.output !== null) arrow(size * T - 16, ports.output, COLORS.bone);
}

export function createTextures(textures: Phaser.Textures.TextureManager): void {
  const canvas = (key: string, width: number, height: number, draw: Draw) => {
    const texture = textures.createCanvas(key, width, height);
    if (!texture) throw new Error(`Could not create texture ${key}`);
    draw(texture.getContext());
    texture.refresh();
  };

  canvas(TERRAIN_TEXTURE, T * TERRAIN_TILES.length, T, (ctx) => {
    TERRAIN_TILES.forEach((draw, i) => {
      ctx.save();
      ctx.translate(i * T, 0);
      draw(ctx);
      ctx.restore();
    });
  });
  for (const item of ITEM_IDS) {
    canvas(itemTexture(item), ITEM_SIZE, ITEM_SIZE, (ctx) => drawItem(ctx, item));
  }
  for (let stage = 0; stage <= ENGINE_STAGES.length; stage++) {
    canvas(marksTexture(stage), T * 8, T * 8, (ctx) => drawMarks(ctx, stage));
  }
  for (const type of BUILDING_TYPES) {
    const pixels = BUILDINGS[type].size * T;
    canvas(buildingTexture(type), pixels, pixels, BUILDING_BODIES[type]);
    canvas(portsTexture(type), pixels, pixels, (ctx) => drawPorts(ctx, type));
    const active = ACTIVE_OVERLAYS[type];
    if (active) canvas(activeTexture(type), pixels, pixels, active);
  }
}
