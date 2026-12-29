import { create } from 'zustand';
import type { HudModel } from '../shared/hud';

export const useHudStore = create<HudModel>()(() => ({
  tick: 0,
  paused: false,
  speed: 1,
  engine: { stage: 0, demand: [], totals: [] },
  planet: 'home',
  look: 'cinder',
  landed: false,
  stock: [],
  rates: [],
  power: { normal: null, infernal: null },
  insight: 0,
  technologies: [],
  guide: null,
  inspection: null,
}));
