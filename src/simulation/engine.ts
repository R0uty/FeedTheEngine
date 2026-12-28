import { ENGINE_STAGES } from '../data/engine';
import type { EngineProgress } from '../shared/hud';
import type { ItemId } from '../shared/items';
import { addItems, itemEntries, type EngineState, type Statistics } from './state';

/**
 * How many more of an item the Engine takes. After the last stage it takes any number of
 * everything it ever asked for, so that the factory never stalls.
 */
export function engineRoomFor(engine: Readonly<EngineState>, item: ItemId): number {
  const stage = ENGINE_STAGES[engine.stage];
  if (stage) return (stage.demand[item] ?? 0) - (engine.delivered[item] ?? 0);
  return ENGINE_STAGES.some(({ demand }) => demand[item]) ? Infinity : 0;
}

export function feedEngine(engine: EngineState, item: ItemId, statistics: Statistics): boolean {
  if (engineRoomFor(engine, item) <= 0) return false;
  if (ENGINE_STAGES[engine.stage]) addItems(engine.delivered, item, 1);
  addItems(engine.totals, item, 1);
  addItems(statistics.delivered, item, 1);
  return true;
}

export function advanceEngine(engine: EngineState): void {
  const stage = ENGINE_STAGES[engine.stage];
  if (!stage) return;
  const hungry = itemEntries(stage.demand).some(([item]) => engineRoomFor(engine, item) > 0);
  if (hungry) return;
  engine.stage += 1;
  engine.delivered = {};
}

export function engineProgress(engine: Readonly<EngineState>): EngineProgress {
  const { stage, delivered, totals } = engine;
  return {
    stage,
    demand: itemEntries(ENGINE_STAGES[stage]?.demand ?? {}).map(([item, needed]) => ({
      item,
      needed,
      delivered: delivered[item] ?? 0,
    })),
    totals: itemEntries(totals).map(([item, count]) => ({ item, count })),
  };
}
