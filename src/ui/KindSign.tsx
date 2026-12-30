import type { PlanetKind } from '../shared/planet';

/** On a square of 16, in the colour of the text beside it. */
const PATHS: Readonly<Record<PlanetKind, string>> = {
  ordinary: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3z',
  rich: 'M5 7.5 8 3l3 4.5zM2 13l3-4.5L8 13zM8 13l3-4.5 3 4.5z',
  crystal: 'M8 1.5 11.5 6 8 14.5 4.5 6zM4.5 6h7',
  burial: 'M4 14V6a4 4 0 0 1 8 0v8zM2.5 14h11',
  quiet: 'M2 4.5h12M4 8h8M6 11.5h4',
  scarred: 'M6 2 2.5 14M10 2 6.5 14M13.5 2 10 14',
};

/** Stands beside the name of the kind. */
export const KindSign = ({ kind }: { kind: PlanetKind }) => (
  <svg
    aria-hidden
    viewBox="0 0 16 16"
    className="size-4 shrink-0 fill-none stroke-current"
    strokeWidth="1.5"
    strokeLinejoin="round"
  >
    <path d={PATHS[kind]} />
  </svg>
);
