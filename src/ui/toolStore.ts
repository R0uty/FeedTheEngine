import { create } from 'zustand';
import type { ToolModel } from '../shared/tools';

export const useToolStore = create<ToolModel>()(() => ({
  mode: 'select',
  building: null,
  problem: null,
  locked: null,
  selected: null,
  cost: [],
  deposit: null,
  corrupted: null,
  isUnsaved: false,
  isResting: false,
  isLost: false,
}));
