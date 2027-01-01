import type { BuildableType, Rotation } from '../src/shared/building';
import type { PlanetId } from '../src/shared/planet';
import type { TechnologyId } from '../src/shared/technology';

// A complete game on seed 1, from the starting stock to the end of the last stage, as the clicks and drags
// of a player. The unit test plays it without a browser, the browser test with the mouse.

type Point = readonly [x: number, y: number];

export type Action =
  /** `at` is the north-west tile. */
  | { do: 'place'; what: BuildableType; at: Point; rotation: Rotation }
  /** One drag for each pair of neighbouring points. */
  | { do: 'draw'; points: readonly Point[] }
  | { do: 'recipe'; at: Point; recipeId: string; name: string }
  /** Once the Labs have finished what was chosen before. */
  | { do: 'research'; technology: TechnologyId }
  /** The first landing, from the pad at `at`. The view follows the barge. */
  | { do: 'land'; at: Point }
  | { do: 'look'; planet: PlanetId }
  /** Loads the Gate at `gate` with so much cargo, overloads the Engine and waits for the end. */
  | { do: 'depart'; gate: Point; cargo: number };

export interface Chapter {
  name: string;
  /** The Engine stage to wait for before starting. */
  stage: number;
  /** A tile of an ore field that has to run low first: below a fifth, when the game says so. */
  low?: Point;
  actions: Action[];
}

const [EAST, SOUTH, WEST, NORTH] = [0, 1, 2, 3] as const;

const place = (what: BuildableType, x: number, y: number, rotation: Rotation = EAST): Action => ({
  do: 'place',
  what,
  at: [x, y],
  rotation,
});
const research = (technology: TechnologyId): Action => ({ do: 'research', technology });
const draw = (...points: Point[]): Action => ({ do: 'draw', points });

/** The points of a line into the dark after its first one. Every part uncovers the next. */
const far = ([x1, y1]: Point, [x2, y2]: Point): Point[] => {
  const parts = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 8);
  return Array.from({ length: parts }, (_, i) => [
    Math.round(x1 + ((x2 - x1) * (i + 1)) / parts),
    Math.round(y1 + ((y2 - y1) * (i + 1)) / parts),
  ]);
};

/** An extractor and the furnace it feeds. */
const pair = (extractor: Point, furnace: Point, rotation: Rotation, ...between: Point[]) => [
  place('extractor', ...extractor, rotation),
  place('furnace', ...furnace, rotation),
  draw(...between),
];

/** Two more in the west, beside the three of the chapter Steel. */
const MORE_ARC_FURNACES: Action[] = [
  ...[101, 97].flatMap((x) => [
    place('arc_furnace', x, 138, SOUTH),
    // Iron plates and coal, each on from where it ended.
    place('splitter', x + 6, 136, WEST),
    draw([x + 5, 136], [x + 2, 136], [x + 2, 137]),
    place('splitter', x + 4, 134, WEST),
    draw([x + 3, 134], [x, 134], [x, 137]),
    place('power_pole', x + 3, 142),
  ]),
  draw([98, 141], [105, 141]),
];

