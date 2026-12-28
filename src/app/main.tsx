import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createWorldView } from '../game/createWorldView';
import { Simulation } from '../simulation/simulation';
import { Hud } from '../ui/Hud';
import { useHudStore } from '../ui/hudStore';
import { GameLoop } from './gameLoop';
import './styles.css';

function requireElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element;
}

const simulation = new Simulation();
const loop = new GameLoop(simulation, (hud) => useHudStore.setState(hud));

createWorldView(requireElement('world'), simulation);
createRoot(requireElement('hud')).render(
  <StrictMode>
    <Hud controls={loop} />
  </StrictMode>,
);

document.addEventListener('visibilitychange', () => loop.setHidden(document.hidden));
loop.setHidden(document.hidden);

function onFrame(nowMs: number): void {
  loop.frame(nowMs);
  requestAnimationFrame(onFrame);
}
requestAnimationFrame(onFrame);
