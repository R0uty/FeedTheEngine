/**
 * Games from before there were journeys are linked: one Engine is fed all stages, and barges link its
 * planet with a second one. In a journey, each planet has an Engine of its own for some of the stages.
 */
export const RULE_SETS = ['linked', 'journey'] as const;
export type RuleSet = (typeof RULE_SETS)[number];