export const PLAYTHROUGH: Chapter[] = [
  {
    name: 'Iron for the Core and the Engine',
    stage: 0,
    actions: [
      ...pair([128, 109], [128, 113], SOUTH, [129, 111], [129, 112]),
      draw([129, 115], [122, 115]),
      place('conveyor', 122, 115, SOUTH),
      place('extractor', 110, 124, EAST),
      draw([112, 124], [119, 120]),
      ...pair([130, 109], [130, 113], SOUTH, [131, 111], [131, 112]),
      // Without splitters, the Engine needs a line of its own.
      draw([131, 115], [131, 117], [126, 117], [126, 123]),
      ...pair([132, 109], [132, 113], SOUTH, [133, 111], [133, 112]),
      draw([133, 115], [131, 115]),
      place('conveyor', 131, 115, SOUTH),
      place('extractor', 108, 122, EAST),
      draw([110, 122], [113, 124]),
    ],
  },
  {
    name: 'Copper',
    stage: 1,
    actions: [
      // From here on, one line serves the Core and the Engine.
      draw([131, 115], [129, 115]),
      place('splitter', 126, 115, WEST),
      draw([126, 116], [126, 117]),
      ...pair([129, 107], [125, 107], WEST, [128, 108], [127, 108]),
      draw([124, 108], [124, 115]),
      ...pair([145, 129], [141, 129], WEST, [144, 130], [143, 130]),
      draw([140, 130], [140, 121]),
      draw([140, 121], [122, 120]),
      ...pair([145, 131], [141, 131], WEST, [144, 132], [143, 132]),
      draw([140, 132], [140, 130]),
      place('splitter', 140, 127, NORTH),
      draw([139, 127], [132, 127]),
      ...pair([147, 133], [147, 137], SOUTH, [148, 135], [148, 136]),
      draw([148, 139], [140, 139], [140, 132]),
      ...pair([147, 128], [147, 124], NORTH, [147, 127], [147, 126]),
      draw([147, 123], [140, 123]),
    ],
  },
  {
    name: 'Power',
    stage: 2,
    actions: [
      place('extractor', 122, 147, WEST),
      draw([121, 148], [119, 148]),
      place('splitter', 120, 148, WEST),
      place('generator', 117, 147, WEST),
      draw([120, 149], [120, 150]),
      place('generator', 119, 151, SOUTH),
      ...(
        [
          [119, 149],
          [118, 142],
          [124, 138],
          [131, 134],
          [136, 128],
          [138, 122],
          [138, 115],
          [144, 113],
        ] as const
      ).map(([x, y]) => place('power_pole', x, y)),
    ],
  },
  {
    name: 'Cogs and relays',
    stage: 2,
    actions: [
      ...pair([130, 105], [130, 101], NORTH, [130, 104], [130, 103]),
      ...pair([132, 105], [132, 101], NORTH, [132, 104], [132, 103]),
      draw([130, 100], [142, 100], [142, 110]),
      ...pair([133, 107], [137, 107], EAST, [135, 107], [136, 107]),
      draw([139, 107], [142, 107]),
      place('splitter', 142, 109, SOUTH),
      place('assembler', 140, 111, SOUTH),
      { do: 'recipe', at: [140, 111], recipeId: 'assemble_cog', name: 'Assemble Cog' },
      draw([143, 109], [146, 110]),
      place('assembler', 146, 111, SOUTH),
      { do: 'recipe', at: [146, 111], recipeId: 'assemble_relay', name: 'Assemble Relay' },
      place('splitter', 140, 122, NORTH),
      draw([141, 122], [150, 122], [150, 109], [148, 109], [148, 110]),
      // Past the Engine, which takes what it wants, and on to the Core.
      draw([141, 114], [141, 116], [134, 116], [134, 123], [130, 123], [121, 120]),
      draw([147, 114], [147, 116], [141, 116]),
      ...[131, 130, 129].map((x) => place('splitter', x, 123, WEST)),
    ],
  },
  {
    name: 'Steel',
    stage: 3,
    actions: [
      place('extractor', 124, 145, NORTH),
      place('extractor', 126, 145, NORTH),
      draw([126, 144], [119, 144], [119, 134], [105, 134], [105, 137]),
      ...[113, 109, 105].map((x) => place('arc_furnace', x, 138, SOUTH)),
      // All iron plates that went to the Core now go south.
      draw([122, 115], [117, 115], [117, 136], [107, 137]),
      ...[115, 111].flatMap((x) => [
        place('splitter', x, 136, WEST),
        place('conveyor', x, 137, SOUTH),
      ]),
      ...[113, 109].flatMap((x) => [
        // One row apart, as the splitters for iron would also feed a belt beside them.
        place('splitter', x, 134, WEST),
        // The way across first, or a slow hand lets coal onto the belt for iron.
        place('junction', x, 136, WEST),
        place('conveyor', x, 137, SOUTH),
        place('conveyor', x, 135, SOUTH),
      ]),
      ...[116, 112, 108].map((x) => place('power_pole', x, 142)),
      draw([106, 141], [125, 141], [125, 132]),
    ],
  },
  {
    name: 'The Research Lab',
    stage: 3,
    actions: [
      // Cogs of its own, so that the Engine and the Core get as many as before.
      place('splitter', 145, 109, EAST),
      draw([145, 108], [145, 102], [152, 102]),
      place('assembler', 153, 102, EAST),
      { do: 'recipe', at: [153, 102], recipeId: 'assemble_cog', name: 'Assemble Cog' },
      place('assembler', 158, 103, EAST),
      { do: 'recipe', at: [158, 103], recipeId: 'write_field_record', name: 'Write Field Record' },
      draw([156, 103], [157, 103]),
      place('splitter', 150, 110, NORTH),
      draw([151, 110], [157, 110], [157, 106]),
      place('conveyor', 157, 105, EAST),
      place('research_lab', 163, 103, EAST),
      draw([161, 104], [162, 104]),
      ...(
        [
          [151, 106],
          [158, 107],
          [163, 107],
        ] as const
      ).map(([x, y]) => place('power_pole', x, y)),
      research('sharper_drills'),
    ],
  },
  {
    name: 'Crystal',
    stage: 4,
    actions: [
      research('hotter_fires'),
      // Steel for the Core, which pays for the Deep Extractors.
      place('splitter', 125, 135, NORTH),
      draw([124, 135], [120, 135], [120, 120]),
      // Two more generators.
      place('extractor', 126, 147, EAST),
      draw([128, 147], [129, 147]),
      place('splitter', 129, 147, EAST),
      place('generator', 130, 147, EAST),
      draw([129, 148], [129, 149]),
      place('generator', 128, 150, SOUTH),
      place('power_pole', 128, 145),
      place('power_pole', 131, 150),
      ...(
        [
          [131, 138],
          [138, 140],
          [145, 140],
          [152, 140],
          [159, 140],
          [166, 140],
          [173, 140],
          [173, 133],
          [177, 126],
        ] as const
      ).map(([x, y]) => place('power_pole', x, y)),
      place('deep_extractor', 175, 131, WEST),
      draw([174, 132], [174, 141], [136, 141], [136, 130], [132, 130]),
      place('deep_extractor', 175, 128, WEST),
      place('deep_extractor', 178, 128, NORTH),
      draw([179, 127], [174, 127], [174, 132]),
    ],
  },
  {
    name: 'Resonators',
    stage: 4,
    actions: [
      place('assembler', 127, 137, NORTH),
      { do: 'recipe', at: [127, 137], recipeId: 'assemble_resonator', name: 'Assemble Resonator' },
      draw([128, 136], [128, 132]),
      place('assembler', 132, 137, NORTH),
      { do: 'recipe', at: [132, 137], recipeId: 'assemble_resonator', name: 'Assemble Resonator' },
      draw([133, 136], [128, 136]),
      // Steel to both, from below.
      place('splitter', 124, 141, EAST),
      draw([124, 142], [124, 143], [132, 143], [132, 140]),
      place('splitter', 127, 143, EAST),
      draw([127, 142], [127, 140]),
      // Crystal to both, while the Engine takes its share.
      draw([135, 141], [129, 141], [129, 140]),
      place('splitter', 134, 141, WEST),
      place('conveyor', 134, 140, NORTH),
      place('splitter', 136, 141, WEST),
    ],
  },
  {
    name: 'The last research',
    stage: 5,
    actions: [research('storage')],
  },
  {
    name: 'The graves',
    stage: 6,
    actions: [
      // Soul Forges cost resonators, so the Core needs some.
      place('splitter', 128, 134, NORTH),
      draw([127, 134], [120, 134]),
      ...(
        [
          [138, 150],
          [138, 157],
          [138, 163],
          [140, 170],
          [140, 177],
          [140, 184],
          [146, 187],
          [153, 187],
          [160, 187],
          [167, 187],
          [167, 191],
          [174, 188],
        ] as const
      ).map(([x, y]) => place('power_pole', x, y)),
      place('deep_extractor', 168, 186, SOUTH),
      draw([172, 189], [139, 189], [139, 129], [132, 129]),
      place('deep_extractor', 171, 186, SOUTH),
      place('deep_extractor', 168, 190, NORTH),
      place('deep_extractor', 171, 190, NORTH),
      // Two more generators on the first line of coal.
      place('splitter', 119, 148, WEST),
      place('conveyor', 119, 147, NORTH),
      place('splitter', 119, 146, NORTH),
      place('conveyor', 118, 146, WEST),
      place('generator', 116, 145, WEST),
      draw([119, 145], [118, 145], [118, 144], [114, 144]),
      place('conveyor', 114, 144, SOUTH),
      place('generator', 113, 145, SOUTH),
      place('power_pole', 115, 147),
    ],
  },
  {
    name: 'Refined Essence',
    stage: 7,
    actions: [
      ...[153, 159, 165].flatMap((y) => [
        place('soul_forge', 135, y, WEST),
        { do: 'recipe', at: [135, y], recipeId: 'refine_essence', name: 'Refine Essence' } as const,
        place('splitter', 139, y, NORTH),
        place('conveyor', 138, y, WEST),
      ]),
      draw([134, 166], [134, 146], [137, 146], [137, 131], [132, 131]),
    ],
  },
  {
    name: 'Soulsteel',
    stage: 8,
    actions: [
      ...[125, 121].flatMap((x) => [
        place('soul_forge', x, 157, SOUTH),
        {
          do: 'recipe',
          at: [x, 157],
          recipeId: 'forge_soulsteel',
          name: 'Forge Soulsteel',
        } as const,
      ]),
      place('infernal_generator', 116, 153, WEST),
      place('infernal_pole', 119, 157),
      place('infernal_pole', 124, 157),
      draw([122, 160], [132, 160], [132, 145], [130, 145], [130, 132]),
      // Steel for both forges, before the Core and the resonators get theirs.
      place('splitter', 121, 141, EAST),
      draw([121, 142], [121, 149], [123, 149], [123, 156]),
      place('splitter', 123, 155, SOUTH),
      draw([124, 155], [127, 155], [127, 156]),
      // Refined Essence for both forges and the generator.
      place('splitter', 134, 153, NORTH),
      draw([133, 153], [119, 153]),
      place('splitter', 125, 153, WEST),
      place('conveyor', 125, 154, SOUTH),
      place('conveyor', 125, 156, SOUTH),
      place('splitter', 121, 153, WEST),
      draw([121, 154], [121, 156]),
    ],
  },
  {
    name: 'Fettered Cores',
    stage: 9,
    actions: [
      // Enough cogs and relays for ever: their iron plates go to the Core and the Engine.
      {
        do: 'recipe',
        at: [140, 111],
        recipeId: 'assemble_resonator',
        name: 'Assemble Resonator',
      },
      place('conveyor', 143, 109, SOUTH),
      draw([143, 110], [143, 115]),
      place('soul_forge', 144, 146, EAST),
      {
        do: 'recipe',
        at: [144, 146],
        recipeId: 'forge_fettered_core',
        name: 'Forge Fettered Core',
      },
      ...(
        [
          [131, 157],
          [133, 150],
          [138, 151],
          [142, 150],
        ] as const
      ).map(([x, y]) => place('infernal_pole', x, y)),
      // Resonators, soulsteel and essence, each to a port of its own.
      // The Core has enough of them, so all go to the forge.
      place('conveyor', 128, 134, NORTH),
      place('conveyor', 132, 136, NORTH),
      draw([132, 135], [135, 135], [135, 143], [142, 143], [142, 146], [143, 146]),
      place('conveyor', 132, 147, EAST),
      draw([133, 147], [143, 147]),
      place('splitter', 134, 148, NORTH),
      draw([135, 148], [143, 148]),
      // To the Core, with two branches to the Engine.
      draw([147, 147], [151, 147], [151, 118], [123, 118]),
      place('splitter', 136, 118, WEST),
      draw([136, 119], [136, 125], [132, 125]),
      place('splitter', 135, 118, WEST),
      draw([135, 119], [135, 124], [132, 124]),
    ],
  },
  {
    name: 'More steel',
    stage: 9,
    actions: [
      ...MORE_ARC_FURNACES,
      // No more steel for the Core.
      place('conveyor', 125, 135, NORTH),
      // The plates of two furnaces that no cog needs any more.
      place('conveyor', 132, 100, WEST),
      place('conveyor', 131, 100, WEST),
      draw([130, 100], [117, 100], [117, 114]),
    ],
  },
  {
    name: 'The Maw',
    stage: 10,
    actions: [
      // Far in the west, where corruption meets little. Nobody has been there yet.
      ...[102, 94, 86, 78, 71, 64, 57, 50].map((x) => place('conveyor', x, 108)),
      place('maw', 44, 106, SOUTH),
      place('splitter', 120, 153, WEST),
      draw([120, 154], [120, 156], ...far([120, 156], [62, 156]), ...far([62, 156], [62, 103])),
      draw([62, 103], [46, 103], [46, 105]),
    ],
  },
  {
    name: 'The Demon Forge',
    stage: 11,
    actions: [
      // Uncovers the ground for the forge.
      draw([46, 111], ...far([46, 111], [46, 125])),
      place('demon_forge', 44, 126, SOUTH),
      place('splitter', 62, 124, NORTH),
      draw([61, 124], [49, 124], [49, 125]),
      place('conveyor', 55, 143),
      place('extractor', 48, 144, WEST),
      place('extractor', 48, 146, WEST),
      draw([47, 147], [47, 143], [42, 143], [42, 124], [44, 124], [44, 125]),
      // Steel for the Engine, and on to the Core. Not beside the coal splitters: they would feed it.
      // In parts that uncover the ground, but none may end on the line it crosses.
      draw([47, 132], [54, 132], [66, 132], ...far([66, 132], [123, 132]), [123, 124]),
      ...[130, 128, 126].map((y) => place('splitter', 123, y, NORTH)),
      // The coal lies on corrupted ground.
      ...(
        [
          [112, 157],
          [105, 157],
          [98, 157],
          [91, 157],
          [84, 157],
          [77, 157],
          [70, 155],
          [63, 151],
          [57, 147],
          [54, 144],
        ] as const
      ).map(([x, y]) => place('infernal_pole', x, y)),
      place('ward', 51, 143),
    ],
  },
  {
    name: 'The barge',
    stage: 12,
    actions: [
      // Coal to send. The line comes first: while it is half drawn, it leads into the Refined
      // Essence. Not below the first extractor: a splitter there would mix essence into the coal.
      draw([125, 151], [127, 151], [127, 152], [141, 152], [141, 153], [142, 153]),
      place('extractor', 124, 149, SOUTH),
      place('extractor', 126, 149, SOUTH),
      place('barge_pad', 143, 153, EAST),
      // Refined Essence as fuel, to the port with the flame.
      place('splitter', 134, 156, NORTH),
      draw([135, 156], [142, 156]),
      // The Engine and the Core have enough Fettered Cores: they wait for the Awakened Iron.
      place('conveyor', 152, 147, EAST),
      place('storage', 153, 147, EAST),
      draw([155, 147], [155, 148]),
      place('storage', 154, 149, SOUTH),
      draw([155, 151], [155, 153], [152, 153], [152, 152]),
      place('soul_forge', 150, 149, NORTH),
      place('infernal_pole', 149, 151),
      place('conveyor', 151, 148, NORTH),
      place('junction', 151, 147),
      // What the barge brings goes to the forge and the Engine.
      draw([147, 154], [150, 154], [150, 152]),
      place('splitter', 148, 154, EAST),
      draw([148, 153], [148, 145], [150, 145]),
      // No longer into two dead ends, which one item could block for ever, but past the Engine.
      place('conveyor', 134, 118, SOUTH),
      { do: 'land', at: [143, 153] },
    ],
  },
  {
    name: 'Rime',
    stage: 12,
    actions: [
      // Coal for the Heater and the Generator. What they leave goes to the Core.
      draw([126, 126], [130, 126]),
      place('splitter', 128, 126, EAST),
      // Every part uncovers the ground for the next.
      draw([128, 127], [128, 157], ...far([128, 157], [110, 157])),
      place('conveyor', 110, 157, SOUTH),
      place('heater', 109, 158, SOUTH),
      place('splitter', 114, 157, WEST),
      place('generator', 113, 158, SOUTH),
      ...(
        [
          [112, 161],
          [108, 162],
          [113, 162],
        ] as const
      ).map(([x, y]) => place('power_pole', x, y)),
      ...[105, 108, 111].map((x) => place('deep_extractor', x, 164, NORTH)),
      draw([106, 163], [119, 163], [119, 128], [121, 128]),
      { do: 'look', planet: 'home' },
    ],
  },
  {
    name: 'Awakened Iron',
    stage: 13,
    actions: [
      { do: 'recipe', at: [150, 149], recipeId: 'awaken_iron', name: 'Awaken Iron' },
      // A barge brings much at once, which would run past the forge into the Core.
      place('conveyor', 148, 154, EAST),
    ],
  },
  {
    name: 'The Second Mouth',
    stage: 14,
    actions: [
      // Half of the new Fettered Cores for the Engine. The forge lives on what has gathered.
      place('conveyor', 149, 146, EAST),
      place('conveyor', 150, 146, EAST),
      place('splitter', 149, 147, EAST),
    ],
  },
];

