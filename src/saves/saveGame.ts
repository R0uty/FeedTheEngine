import { z } from 'zod';
import {
  BUILDING_TYPES,
  DEMON_TYPES,
  GENERATOR_TYPES,
  MACHINE_TYPES,
  POLE_TYPES,
} from '../shared/building';
import { ITEM_IDS } from '../shared/items';
import { LOOKS, MAP_KINDS, PLANET_KINDS } from '../shared/planet';
import type { SaveProblem } from '../shared/savesModel';
import { TECHNOLOGY_IDS } from '../shared/technology';
import type { SimulationState } from '../simulation/simulation';
import { gridOf } from '../world/grid';
import { firstSight, seenRow } from '../world/sight';
import { systemAround } from '../world/system';

/** Raise it when the shape of the state changes, and add a migration below. */
const SAVE_VERSION = 12;

type Migrations = Readonly<Record<number, (save: object) => object>>;

/** Of every map until version 11. */
const FLAT = gridOf('square');
/** The maps of version 6: both planets began in the middle. */
const UNSEEN = { grid: FLAT, start: { x: 128, y: 128 } };

/** As much of a planet of an earlier version as it takes to know what its buildings saw. */
const stood = z.looseObject({
  buildings: z.array(
    z.looseObject({ type: z.enum(BUILDING_TYPES), x: z.number().int(), y: z.number().int() }),
  ),
});

/** What the 15 stages gave of it and what the 12 technologies cost, before Research Labs. */
const INSIGHT = {
  given: [1, 1, 2, 2, 2, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2],
  /** All others cost 2. */
  cheap: ['storage', 'cast_cogs'],
  /** How many sets of records one of it is worth now. */
  sets: 40,
};

/** Each turns a save of its version into one of the next version. */
const MIGRATIONS: Migrations = {
  // Technologies came with Milestone 6. What the completed stages give follows from their number.
  1: (save) => {
    const { state } = z.looseObject({ state: z.looseObject({}) }).parse(save);
    return { ...save, state: { ...state, technologies: [] } };
  },
  // Milestone 7 added graves to the ground, and only new kinds of buildings and items.
  2: (save) => save,
  // Corruption came with Milestone 8.
  3: (save) => {
    const { state } = z.looseObject({ state: z.looseObject({}) }).parse(save);
    return { ...save, state: { ...state, corruption: [] } };
  },
  // The second planet came with Milestone 9.
  4: (save) => {
    const { state } = z.looseObject({ state: z.looseObject({}) }).parse(save);
    const { buildings, corruption, ...rest } = state;
    return {
      ...save,
      state: { ...rest, planets: { home: { buildings, corruption }, frozen: null } },
    };
  },
  // Round planets came after Milestone 9. Factories stay on the ground they were built on.
  5: (save) => {
    const { state } = z.looseObject({ state: z.looseObject({}) }).parse(save);
    return { ...save, state: { ...state, map: 'square' } };
  },
  // Then the ground was hidden until something stands near it. What was built has been seen.
  6: (save) => {
    const { state } = z
      .looseObject({
        state: z.looseObject({
          planets: z.looseObject({ home: stood, frozen: stood.nullable() }),
        }),
      })
      .parse(save);
    const { home, frozen } = state.planets;
    const seen = (planet: z.infer<typeof stood>) => ({
      ...planet,
      seen: firstSight(planet.buildings, UNSEEN),
    });
    return {
      ...save,
      state: { ...state, planets: { home: seen(home), frozen: frozen && seen(frozen) } },
    };
  },
  // Then planets could be green. Those of earlier games stay as they were.
  7: (save) => {
    const { state } = z.looseObject({ state: z.looseObject({}) }).parse(save);
    return { ...save, state: { ...state, look: 'cinder' } };
  },
  // Then games became journeys. Those of before keep their rules: one Engine for all 15 stages.
  8: (save) => {
    const buildings = z.array(z.looseObject({ type: z.string() }));
    const planet = z.looseObject({ buildings });
    const { state } = z
      .looseObject({
        state: z.looseObject({
          planets: z.looseObject({ home: planet, frozen: planet.nullable() }),
          statistics: z.looseObject({}),
        }),
      })
      .parse(save);
    const { home, frozen } = state.planets;
    const untouched = (entry: z.infer<typeof planet>) => ({
      ...entry,
      buildings: entry.buildings.map((building) =>
        building.type === 'engine' ? { ...building, from: 0, until: 15 } : building,
      ),
      taken: [],
    });
    return {
      ...save,
      state: {
        ...state,
        planets: { home: untouched(home), frozen: frozen && untouched(frozen) },
        statistics: { ...state.statistics, lost: {} },
        journey: null,
      },
    };
  },
  // Then the player could choose the planets of a journey. Where one was under way, its planet is an
  // ordinary one, and the others are made up around it.
  9: (save) => {
    const { state } = z
      .looseObject({
        state: z.looseObject({
          seed: z.number().int(),
          look: z.enum(LOOKS),
          journey: z
            .looseObject({ place: z.number().int(), left: z.looseObject({}).nullable() })
            .nullable(),
        }),
      })
      .parse(save);
    const { seed, look, journey } = state;
    if (!journey) return save;
    const { place, left } = journey;
    return {
      ...save,
      state: {
        ...state,
        journey: {
          ...journey,
          system: systemAround(seed, look, place),
          planet: 0,
          left: left && { ...left, planet: 1 },
        },
      },
    };
  },
  // Then Research Labs took the place of Insight. What was bought stays known, and what was left of it
  // pays for the next technologies.
  10: (save) => {
    const { state } = z
      .looseObject({
        state: z.looseObject({
          technologies: z.array(z.string()),
          planets: z.looseObject({
            home: z.looseObject({ buildings: z.array(z.looseObject({ type: z.string() })) }),
          }),
        }),
      })
      .parse(save);
    const engine = z
      .looseObject({ stage: z.number().int() })
      .parse(state.planets.home.buildings.find(({ type }) => type === 'engine'));
    const given = INSIGHT.given.slice(0, engine.stage).reduce((sum, some) => sum + some, 0);
    const spent = state.technologies.reduce(
      (sum, id) => sum + (INSIGHT.cheap.includes(id) ? 1 : 2),
      0,
    );
    // Less than none left is refused below, as such a save is damaged.
    const credit = (given - spent) * INSIGHT.sets;
    return { ...save, state: { ...state, research: { chosen: null, done: {}, credit } } };
  },
  // Then the player could choose where to land, on planets with a belt. All maps of before are flat.
  11: (save) => {
    const { state } = z.looseObject({ state: z.looseObject({}) }).parse(save);
    return { ...save, state: { ...state, landing: null } };
  },
};

