import { useEffect, useState } from 'react';
import type { BuildingType } from '../shared/building';

/** Which picture shows a building on its own. */
export type PictureOf = (type: BuildingType) => string;

interface Frame {
  readonly filename: string;
  readonly frame: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
}
interface Sheet {
  readonly image: string;
  readonly size: { readonly w: number; readonly h: number };
  readonly frames: readonly Frame[];
}
type Pictures = ReadonlyMap<string, { sheet: Sheet; frame: Frame['frame'] }>;

const ASSETS = `${import.meta.env.BASE_URL}assets/`;
const PIXELS_PER_REM = 16;

let loading: Promise<Pictures> | null = null;

/** Where each picture lies on the sheets of the game. Read once, when the first one is shown. */
function loadPictures(): Promise<Pictures> {
  loading ??= fetch(`${ASSETS}sprites.json`)
    .then((response) => response.json() as Promise<{ textures: Sheet[] }>)
    .then(
      ({ textures }) =>
        new Map(
          textures.flatMap((sheet) =>
            sheet.frames.map(({ filename, frame }) => [filename, { sheet, frame }] as const),
          ),
        ),
    );
  // The next picture tries again.
  loading.catch(() => (loading = null));
  return loading;
}

/**
 * One picture of the game, beside its name in words. It keeps its place while it loads, and stays
 * empty if it cannot be loaded. `size` is the side of the square it fits in, in `rem`.
 */
export function Sprite({ name, size }: { name: string; size: number }) {
  const [pictures, setPictures] = useState<Pictures | null>(null);
  useEffect(() => {
    let shown = true;
    loadPictures().then(
      (loaded) => shown && setPictures(loaded),
      () => undefined,
    );
    return () => {
      shown = false;
    };
  }, []);
  const picture = pictures?.get(name);
  const box = { width: `${size}rem`, height: `${size}rem` };
  if (!picture) return <span aria-hidden className="inline-block shrink-0" style={box} />;

  const { sheet, frame } = picture;
  // Never larger than drawn.
  const scale = Math.min(1 / PIXELS_PER_REM, size / frame.w, size / frame.h);
  const rem = (pixels: number) => `${pixels * scale}rem`;
  return (
    <span
      aria-hidden
      data-picture={name}
      className="inline-flex shrink-0 items-center justify-center"
      style={box}
    >
      <span
        style={{
          width: rem(frame.w),
          height: rem(frame.h),
          backgroundImage: `url("${ASSETS}${sheet.image}")`,
          backgroundPosition: `${rem(-frame.x)} ${rem(-frame.y)}`,
          backgroundSize: `${rem(sheet.size.w)} ${rem(sheet.size.h)}`,
        }}
      />
    </span>
  );
}