const graves = PLAYTHROUGH.findIndex(({ name }) => name === 'The graves');
const cores = PLAYTHROUGH.findIndex(({ name }) => name === 'Fettered Cores');
const barge = PLAYTHROUGH.findIndex(({ name }) => name === 'The barge');
/** `save-v2.json` is the end of the first part, `save-v3.json` and `save-v4.json` of the next two. */
export const [TO_RESONANCE, TO_SOULSTEEL, TO_DOMINION, TO_THE_SECOND_MOUTH] = [
  PLAYTHROUGH.slice(0, graves),
  PLAYTHROUGH.slice(graves, cores),
  PLAYTHROUGH.slice(cores, barge),
  PLAYTHROUGH.slice(barge),
];

/** `save-v2.json` has credit for the Insight that nobody had spent. The next part needs Storage. */
export const CREDIT: Chapter = {
  name: 'What was left of the Insight',
  stage: 6,
  actions: [research('storage')],
};

/** Poles or conveyors on their own, far enough into the dark to uncover the ground for the next. */
const poles = (...points: Point[]): Action[] => points.map(([x, y]) => place('power_pole', x, y));
const steps = (rotation: Rotation, ...points: Point[]): Action[] =>
  points.map(([x, y]) => place('conveyor', x, y, rotation));
