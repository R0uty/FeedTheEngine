import { BUILD_KEYS, BUILDABLE_TYPES } from '../shared/building';
import { BallCamera } from './ballCamera';
import type { WorldEye } from './camera';
import { isForPanel, isStillHeld, isTilt, pixelsScrolled, STEADY, TILT_KEYS } from './gestures';
import { altitudeAt, type Point } from './render/projection';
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

/** A ball that follows the pointer. */
interface Turn {
  readonly button: number;
  readonly from: Point;
  /** Where a click leads. `null` in the sky, and if the press caught a ball that was spinning. */
  readonly ground: Point | null;
  /** Up to where the ground has followed. */
  last: Point;
  /** Whether it is no click any more. */
  isDrag: boolean;
}

/** Mouse and keyboard, translated into camera movement and tool actions. */
export class WorldInput {
  readonly #element: HTMLElement;
  readonly #camera: WorldEye;
  /** The same camera, if the planet is seen as a ball. */
  readonly #ball: BallCamera | null;
  readonly #tools: Tools;
  readonly #togglePause: () => void;
  readonly #speed: () => number;
  readonly #switchPlanet: () => void;
  readonly #goHome: () => void;
  readonly #held = new Set<string>();
  /** Of a flat map. */
  #panning = false;
  #turn: Turn | null = null;
  /** Whether a press of this row of clicks led to another place. */
  #hasGone = false;
  /** Pointer position on the element, or `null` when it is elsewhere, such as over the HUD. */
  #pointer: Point | null = null;

  constructor(
    element: HTMLElement,
    camera: WorldEye,
    tools: Tools,
    togglePause: () => void,
    onPointer: () => void,
    /** How fast keys move the camera. 1 is normal. */
    speed: () => number,
    switchPlanet: () => void,
    /** Leads the view back to the Engine. */
    goHome: () => void,
    /** Ends it. */
    signal: AbortSignal,
  ) {
    this.#switchPlanet = switchPlanet;
    this.#goHome = goHome;
    this.#speed = speed;
    this.#element = element;
    this.#camera = camera;
    const ball = camera instanceof BallCamera ? camera : null;
    this.#ball = ball;
    this.#tools = tools;
    this.#togglePause = togglePause;

    // Moves and releases are followed on the window, so a drag may leave the world and end anywhere.
    let dragging = false;
    let last = { x: 0, y: 0 };
    const isOver = ({ target }: MouseEvent) => target instanceof Node && element.contains(target);
    const track = (event: MouseEvent) => {
      const isHeld = dragging || this.#panning || this.#turn !== null;
      this.#pointer = isOver(event) || isHeld ? this.#pointOf(event) : null;
      onPointer();
    };
    // Without a word of the button, for example when another window took the pointer.
    const letGo = () => {
      if (this.#turn) ball?.stop();
      this.#turn = null;
      dragging = false;
      tools.abortDrag();
    };

    element.addEventListener(
      'mousedown',
      (event) => {
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const isCaught = ball?.stop() ?? false;
        track(event);
        // Something else lies there by now, so the rest of a double or triple click means nothing.
        if (event.detail <= 1) this.#hasGone = false;
        if (event.button === LEFT) {
          if (this.#hasGone) return;
          if (ball?.isAfar) return this.#beginTurn(ball, event, isCaught);
          dragging = true;
          tools.press();
        } else if (event.button === MIDDLE) {
          if (ball) return this.#beginTurn(ball, event, isCaught);
          this.#panning = true;
          last = { x: event.clientX, y: event.clientY };
        } else if (event.button === RIGHT) tools.cancel();
      },
      { signal },
    );
    window.addEventListener(
      'mousemove',
      (event) => {
        if (this.#panning) camera.pan(last.x - event.clientX, last.y - event.clientY);
        last = { x: event.clientX, y: event.clientY };
        const held = this.#turn?.button ?? (dragging ? LEFT : null);
        if (ball && held !== null && !isStillHeld(held, event)) letGo();
        track(event);
        const turn = this.#turn;
        const at = this.#pointer;
        if (turn && at && Math.hypot(at.x - turn.from.x, at.y - turn.from.y) > STEADY)
          turn.isDrag = true;
      },
      { signal },
    );
    window.addEventListener(
      'mouseup',
      (event) => {
        track(event);
        if (event.button === LEFT && dragging) {
          dragging = false;
          tools.release();
        } else if (ball && event.button === this.#turn?.button)
          this.#endTurn(ball, this.#turn, isOver(event));
        else if (event.button === MIDDLE) this.#panning = false;
        track(event);
      },
      { signal },
    );
    document.documentElement.addEventListener(
      'mouseleave',
      () => {
        if (dragging || this.#panning || this.#turn) return;
        this.#pointer = null;
        onPointer();
      },
      { signal },
    );
    element.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    element.addEventListener('wheel', (event) => this.#onWheel(event), { passive: false, signal });
    window.addEventListener('keydown', (event) => this.#onKeyDown(event), { signal });
    window.addEventListener('keyup', (event) => this.#held.delete(event.code), { signal });
    window.addEventListener(
      'blur',
      () => {
        this.#panning = false;
        this.#held.clear();
        letGo();
      },
      { signal },
    );
  }

  /** For the tools. They rest while the ball is spun, however close it comes meanwhile. */
  get pointer(): Readonly<Point> | null {
    return this.#turn?.button === LEFT ? null : this.#pointer;
  }

  /** Moves the camera while its keys are held, and the ball with the pointer. */
  update(elapsedMs: number): void {
    this.#pan(elapsedMs);
    if (!this.#ball) return;
    for (const code of this.#held)
      this.#ball.tiltBy((TILT_KEYS[code] ?? 0) * Math.min(elapsedMs, 100));
    this.#follow(this.#ball);
  }

  #pointOf(event: MouseEvent): Point {
    const bounds = this.#element.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  #beginTurn(ball: BallCamera, event: MouseEvent, isCaught: boolean): void {
    if (this.#turn) return;
    const from = this.#pointOf(event);
    const ground = isCaught ? null : ball.onBelt(from.x, from.y);
    this.#turn = { button: event.button, from, ground, last: from, isDrag: false };
  }

  /** Once in each frame, also when the pointer rests, and once more at the end. */
  #follow(ball: BallCamera): void {
    const turn = this.#turn;
    if (!turn?.isDrag || !this.#pointer) return;
    ball.spin(turn.last, this.#pointer);
    turn.last = this.#pointer;
  }

  /** A click from afar leads to what was pressed. */
  #endTurn(ball: BallCamera, { button, ground, isDrag }: Turn, isOver: boolean): void {
    this.#follow(ball);
    this.#turn = null;
    if (isDrag || button !== LEFT || !isOver || !ground || !ball.isAfar) return;
    ball.goTo(ground.x, ground.y, altitudeAt(1, ball.view.height));
    this.#hasGone = true;
  }

  #pan(elapsedMs: number): void {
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
    const { x, y } = this.#pointOf(event);
    this.#camera.scroll(pixelsScrolled(event), x, y);
  }

  #onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLInputElement) return;
    if (event.code in PAN_KEYS || (this.#ball && isTilt(event))) {
      event.preventDefault();
      this.#held.add(event.code);
      return;
    }
    if (event.code === 'Home' && this.#ball && !isForPanel(event)) {
      event.preventDefault();
      // The planet does not follow the pointer from there.
      this.#turn = null;
      this.#goHome();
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
