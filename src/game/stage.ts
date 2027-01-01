import { COLORS } from './colors';
import { Context } from './render/context';

/** A lost graphics context is mostly back in less than a second. A browser may also keep it. */
const PATIENCE_MS = 5000;

/**
 * The canvas that a planet is drawn on. The browser may take its graphics context away: then the canvas
 * is hidden, and once the context is back, everything on the GPU is made anew. If that takes long, or
 * if drawing fails, a notice tells the player. `OnGpu` is all that is made with the context.
 */
export class Stage<OnGpu extends { readonly context: Context }> {
  readonly #element: HTMLElement;
  readonly #canvas = document.createElement('canvas');
  #make: ((context: Context) => OnGpu) | null = null;
  /** Also there while it is lost, and if making everything else failed. */
  #context: Context | null = null;
  /** `null` until `open`, and while the browser has taken the graphics context away. */
  #onGpu: OnGpu | null = null;
  readonly #name: string;
  readonly #notice = document.createElement('p');
  #patience = 0;
  #isShown = false;
  /** What last went wrong, to say it only once. */
  #fault = '';
  readonly #closing = new AbortController();

  /** `advice` follows in the notice after what cannot be drawn. */
  constructor(element: HTMLElement, name: 'world' | 'planet', advice: string) {
    this.#element = element;
    this.#name = name;
    const { signal } = this.#closing;
    Object.assign(this.#canvas.style, { display: 'block', width: '100%', height: '100%' });
    this.#canvas.style.background = COLORS.iron;
    this.#canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        // Otherwise it would never come back.
        event.preventDefault();
        this.#onGpu = null;
        this.#isShown = false;
        // Some browsers show it all white now.
        this.#canvas.style.visibility = 'hidden';
        clearTimeout(this.#patience);
        this.#patience = window.setTimeout(() => element.append(this.#notice), PATIENCE_MS);
      },
      { signal },
    );
    this.#canvas.addEventListener('webglcontextrestored', () => {
      // One that was lost when the stage was closed comes back once more.
      if (signal.aborted) this.#release();
      else this.#prepare();
    });
    element.append(this.#canvas);
    this.#notice.role = 'alert';
    this.#notice.className = 'absolute inset-0 grid place-content-center p-8 text-center text-bone';
    this.#notice.textContent = `The ${name} cannot be drawn. ${advice}`;
  }

  /** Gets ready to draw. `make` puts everything on the GPU, now and whenever the context is back. */
  open(make: (context: Context) => OnGpu): void {
    this.#make = make;
    this.#prepare();
  }

  /** Nothing happens while there is nothing to draw with. */
  draw(paint: (onGpu: OnGpu) => void): void {
    const onGpu = this.#onGpu;
    // It may be lost already before the page is told.
    if (!onGpu || onGpu.context.isLost) return;
    try {
      paint(onGpu);
      this.#isShown = true;
      this.#fault = '';
      this.#notice.remove();
    } catch (error) {
      if (!onGpu.context.isLost) this.fail(error);
    }
  }

  /** Whether the canvas shows what was drawn last. */
  get isShown(): boolean {
    return this.#isShown && !this.#context?.isLost;
  }

  /** Makes the canvas so large, in its own pixels. */
  resize({ width, height }: { width: number; height: number }): void {
    // Setting it, even to what it is, empties the canvas.
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
  }

  /** The page goes on without its picture. May be called in every frame. */
  fail(error: unknown): void {
    const fault = String(error);
    if (fault !== this.#fault) console.error(`Could not draw the ${this.#name}.`, error);
    this.#fault = fault;
    this.#isShown = false;
    if (!this.#notice.isConnected) this.#element.append(this.#notice);
  }

  close(): void {
    this.#closing.abort();
    clearTimeout(this.#patience);
    this.#release();
    this.#onGpu = null;
    this.#canvas.remove();
    this.#notice.remove();
  }

  /** Browsers allow only a few contexts, and take their time to notice that one is not needed. */
  #release(): void {
    this.#context?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  #prepare(): void {
    if (!this.#make) return;
    let context: Context | null = null;
    try {
      context = this.#context = new Context(this.#canvas);
      this.#onGpu = this.#make(context);
      clearTimeout(this.#patience);
      this.#notice.remove();
      this.#canvas.style.visibility = '';
    } catch (error) {
      // Lost once more in between, it will be back once more.
      if (!context?.isLost) this.fail(error);
    }
  }
}
