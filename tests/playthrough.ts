import type { BuildableType, Rotation } from '../src/shared/building';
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
  | { do: 'research'; technology: TechnologyId };

export interface Chapter {
  name: string;
  /** The Engine stage to wait for before starting. */
  stage: number;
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

/** An extractor and the furnace it feeds. */
const pair = (extractor: Point, furnace: Point, rotation: Rotation, ...between: Point[]) => [
  place('extractor', ...extractor, rotation),
  place('furnace', ...furnace, rotation),
  draw(...between),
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
      research('sharper_drills'),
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
      research('hotter_fires'),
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
        place('conveyor', x, 135, SOUTH),
        place('junction', x, 136, WEST),
        place('conveyor', x, 137, SOUTH),
      ]),
      ...[116, 112, 108].map((x) => place('power_pole', x, 142)),
      draw([106, 141], [125, 141], [125, 132]),
    ],
  },
  {
    name: 'Crystal',
    stage: 4,
    actions: [
      research('tighter_gears'),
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
    name: 'The last Insight',
    stage: 5,
    actions: [research('slow_burning')],
  },
  {
    name: 'The graves',
    stage: 6,
    actions: [
      research('swifter_rites'),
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
      research('long_vigil'),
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
    name: 'All that is left to learn',
    stage: 9,
    actions: [research('storage'), research('cast_cogs')],
  },
];

const graves = PLAYTHROUGH.findIndex(({ name }) => name === 'The graves');
/** What a game of version 2 ends with, and what came after it. `save-v2.json` is the end of the first. */
export const [TO_RESONANCE, AFTER_RESONANCE] = [
  PLAYTHROUGH.slice(0, graves),
  PLAYTHROUGH.slice(graves),
];
