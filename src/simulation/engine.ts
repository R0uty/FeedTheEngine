import { ENGINE_STAGES, stageBefore, type EngineStage } from '../data/engine';
import type { EngineProgress } from '../shared/hud';
import { addItems, itemEntries, type ItemId } from '../shared/items';
import type { EngineState, Statistics } from './state';

/** `undefined` once it has had all that it is fed. */
export const currentStage = (engine: Readonly<EngineState>): EngineStage | undefined =>
  stageBefore(engine.until, engine.stage);

/** How many stages were completed on this planet. */
export const completedHere = ({ stage, from }: Readonly<EngineState>): number => stage - from;

/**
 * How many more of an item the Engine takes. After its last stage it takes any number of
 * everything it ever asked for, so that the factory never stalls.
 */
export function engineRoomFor(engine: Readonly<EngineState>, item: ItemId): number {
  const stage = currentStage(engine);
  if (stage) return (stage.demand[item] ?? 0) - (engine.delivered[item] ?? 0);
  const had = ENGINE_STAGES.slice(engine.from, engine.until);
  return had.some(({ demand }) => demand[item]) ? Infinity : 0;
}

export function feedEngine(engine: EngineState, item: ItemId, statistics: Statistics): boolean {
  if (engineRoomFor(engine, item) <= 0) return false;
  if (currentStage(engine)) addItems(engine.delivered, item, 1);
  addItems(engine.totals, item, 1);
  addItems(statistics.delivered, item, 1);
  return true;
}

export function advanceEngine(engine: EngineState): void {
  const stage = currentStage(engine);
  if (!stage) return;
  const hungry = itemEntries(stage.demand).some(([item]) => engineRoomFor(engine, item) > 0);
  if (hungry) return;
  engine.stage += 1;
  engine.delivered = {};
}

export function engineProgress(
  engine: Readonly<EngineState>,
  place: number | null,
): EngineProgress {
  const { stage, from, until, delivered, totals } = engine;
  return {
    stage,
    from,
    until,
    place,
    demand: itemEntries(currentStage(engine)?.demand ?? {}).map(([item, needed]) => ({
      item,
      needed,
      delivered: delivered[item] ?? 0,
    })),
    totals: itemEntries(totals).map(([item, count]) => ({ item, count })),
  };
}
