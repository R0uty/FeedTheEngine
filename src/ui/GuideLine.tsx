import { guideText } from './guideText';
import { useHudStore } from './hudStore';
import { useSettingsStore } from './settingsStore';
import { useProgress } from './useProgress';

/** Names the next step. It opens nothing and stops nobody. */
export function GuideLine() {
  const shown = useSettingsStore((settings) => settings.guide);
  const step = useHudStore((hud) => hud.guide);
  const planet = useHudStore((hud) => hud.planet);
  const look = useHudStore((hud) => hud.look);
  const progress = useProgress();
  if (!shown || !step) return null;
  return (
    <p role="note" aria-label="Next step" className="speech mb-1">
      <span className="mr-1.5 text-bone/70">Next</span>
      {guideText(step, progress, planet, look)}
    </p>
  );
}
