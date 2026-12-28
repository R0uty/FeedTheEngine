import { create } from 'zustand';
import type { SavesModel } from '../shared/savesModel';

export const useSavesStore = create<SavesModel>()(() => ({
  saves: [],
  notice: null,
  enabled: false,
}));
