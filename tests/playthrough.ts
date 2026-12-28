import type { BuildableType, Rotation } from '../src/shared/building';

// A complete game on seed 1, from the starting stock to the end of stage 4, as the clicks and drags
// of a player. The unit test plays it without a browser, the browser test with the mouse.

type Point = readonly [x: number, y: number];

export type Action =
  /** `at` is the north-west tile. */
  | { do: 'place'; what: BuildableType; at: Point; rotation: Rotation }
  /** One drag for each pair of neighbouring points. */
  | { do: 'draw'; points: readonly Point[] }
  | { do: 'recipe'; at: Point; recipeId: string; name: string };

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
      draw([131, 115], [129, 115]),
      ...pair([132, 109], [132, 113], SOUTH, [133, 111], [133, 112]),
      draw([133, 115], [131, 115]),
      place('extractor', 108, 122, EAST),
      draw([110, 122], [113, 124]),
      place('splitter', 126, 115, WEST),
      draw([126, 116], [126, 123]),
    ],
  },
  {
    name: 'Copper',
    stage: 0,
    actions: [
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
    stage: 1,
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
    stage: 1,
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
        place('conveyor', x, 135, SOUTH),
        place('junction', x, 136, WEST),
        place('conveyor', x, 137, SOUTH),
      ]),
      ...[116, 112, 108].map((x) => place('power_pole', x, 142)),
      draw([106, 141], [125, 141], [125, 132]),
    ],
  },
];
