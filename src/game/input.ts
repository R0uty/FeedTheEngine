import { BUILD_KEYS, BUILDABLE_TYPES } from '../shared/building';
import type { WorldCamera } from './camera';
import type { Tools } from './tools';

const PAN_KEYS: Readonly<Record<string, readonly [number, number]>> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const PAN_PIXELS_PER_SECOND = 1100;
const LEFT = 0;
const MIDDLE = 1;
const RIGHT = 2;

/** Wheel movement that makes one zoom step. A mouse notch is more; trackpads send many small ones. */
const WHEEL_STEP = 50;
const PIXELS_PER_WHEEL_LINE = 40;

/** Mouse and keyboard, translated into camera movement and tool actions. */
export class WorldInput {
  readonly #element: HTMLElement;
  readonly #camera: WorldCamera;
  readonly #tools: Tools;
  readonly #togglePause: () => void;
  readonly #speed: () => number;
  readonly #switchPlanet: () => void;
  readonly #held = new Set<string>();
  #panning = false;
  #wheel = 0;
  /** Pointer position on the element, or `null` when it is elsewhere, such as over the HUD. */
  #pointer: { x: number; y: number } | null = null;

  constructor(
    element: HTMLElement,
    camera: WorldCamera,
    tools: Tools,
    togglePause: () => void,
    onPointer: () => void,
    /** How fast keys move the camera. 1 is normal. */
    speed: () => number,
    switchPlanet: () => void,
  ) {
    this.#switchPlanet = switchPlanet;
    this.#speed = speed;
    this.#element = element;
    this.#camera = camera;
    this.#tools = tools;
    this.#togglePause = togglePause;

    // Moves and releases are followed on the window, so a drag may leave the world and end anywhere.
    let dragging = false;
    let last = { x: 0, y: 0 };
    const track = (event: MouseEvent) => {
      const over = event.target instanceof Node && element.contains(event.target);
      const bounds = element.getBoundingClientRect();
      this.#pointer =
        over || dragging || this.#panning
          ? { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
          : null;
      onPointer();
    };

    element.addEventListener('mousedown', (event) => {
      event.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      track(event);
      if (event.button === LEFT) {
        dragging = true;
        tools.press();
      } else if (event.button === MIDDLE) {
        this.#panning = true;
        last = { x: event.clientX, y: event.clientY };
      } else if (event.button === RIGHT) tools.cancel();
    });
    window.addEventListener('mousemove', (event) => {
      if (this.#panning) camera.pan(last.x - event.clientX, last.y - event.clientY);
      last = { x: event.clientX, y: event.clientY };
      track(event);
    });
    window.addEventListener('mouseup', (event) => {
      track(event);
      if (event.button === LEFT && dragging) {
        dragging = false;
        tools.release();
      } else if (event.button === MIDDLE) this.#panning = false;
      track(event);
    });
    document.documentElement.addEventListener('mouseleave', () => {
      if (dragging || this.#panning) return;
      this.#pointer = null;
      onPointer();
    });
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    element.addEventListener('wheel', (event) => this.#onWheel(event), { passive: false });
    window.addEventListener('keydown', (event) => this.#onKeyDown(event));
    window.addEventListener('keyup', (event) => this.#held.delete(event.code));
    window.addEventListener('blur', () => {
      dragging = false;
      this.#panning = false;
      this.#held.clear();
      tools.abortDrag();
    });
  }

  get pointer(): Readonly<{ x: number; y: number }> | null {
    return this.#pointer;
  }

  /** Moves the camera while pan keys are held. */
  update(elapsedMs: number): void {
    let dx = 0;
    let dy = 0;
    for (const code of this.#held) {
      dx += PAN_KEYS[code]?.[0] ?? 0;
      dy += PAN_KEYS[code]?.[1] ?? 0;
    }
    if (dx === 0 && dy === 0) return;
    const distance = (PAN_PIXELS_PER_SECOND * this.#speed() * Math.min(elapsedMs, 100)) / 1000;
    this.#camera.pan(Math.sign(dx) * distance, Math.sign(dy) * distance);
  }

  #onWheel(event: WheelEvent): void {
    event.preventDefault();
    const delta =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? event.deltaY * PIXELS_PER_WHEEL_LINE
        : event.deltaY;
    if (Math.sign(delta) !== Math.sign(this.#wheel)) this.#wheel = 0;
    this.#wheel += delta;
    if (Math.abs(this.#wheel) < WHEEL_STEP) return;
    const bounds = this.#element.getBoundingClientRect();
    this.#camera.zoomBy(
      this.#wheel < 0 ? 1 : -1,
      event.clientX - bounds.left,
      event.clientY - bounds.top,
    );
    this.#wheel = 0;
  }

  #onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLInputElement) return;
    if (event.code in PAN_KEYS) {
      event.preventDefault();
      this.#held.add(event.code);
      return;
    }
    if (event.repeat) return;

    // The place on the keyboard counts, not what the key types: `Digit1` or `KeyE`.
    const key = event.code.replace(/^(Digit|Key)/, '');
    const building = BUILDABLE_TYPES[(BUILD_KEYS as readonly string[]).indexOf(key)];
    if (building) this.#tools.chooseBuilding(building);
    else if (event.code === 'KeyR') this.#tools.rotate(event.shiftKey ? -1 : 1);
    else if (event.code === 'KeyX') this.#tools.toggleDemolish();
    else if (event.code === 'KeyM') this.#switchPlanet();
    else if (event.code === 'KeyQ') this.#tools.pick();
    else if (event.code === 'Escape') this.#tools.cancel();
    // On a focused button, Space presses that button instead.
    else if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      this.#togglePause();
    }
  }
}
