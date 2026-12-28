import type { Volume } from '../shared/volume';
import { SAMPLE_RATE, type LoopName, type ShotName } from './synth';
import type { Synthesized } from './synthWorker';

export type LoopLevels = Partial<Record<LoopName, number>>;

/** Seconds until a loop has mostly reached a new loudness. */
const GLIDE = 0.18;
/** Smaller changes cannot be heard. */
const STEP = 0.01;

interface Output {
  context: AudioContext;
  all: GainNode;
  effects: GainNode;
  ambience: GainNode;
}

/**
 * Plays the sounds of the game. Browsers allow sound only after a click or a key, so until then
 * nothing plays. Without an audio device the game stays silent. Each sound can be heard from the
 * moment the worker has computed it, well within a second.
 */
export class Sound {
  #volume: Volume;
  #output: Output | null = null;
  readonly #buffers = new Map<LoopName | ShotName, AudioBuffer>();
  readonly #loops = new Map<LoopName, { gain: GainNode; level: number }>();
  #hidden = false;

  constructor(volume: Volume) {
    this.#volume = volume;
    const start = () => {
      for (const event of ['pointerdown', 'keydown'] as const)
        removeEventListener(event, start, true);
      this.#output = open();
      if (this.#output) this.#compute();
      this.setVolume(this.#volume);
      this.setHidden(this.#hidden);
    };
    for (const event of ['pointerdown', 'keydown'] as const) addEventListener(event, start, true);
  }

  setVolume(volume: Volume): void {
    this.#volume = volume;
    if (!this.#output) return;
    const { context } = this.#output;
    for (const kind of ['all', 'effects', 'ambience'] as const)
      // Squared, as the ear hears steps in loudness.
      this.#output[kind].gain.setTargetAtTime(volume[kind] ** 2, context.currentTime, 0.02);
  }

  /** Nothing sounds while the tab is hidden, as the game stands still then. */
  setHidden(hidden: boolean): void {
    this.#hidden = hidden;
    const context = this.#output?.context;
    // Fails only when the context is closed, which never happens.
    void (hidden ? context?.suspend() : context?.resume())?.catch(() => undefined);
  }

  play(name: ShotName, loudness = 1, rate = 1): void {
    const buffer = this.#buffers.get(name);
    if (!this.#output || !buffer || this.#hidden) return;
    const { context, effects } = this.#output;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    source.connect(new GainNode(context, { gain: loudness })).connect(effects);
    source.start();
  }

  /** How loud each loop should be from now on. Those left out fall silent. */
  setLoops(levels: LoopLevels): void {
    if (!this.#output) return;
    const { context } = this.#output;
    for (const [name, level] of Object.entries(levels) as [LoopName, number][]) {
      if (level > 0 && !this.#loops.has(name)) this.#start(name);
    }
    for (const [name, loop] of this.#loops) {
      const level = levels[name] ?? 0;
      const same = Math.abs(level - loop.level) < STEP && (level > 0 || loop.level === 0);
      if (same) continue;
      loop.level = level;
      loop.gain.gain.setTargetAtTime(level, context.currentTime, GLIDE);
    }
  }

  #start(name: LoopName): void {
    const buffer = this.#buffers.get(name);
    if (!this.#output || !buffer) return;
    const { context, effects, ambience } = this.#output;
    const gain = new GainNode(context, { gain: 0 });
    const source = new AudioBufferSourceNode(context, { buffer, loop: true });
    source.connect(gain).connect(name === 'wind' ? ambience : effects);
    source.start();
    this.#loops.set(name, { gain, level: 0 });
  }

  #compute(): void {
    const worker = new Worker(new URL('./synthWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { name, samples } }: MessageEvent<Synthesized>) => {
      const buffer = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE });
      buffer.copyToChannel(samples, 0);
      this.#buffers.set(name, buffer);
    };
  }
}

function open(): Output | null {
  try {
    const context = new AudioContext();
    // Many sounds at once must not clip.
    const limiter = new DynamicsCompressorNode(context, { threshold: -14, ratio: 8 });
    limiter.connect(context.destination);
    const all = new GainNode(context, { gain: 0 });
    const effects = new GainNode(context, { gain: 0 });
    const ambience = new GainNode(context, { gain: 0 });
    all.connect(limiter);
    effects.connect(all);
    ambience.connect(all);
    return { context, all, effects, ambience };
  } catch {
    return null;
  }
}
