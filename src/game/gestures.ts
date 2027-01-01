/** Pixels that the pointer may move during a click. */
export const STEADY = 4;
/** What `MouseEvent.buttons` holds for each button that is held. */
const HELD: readonly number[] = [1, 4, 2];

/** A button may be let go where the page cannot hear it. */
export const isStillHeld = (button: number, { buttons }: MouseEvent): boolean =>
  (buttons & (HELD[button] ?? 0)) !== 0;

/** The keys that tilt the view of a ball, in radians for each millisecond. */
export const TILT_KEYS: Readonly<Record<string, number>> = { PageUp: 0.001, PageDown: -0.001 };

/** Whether a key belongs to what has the focus: a field for text, or a panel that can scroll. */
export function isForPanel({ target }: KeyboardEvent): boolean {
  if (target instanceof HTMLInputElement) return true;
  let element = target instanceof Element ? target : null;
  for (; element; element = element.parentElement)
    if (
      element.scrollHeight > element.clientHeight &&
      /auto|scroll/.test(getComputedStyle(element).overflowY)
    )
      return true;
  return false;
}

/** Whether a key is meant for the tilt. */
export const isTilt = (event: KeyboardEvent): boolean =>
  event.code in TILT_KEYS && !isForPanel(event);

const PIXELS_PER_WHEEL_LINE = 40;

/** How far a wheel was turned. Away from the player is negative. */
export const pixelsScrolled = ({ deltaMode, deltaY }: WheelEvent): number =>
  deltaMode === WheelEvent.DOM_DELTA_LINE ? deltaY * PIXELS_PER_WHEEL_LINE : deltaY;
