import { create } from 'zustand';
import { DEFAULT_SETTINGS, type Settings } from '../shared/settings';

export const useSettingsStore = create<Settings>()(() => DEFAULT_SETTINGS);
