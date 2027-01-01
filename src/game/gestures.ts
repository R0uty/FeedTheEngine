/** Pixels that the pointer may move during a click. */
export const STEADY = 4;
/** What `MouseEvent.buttons` holds for each button that is held. */
const HELD: readonly number[] = [1, 4, 2];

/** A button may be let go where the page cannot hear it. */
export const isStillHeld = (button: number, { buttons }: MouseEvent): boolean =>
  (buttons & (HELD[button] ?? 0)) !== 0;

/** The keys that tilt the view of a ball, in radians for each millisecond. */
export const TILT_KEYS: Readonly<Record<string, number>> = { PageUp: 0.001, PageDown: -0.001 };

/** Whether a key is meant for the tilt, and not for a panel with the focus that can scroll. */
export function isTilt({ code, target }: KeyboardEvent): boolean {
  if (!(code in TILT_KEYS) || target instanceof HTMLInputElement) return false;
  let element = target instanceof Element ? target : null;
  for (; element; element = element.parentElement)
    if (
      element.scrollHeight > element.clientHeight &&
      /auto|scroll/.test(getComputedStyle(element).overflowY)
    )
      return false;
  return true;
}

const PIXELS_PER_WHEEL_LINE = 40;

/** How far a wheel was turned. Away from the player is negative. */
export const pixelsScrolled = ({ deltaMode, deltaY }: WheelEvent): number =>
  deltaMode === WheelEvent.DOM_DELTA_LINE ? deltaY * PIXELS_PER_WHEEL_LINE : deltaY;
