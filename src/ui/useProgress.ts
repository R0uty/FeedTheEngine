import { useHudStore } from './hudStore';
import type { Progress } from '../data/progression';

/** What decides which buildings and recipes are open. */
export function useProgress(): Progress {
  const stage = useHudStore((hud) => hud.engine.stage);
  const place = useHudStore((hud) => hud.engine.place);
  const technologies = useHudStore((hud) => hud.technologies);
  return { stage, technologies, place };
}