const recipe = (x: number, y: number, recipeId: string, name: string): Action => ({
  do: 'recipe',
  at: [x, y],
  recipeId,
  name,
});

const lab = PLAYTHROUGH.findIndex(({ name }) => name === 'The Research Lab');

/** The first planet of a journey on seed 1, square, until it is left. */
const CINDER: Chapter[] = [
  ...PLAYTHROUGH.slice(0, lab + 1),
  {
    name: 'Iron in the north',
    stage: 3,
    low: [130, 108],
    actions: [
      research('hotter_fires'),
      // The field in the south lies in the lava.
      ...steps(SOUTH, [128, 92], [128, 84], [128, 76], [128, 68], [128, 60], [128, 52]),
      ...steps(WEST, [136, 52], [144, 52]),
      draw([149, 52], [128, 52], [128, 98]),
      // For cogs and relays, for steel, and for the Core.
      place('splitter', 128, 98, SOUTH),
      draw([129, 98], [142, 98], [142, 100]),
      draw([127, 98], [117, 98], [117, 115]),
      draw([128, 99], [121, 99], [121, 114]),
      place('junction', 121, 115),
      ...[142, 144, 146, 148].flatMap((x) =>
        pair([x, 46], [x, 50], SOUTH, [x + 1, 48], [x + 1, 49]),
      ),
      draw([136, 42], [136, 52]),
      ...pair([141, 43], [137, 43], WEST, [140, 44], [139, 44]),
      ...pair([142, 41], [137, 41], WEST, [141, 42], [139, 42]),
    ],
  },
  {
    name: 'Crystal in the east',
    stage: 4,
    actions: [
      research('slow_burning'),
      // Steel for the Core, which pays for the Deep Extractors.
      place('splitter', 125, 135, NORTH),
      draw([124, 135], [120, 135], [120, 120]),
      place('extractor', 126, 147, EAST),
      draw([128, 147], [129, 147]),
      place('splitter', 129, 147, EAST),
      place('generator', 130, 147, EAST),
      draw([129, 148], [129, 149]),
      place('generator', 128, 150, SOUTH),
      ...poles([128, 145], [131, 150], [135, 145], [138, 140], [145, 140], [152, 140]),
      ...poles([159, 140], [166, 140], [173, 140], [173, 133], [177, 126]),
      // One line for all that comes from there. It passes the Engine and ends in the Core, so nothing
      // on it can block it.
      draw([174, 132], [174, 141], [132, 141], [132, 123]),
      ...[130, 129].map((y) => place('splitter', 132, y, NORTH)),
      place('deep_extractor', 175, 131, WEST),
      place('deep_extractor', 175, 128, WEST),
      place('deep_extractor', 178, 128, NORTH),
      draw([179, 127], [174, 127], [174, 132]),
    ],
  },
  {
    name: 'Resonators beyond the corruption',
    stage: 4,
    actions: [
      place('splitter', 124, 141, EAST),
      draw([124, 142], [124, 143], [170, 143], [170, 141]),
      ...[160, 154].flatMap((x) => [
        place('assembler', x, 138, NORTH),
        recipe(x, 138, 'assemble_resonator', 'Assemble Resonator'),
        ...[x + 2, x].map((port) => place('splitter', port, 141, WEST)),
      ]),
      draw([161, 137], [151, 137], [151, 141]),
    ],
  },
  {
    name: 'Copper in the south',
    stage: 4,
    low: [148, 131],
    actions: [
      ...steps(NORTH, [144, 157], [144, 164]),
      ...steps(WEST, [150, 167]),
      draw([151, 167], [144, 167], [144, 139]),
      ...pair([147, 172], [147, 168], NORTH, [147, 171], [147, 170]),
      ...pair([149, 172], [149, 168], NORTH, [149, 171], [149, 170]),
      ...pair([151, 172], [151, 168], NORTH, [151, 171], [151, 170]),
    ],
  },
  {
    name: 'More steel beyond the corruption',
    stage: 5,
    actions: [
      research('cast_cogs'),
      ...MORE_ARC_FURNACES,
      // The Core has enough iron plates: its share goes to the Arc Furnaces too.
      draw([121, 99], [117, 99]),
      // They also need coal, which comes at half the speed by now.
      draw([127, 151], [121, 151], [121, 144]),
      ...[122, 124, 126].map((x) => place('extractor', x, 149, SOUTH)),
    ],
  },
  {
    name: 'The Demon Gate',
    stage: 6,
    actions: [
      place('gate', 126, 135),
      place('splitter', 125, 137, NORTH),
      ...[139, 137, 135].map((y) => place('splitter', 132, y, NORTH)),
      // Relays and cogs pass it too.
      draw([134, 122], [135, 122], [135, 141]),
    ],
  },
  {
    name: 'The departure',
    stage: 6,
    actions: [{ do: 'depart', gate: [126, 135], cargo: 1000 }],
  },
];

