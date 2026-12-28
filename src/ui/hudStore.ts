import { create } from 'zustand';
import type { HudModel } from '../shared/hud';

export const useHudStore = create<HudModel>()(() => ({ tick: 0, paused: false }));
