import { create } from 'zustand';
import type { HudModel } from '../shared/hud';

export const useHudStore = create<HudModel>()(() => ({
  tick: 0,
  paused: false,
  speed: 1,
  engine: { stage: 0, demand: [], totals: [] },
  stock: [],
  rates: [],
  power: null,
  inspection: null,
}));