/** The second one, on its round map, until stage 7 is complete. New departures lead to belts. */
export const BARROW: Chapter[] = [
  {
    name: 'Stone and iron for the new Core',
    stage: 6,
    actions: [
      // The starter kit has little stone.
      place('extractor', 127, 104, EAST),
      draw([129, 104], [138, 104], [138, 118]),
      draw([146, 124], [138, 124], [138, 123]),
      ...[142, 144, 146].flatMap((x) => pair([x, 129], [x, 125], NORTH, [x, 128], [x, 127])),
      place('extractor', 126, 106, SOUTH),
      draw([127, 108], [138, 108]),
    ],
  },
  {
    name: 'Steel for the new Engine',
    stage: 6,
    actions: [
      // Coal for two Arc Furnaces and three Generators.
      draw([108, 133], [108, 136], [116, 136], [116, 139]),
      place('extractor', 106, 133, EAST),
      place('conveyor', 107, 135, EAST),
      place('extractor', 105, 135, EAST),
      ...[111, 113, 115].flatMap((x) => [
        place('splitter', x, 136, EAST),
        place('conveyor', x, 135, NORTH),
        place('generator', x, 133, NORTH),
      ]),
      place('splitter', 110, 136, EAST),
      draw([110, 137], [110, 139]),
      // Iron plates.
      draw([147, 138], [112, 138], [112, 139]),
      place('splitter', 118, 138, WEST),
      place('conveyor', 118, 139, SOUTH),
      ...[142, 144, 146].flatMap((x) =>
        pair([x, 132], [x, 136], SOUTH, [x + 1, 134], [x + 1, 135]),
      ),
      // As on Cinder, one line passes the Engine and ends in the Core.
      draw([96, 145], [132, 145], [132, 121], [135, 121]),
      ...[110, 116].flatMap((x) => [
        place('arc_furnace', x, 140, SOUTH),
        draw([x + 1, 143], [x + 1, 145]),
      ]),
      ...poles([113, 132], [114, 139]),
    ],
  },
  {
    name: 'Crystal in the west',
    stage: 6,
    actions: [
      ...poles([109, 139], [102, 139], [95, 139], [94, 132], [94, 125], [94, 118]),
      ...poles([94, 111], [94, 104], [91, 101], [87, 105]),
      draw([91, 99], [92, 99], [92, 141], [96, 141], [96, 145]),
      place('deep_extractor', 88, 98, EAST),
      place('conveyor', 91, 102, EAST),
      place('deep_extractor', 88, 101, EAST),
      draw([85, 105], [85, 106], [92, 106]),
      place('deep_extractor', 84, 102, SOUTH),
      ...poles([119, 139], [123, 140]),
      ...[120, 125].flatMap((x) => [
        place('assembler', x, 142, NORTH),
        recipe(x, 142, 'assemble_resonator', 'Assemble Resonator'),
        ...[x, x + 2].map((port) => place('splitter', port, 145, EAST)),
      ]),
      draw([121, 141], [130, 141], [130, 145]),
      ...[130, 128, 126].map((y) => place('splitter', 132, y, NORTH)),
    ],
  },
  {
    name: 'The dead in the west',
    stage: 6,
    actions: [
      ...poles([88, 139], [81, 139], [74, 139], [69, 139], [68, 143]),
      draw([69, 138], [70, 138], [70, 141], [92, 141]),
      place('deep_extractor', 66, 137, EAST),
      place('deep_extractor', 67, 140, EAST),
      draw([67, 144], [70, 144], [70, 141]),
      place('deep_extractor', 64, 143, EAST),
    ],
  },
];

const gate = CINDER.findIndex(({ name }) => name === 'The Demon Gate');
/** The browser plays the two at the same time. */
export const [TO_THE_GATE, THROUGH_THE_GATE] = [CINDER.slice(0, gate), CINDER.slice(gate)];
