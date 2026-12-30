/** What a Research Lab can find out. */
export const TECHNOLOGY_IDS = [
  'storage',
  'cast_cogs',
  'sharper_drills',
  'hotter_fires',
  'tighter_gears',
  'slow_burning',
  'swifter_rites',
  'long_vigil',
  'containment_order',
  'rationing',
  'deeper_holds',
  'banked_embers',
  'deeper_seams',
  'last_scrapings',
  'wider_gate',
  'seasoned_iron',
] as const;
export type TechnologyId = (typeof TECHNOLOGY_IDS)[number];

export function isTechnologyId(id: string): id is TechnologyId {
  return (TECHNOLOGY_IDS as readonly string[]).includes(id);
}

/** The lines of the tech tree, in the order they are shown. */
export const BRANCHES = [
  'mining',
  'foundry',
  'power',
  'logistics',
  'souls',
  'containment',
] as const;
export type Branch = (typeof BRANCHES)[number];

/** What the player decided about research, and how far it is. */
export interface ResearchModel {
  /** What all Research Labs work on. */
  readonly chosen: TechnologyId | null;
  /** Sets of records used so far, for technologies that are begun but not known. */
  readonly done: Readonly<Partial<Record<TechnologyId, number>>>;
  /** Sets that need no records any more, as an earlier game paid for them. */
  readonly credit: number;
}

export type LabStatus =
  | 'working'
  /** Works, but slowly. */
  | 'low_power'
  | 'no_power'
  /** On a frozen planet, and no Heater warms it. */
  | 'frozen'
  /** The player has not chosen a technology. */
  | 'no_technology'
  /** Some of the records are not there. */
  | 'no_records'
  /** Other Labs work on all that is left. */
  | 'nothing_left'
  | 'disabled';

export interface ResearchControls {
  /** All Labs work on it from now on. What was found out about others stays. */
  research(technology: TechnologyId): void;
}
