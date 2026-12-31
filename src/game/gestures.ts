/** Pixels that the pointer may move during a click. */
export const STEADY = 4;
/** The keys that tilt the view of a ball, in radians for each millisecond. */
export const TILT_KEYS: Readonly<Record<string, number>> = { PageUp: 0.001, PageDown: -0.001 };

const PIXELS_PER_WHEEL_LINE = 40;

/** How far a wheel was turned. Away from the player is negative. */
export const pixelsScrolled = ({ deltaMode, deltaY }: WheelEvent): number =>
  deltaMode === WheelEvent.DOM_DELTA_LINE ? deltaY * PIXELS_PER_WHEEL_LINE : deltaY;
