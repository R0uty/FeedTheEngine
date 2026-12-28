/** What Insight can buy. */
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
] as const;
export type TechnologyId = (typeof TECHNOLOGY_IDS)[number];

export function isTechnologyId(id: string): id is TechnologyId {
  return (TECHNOLOGY_IDS as readonly string[]).includes(id);
}

export interface ResearchControls {
  research(technology: TechnologyId): void;
}
