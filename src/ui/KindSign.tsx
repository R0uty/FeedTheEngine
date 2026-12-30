import type { PlanetKind } from '../shared/planet';

/** Stands beside the name of the kind. By default no higher than its line, though it is drawn larger. */
export const KindSign = ({ kind, size = '-my-1 size-6' }: { kind: PlanetKind; size?: string }) => (
  <img src={`/assets/kind-${kind}.webp`} alt="" draggable={false} className={`${size} shrink-0`} />
);
