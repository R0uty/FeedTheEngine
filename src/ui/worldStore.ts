import { create } from 'zustand';

/** What the player is told about the picture of the world. */
export const useWorldStore = create<{ arePicturesMissing: boolean; isBall: boolean }>()(() => ({
  arePicturesMissing: false,
  isBall: false,
}));
