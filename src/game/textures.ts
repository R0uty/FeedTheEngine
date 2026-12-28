import type Phaser from 'phaser';
import { BUILDINGS } from '../data/buildings';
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
    ctx.fillStyle = COLORS.furnace;
    for (let i = 0; i < 12; i++) {
      ctx.save();
      ctx.translate(middle, middle);
      ctx.rotate((i * Math.PI) / 6);
      ctx.fillRect(118, -5, 20, 10);
      ctx.restore();
    }
  },
};

const ITEM_SIZE = 22;
const ORE_COLORS: Record<Exclude<ItemId, 'iron_plate'>, string> = {
  iron_ore: '#8c8f98',
  copper_ore: COLORS.copper,
  coal: '#050506',
  stone: '#a39a88',
};

/** Ore is a rough lump, a plate a flat bar. */
function drawItem(ctx: CanvasRenderingContext2D, item: ItemId): void {
  ctx.strokeStyle = COLORS.iron;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (item === 'iron_plate') {
    ctx.fillStyle = COLORS.bone;
    ctx.rect(2, 6, 18, 10);
  } else {
    ctx.fillStyle = ORE_COLORS[item];
    for (const [x, y] of [
      [4, 8],
      [11, 2],
      [19, 7],
      [18, 16],
      [9, 20],
      [3, 15],
    ] as const)
      ctx.lineTo(x, y);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
}

function machineBody(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = COLORS.bronze;
  ctx.fillRect(4, 4, T * 2 - 8, T * 2 - 8);
  ctx.strokeStyle = COLORS.iron;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, T * 2 - 12, T * 2 - 12);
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
  for (const type of BUILDING_TYPES) {
    const pixels = BUILDINGS[type].size * T;
    canvas(buildingTexture(type), pixels, pixels, BUILDING_BODIES[type]);
    canvas(portsTexture(type), pixels, pixels, (ctx) => drawPorts(ctx, type));
    const active = ACTIVE_OVERLAYS[type];
    if (active) canvas(activeTexture(type), pixels, pixels, active);
  }
}
