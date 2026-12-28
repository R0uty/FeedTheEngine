import { create } from 'zustand';
import { DEFAULT_VOLUME, type Volume } from '../shared/volume';

export const useVolumeStore = create<Volume>()(() => DEFAULT_VOLUME);