const whole = z.number().int().nonnegative();
const counts = z.partialRecord(z.enum(ITEM_IDS), whole);
const side = z.union([z.literal(0), z.literal(1), z.literal(2)]);
const rotation = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const item = z.enum(ITEM_IDS);
const lane = z.strictObject({ item, direction: rotation }).nullable();
const located = {
  id: whole,
  x: whole,
  y: whole,
  rotation,
};

const machine = {
  ...located,
  enabled: z.boolean(),
  recipeId: z.string().nullable(),
  crafting: z.boolean(),
  progress: whole,
  input: counts,
  output: counts,
};

const building = z.discriminatedUnion('type', [
  z.strictObject({ ...machine, type: z.enum(MACHINE_TYPES).exclude([...DEMON_TYPES]) }),
  z.strictObject({
    ...machine,
    type: z.enum(DEMON_TYPES),
    feed: z.strictObject({ items: counts, left: whole }),
  }),
  z.strictObject({
    ...located,
    type: z.literal('research_lab'),
    enabled: z.boolean(),
    input: counts,
    work: z.strictObject({ technology: z.enum(TECHNOLOGY_IDS), progress: whole }).nullable(),
  }),
  z.strictObject({
    ...located,
    type: z.literal('conveyor'),
    items: z.array(z.strictObject({ item, pos: whole.max(256), from: side })),
    nextInput: side,
  }),
  z.strictObject({
    ...located,
    type: z.literal('splitter'),
    item: item.nullable(),
    nextOutput: side,
  }),
  z.strictObject({ ...located, type: z.literal('junction'), lanes: z.tuple([lane, lane]) }),
  z.strictObject({ ...located, type: z.literal('storage'), items: z.array(item) }),
  z.strictObject({ ...located, type: z.enum(GENERATOR_TYPES), fuel: counts, energy: whole }),
  z.strictObject({ ...located, type: z.enum([...POLE_TYPES, 'ward']) }),
  z.strictObject({ ...located, type: z.literal('core'), stock: counts }),
  z.strictObject({ ...located, type: z.literal('dead_engine') }),
  z.strictObject({
    ...located,
    type: z.literal('gate'),
    built: counts,
    cargo: counts,
    kit: counts,
  }),
  z.strictObject({ ...located, type: z.literal('heater'), fuel: counts, left: whole }),
  z.strictObject({
    ...located,
    type: z.literal('barge_pad'),
    partner: whole.nullable(),
    fuel: counts,
    outgoing: z.array(item),
    incoming: z.array(item),
    barge: z
      .strictObject({
        at: z.enum(['home', 'going', 'there', 'returning']),
        left: whole,
        cargo: z.array(item),
      })
      .nullable(),
  }),
  z.strictObject({
    ...located,
    type: z.literal('engine'),
    stage: whole,
    from: whole,
    until: whole,
    delivered: counts,
    totals: counts,
  }),
]);

