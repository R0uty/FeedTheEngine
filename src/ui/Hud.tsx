import type { ClockControls } from '../shared/hud';
import { useHudStore } from './hudStore';

export function Hud({ controls }: { controls: ClockControls }) {
  const tick = useHudStore((hud) => hud.tick);
  const paused = useHudStore((hud) => hud.paused);

  return (
    <header className="pointer-events-auto flex h-8 items-center gap-4 border-b border-bronze/50 bg-iron/95 px-3 text-xs text-bone">
      <h1 className="font-semibold tracking-widest uppercase">Feed The Engine</h1>
      <span className="ml-auto tabular-nums">
        Tick <output data-testid="tick">{tick}</output>
      </span>
      <button
        type="button"
        className="w-16 cursor-pointer border border-bronze px-2 py-0.5 hover:bg-bronze/40 focus-visible:outline-2 focus-visible:outline-bone"
        onClick={() => controls.togglePause()}
      >
        {paused ? 'Resume' : 'Pause'}
      </button>
    </header>
  );
}
