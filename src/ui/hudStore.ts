import { create } from 'zustand';
import { ENGINE_STAGES } from '../data/engine';
import type { HudModel } from '../shared/hud';

export const useHudStore = create<HudModel>()(() => ({
  tick: 0,
  paused: false,
  speed: 1,
  engine: {
    stage: 0,
    from: 0,
    until: ENGINE_STAGES.length,
    place: null,
    demand: [],
    totals: [],
  },
  journey: null,
  planet: 'home',
  look: 'cinder',
  landed: false,
  stock: [],
  rates: [],
  power: { normal: null, infernal: null },
  research: { chosen: null, done: {}, credit: 0 },
  technologies: [],
  guide: null,
  inspection: null,
  pointedField: null,
}));