const planet = z.strictObject({
  buildings: z
    .array(building)
    .refine(
      (buildings) => buildings.every(({ id }, i) => id > (buildings[i - 1]?.id ?? 0)),
      'Building IDs must rise',
    ),
  corruption: z.array(z.strictObject({ x: whole, y: whole, reach: whole })),
  /** Its size depends on the map. */
  seen: z.array(z.string()),
  taken: z
    .array(z.tuple([whole, whole]))
    .refine(
      (taken) => taken.every(([field], i) => field > (taken[i - 1]?.[0] ?? -1)),
      'Fields must rise',
    ),
});

const statistics = z.strictObject({
  extracted: counts,
  crafted: counts,
  consumed: counts,
  delivered: counts,
  lost: counts,
});

const system = z.strictObject({
  number: whole,
  planets: z.array(
    z.strictObject({
      seed: z.number().int(),
      name: z.string().min(1),
      kind: z.enum(PLANET_KINDS),
      look: z.enum(LOOKS),
      isGone: z.boolean(),
    }),
  ),
});

const journey = z.strictObject({
  place: whole,
  system,
  planet: whole,
  countdown: whole.nullable(),
  arrived: whole,
  before: statistics,
  left: z
    .strictObject({
      planet: whole,
      ticks: whole,
      extracted: counts,
      delivered: counts,
      cargo: counts,
    })
    .nullable(),
});

const stateSchema: z.ZodType<SimulationState> = z
  .strictObject({
    tick: whole,
    seed: z.number().int(),
    map: z.enum(MAP_KINDS),
    landing: z.strictObject({ x: whole, y: whole }).nullable(),
    look: z.enum(LOOKS),
    nextId: whole,
    planets: z.strictObject({ home: planet, frozen: planet.nullable() }),
    technologies: z.array(z.enum(TECHNOLOGY_IDS)),
    research: z.strictObject({
      chosen: z.enum(TECHNOLOGY_IDS).nullable(),
      done: z.partialRecord(z.enum(TECHNOLOGY_IDS), whole),
      credit: whole,
    }),
    statistics,
    journey: journey.nullable(),
  })
  .refine(
    ({ map, landing }) => (landing !== null) === (map === 'belt'),
    'There is a landing on a belt, and only there',
  )
  .refine(({ map, planets }) => {
    const grid = gridOf(map);
    const row = seenRow(grid);
    return [planets.home, planets.frozen].every(
      (entry) =>
        !entry || (entry.seen.length === grid.height && entry.seen.every((text) => row.test(text))),
    );
  }, 'What was seen must fit the map')
  .refine(({ nextId, planets }) => {
    const ids = [planets.home, planets.frozen].flatMap(
      (entry) => entry?.buildings.map(({ id }) => id) ?? [],
    );
    return new Set(ids).size === ids.length && ids.every((id) => id < nextId);
  }, 'Building IDs must differ and stay below nextId');

const saveSchema = z.strictObject({
  version: z.literal(SAVE_VERSION),
  /** Milliseconds since 1970. */
  savedAt: whole,
  state: stateSchema,
});

export type SaveGame = z.infer<typeof saveSchema>;

export function serializeSave(state: SimulationState, savedAt: number): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt, state });
}

export class SaveError extends Error {
  readonly problem: SaveProblem;

  constructor(problem: SaveProblem, cause?: unknown) {
    super(`The save cannot be opened: ${problem}`, { cause });
    this.problem = problem;
  }
}

export function migrate(
  save: { version: number },
  target = SAVE_VERSION,
  migrations = MIGRATIONS,
): { version: number } {
  let current = save;
  while (current.version < target) {
    const step = migrations[current.version];
    if (!step) throw new Error(`No migration from version ${current.version}`);
    current = { ...step(current), version: current.version + 1 };
  }
  return current;
}

const versionSchema = z.looseObject({ version: z.number().int().positive() });

/** Reads a save of this or an earlier version. Throws a `SaveError` if that is not possible. */
export function parseSave(text: string): SaveGame {
  try {
    const save = versionSchema.parse(JSON.parse(text));
    if (save.version > SAVE_VERSION) throw new SaveError('newer_version');
    return saveSchema.parse(migrate(save));
  } catch (error) {
    throw error instanceof SaveError ? error : new SaveError('damaged', error);
  }
}
