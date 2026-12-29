// All sounds of the game, computed as samples. Nothing here needs a browser, so tests can check them.

/** Enough for machinery, and half the work of 44100. */
export const SAMPLE_RATE = 22050;

export const LOOPS = [
  'wind',
  'drill',
  'fire',
  'gears',
  'arc',
  'turbine',
  'bore',
  'press',
  'rotor',
  'maw',
  'maul',
  'heater',
  'engine-0',
  'engine-1',
  'engine-2',
  'engine-3',
  'engine-4',
  'engine-5',
  'engine-6',
  'engine-7',
  'engine-8',
  'engine-9',
  'engine-10',
  'engine-11',
  'engine-12',
  'engine-13',
  'engine-14',
  'engine-15',
] as const;
export type LoopName = (typeof LOOPS)[number];

export const SHOTS = ['place', 'demolish', 'refuse', 'stage', 'rupture'] as const;
export type ShotName = (typeof SHOTS)[number];

const TAU = 2 * Math.PI;

const silence = (seconds: number) => new Float32Array(Math.round(seconds * SAMPLE_RATE));

function each(samples: Float32Array, at: (t: number, i: number) => number): Float32Array {
  for (let i = 0; i < samples.length; i++) samples[i] = at(i / SAMPLE_RATE, i);
  return samples;
}

/** Hiss, the same every time. */
function hiss(seconds: number, seed: number): Float32Array {
  let state = seed;
  return each(silence(seconds), () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  });
}

/** Keeps what lies below a frequency. Goes round twice, so that the end leads into the start. */
function below(samples: Float32Array, hertz: number): Float32Array {
  const share = 1 - Math.exp((-TAU * hertz) / SAMPLE_RATE);
  const result = new Float32Array(samples.length);
  let level = 0;
  for (let round = 0; round < 2; round++)
    for (let i = 0; i < samples.length; i++) {
      level += ((samples[i] ?? 0) - level) * share;
      result[i] = level;
    }
  return result;
}

function above(samples: Float32Array, hertz: number): Float32Array {
  const low = below(samples, hertz);
  return samples.map((value, i) => value - (low[i] ?? 0));
}

const band = (samples: Float32Array, from: number, to: number) => below(above(samples, from), to);

function scaled(samples: Float32Array, peak = 0.9): Float32Array {
  const most = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 1e-9);
  return samples.map((value) => (value / most) * peak);
}

/** Sounds together, each with its share. All have the same length. */
function together(...parts: (readonly [share: number, samples: Float32Array])[]): Float32Array {
  const [first] = parts;
  if (!first) return silence(0);
  return each(new Float32Array(first[1].length), (_, i) =>
    parts.reduce((sum, [share, samples]) => sum + share * (samples[i] ?? 0), 0),
  );
}

/** A tone with overtones. Whole cycles per loop, or the start would click. */
function tone(seconds: number, hertz: number, overtones: readonly number[]): Float32Array {
  const pitch = Math.round(hertz * seconds) / seconds;
  return each(silence(seconds), (t) =>
    overtones.reduce((sum, share, n) => sum + share * Math.sin(TAU * pitch * (n + 1) * t), 0),
  );
}

/** Adds a struck piece of metal at a time. What rings beyond the end goes on at the start. */
function strike(
  into: Float32Array,
  at: number,
  pitch: number,
  loud: number,
  fade: number,
  ratios: readonly number[] = [1, 2.76, 5.4],
): void {
  const start = Math.round(at * SAMPLE_RATE);
  const length = Math.min(Math.round(fade * 7 * SAMPLE_RATE), into.length);
  for (let i = 0; i < length; i++) {
    const t = i / SAMPLE_RATE;
    let value = 0;
    ratios.forEach((ratio, n) => {
      value += (Math.sin(TAU * pitch * ratio * t) * Math.exp((-t * (1 + n)) / fade)) / (n + 1);
    });
    const place = (start + i) % into.length;
    into[place] = (into[place] ?? 0) + value * loud * Math.min(t * 900, 1);
  }
}

/** A heartbeat of iron: slow and faint when cold, faster and with more voices at each stage. */
function engine(stage: number): Float32Array {
  const seconds = 6;
  // From one in three seconds to almost two a second.
  const beats = 2 + stage;
  const pulse = silence(seconds);
  for (let i = 0; i < beats; i++) {
    const at = (i * seconds) / beats;
    strike(pulse, at, 41 + stage * 3, 1, 0.13, [1, 1.5]);
    strike(pulse, at + 0.24, 36 + stage * 3, 0.6, 0.16, [1, 1.5]);
    if (stage >= 2) strike(pulse, at + 0.02, 190 + stage * 22, 0.05 * stage, 0.12);
  }
  const drone = tone(seconds, 55, [1, 0.4, stage * 0.12, stage * 0.08, stage * 0.05]);
  const fifth = tone(seconds, 82.5, [1, 0.5, 0.2]);
  const furnace = band(hiss(seconds, 77), 40, 260 + stage * 130);
  return scaled(
    together(
      [1, pulse],
      [0.05 + stage * 0.035, drone],
      [stage >= 3 ? 0.07 * (stage - 2) : 0, fifth],
      [stage * 0.32, furnace],
      // The Crystal sings.
      [stage >= 5 ? 0.02 * Math.min(stage - 4, 2) : 0, tone(seconds, 660, [1, 0, 0.35])],
      // Below it, two low voices that do not quite agree.
      [stage >= 7 ? 0.03 * (stage - 6) : 0, tone(seconds, 110, [1, 0.3, 0.2])],
      [stage >= 7 ? 0.03 * (stage - 6) : 0, tone(seconds, 110.7, [1, 0.3, 0.2])],
    ),
  );
}

function loop(name: LoopName): Float32Array {
  switch (name) {
    case 'wind': {
      const [low, high] = [band(hiss(10, 5), 60, 260), band(hiss(10, 6), 300, 700)];
      return scaled(
        each(silence(10), (t, i) => {
          const gust = 0.6 + 0.3 * Math.sin((TAU * t) / 10) + 0.1 * Math.sin((TAU * 3 * t) / 10);
          return (low[i] ?? 0) * gust + (high[i] ?? 0) * gust ** 3 * 0.6;
        }),
      );
    }
    case 'drill': {
      const grit = band(hiss(3, 11), 250, 1300);
      const grind = each(silence(3), (t, i) => {
        // Three teeth bite, two rounds per second.
        const bite = Math.abs(Math.sin(Math.PI * 6 * t)) ** 3;
        return (grit[i] ?? 0) * (0.25 + bite);
      });
      return scaled(together([1, grind], [0.09, tone(3, 48, [1, 0.6, 0.45, 0.3])]));
    }
    case 'fire': {
      const roar = band(hiss(5, 21), 50, 420);
      const crackle = silence(5);
      const when = hiss(1, 23);
      for (let i = 0; i < 26; i++)
        strike(
          crackle,
          (((when[i] ?? 0) + 1) / 2) * 5,
          700 + ((when[i + 50] ?? 0) + 1) * 900,
          0.16 * Math.abs(when[i + 100] ?? 0),
          0.006,
        );
      return scaled(together([1, roar], [1, crackle]));
    }
    case 'heater': {
      // A deep draught through a grate, and iron that ticks as it gets warm.
      const draught = band(hiss(4, 121), 40, 300);
      const ticking = silence(4);
      [0.3, 1.1, 1.35, 2.6, 3.4].forEach((at, i) =>
        strike(ticking, at, 1900 + i * 170, 0.14, 0.018, [1, 1.7]),
      );
      return scaled(together([1, draught], [1, ticking], [0.05, tone(4, 62, [1, 0.5])]));
    }
    case 'gears': {
      const clank = silence(2);
      for (let i = 0; i < 8; i++) strike(clank, i / 4, i % 2 ? 610 : 480, i % 4 ? 0.4 : 0.8, 0.05);
      strike(clank, 1.5, 95, 1.2, 0.09, [1, 1.6]);
      return scaled(together([1, clank], [0.5, band(hiss(2, 31), 300, 900)]));
    }
    case 'arc': {
      const spit = above(hiss(4, 41), 1500);
      const flicker = below(hiss(4, 42), 9);
      const strongest = flicker.reduce((most, value) => Math.max(most, value), 1e-9);
      const sparks = each(silence(4), (_, i) => {
        const burst = Math.max((flicker[i] ?? 0) / strongest, 0) ** 2;
        return (spit[i] ?? 0) * burst;
      });
      const hum = tone(4, 100, [0.5, 1, 0.3, 0.55, 0.12, 0.3, 0.05, 0.16]);
      return scaled(together([0.5, hum], [0.45, sparks]));
    }
    case 'turbine': {
      const air = band(hiss(3, 51), 200, 800);
      const spin = each(silence(3), (t, i) => (air[i] ?? 0) * (0.7 + 0.3 * Math.sin(TAU * 8 * t)));
      return scaled(together([1, spin], [0.12, tone(3, 74, [1, 0.5, 0.35, 0.1, 0.12])]));
    }
    case 'bore': {
      const stone = band(hiss(4, 71), 70, 420);
      const grind = each(silence(4), (t, i) => {
        // Four teeth, one slow round per second.
        const bite = Math.abs(Math.sin(Math.PI * 4 * t)) ** 2;
        return (stone[i] ?? 0) * (0.35 + bite);
      });
      const ringing = silence(4);
      for (let i = 0; i < 4; i++) strike(ringing, i, 1240, 0.12, 0.12, [1, 1.51, 2.3]);
      return scaled(together([1, grind], [0.14, tone(4, 34, [1, 0.7, 0.5, 0.2])], [0.5, ringing]));
    }
    case 'press': {
      // The lid comes down once in a while, and what is under it breathes out.
      const breath = band(hiss(4, 81), 150, 600);
      const sigh = each(silence(4), (t, i) => (breath[i] ?? 0) * Math.sin((Math.PI * t) / 2) ** 4);
      const lid = silence(4);
      for (const at of [0, 2]) strike(lid, at, 62, 1, 0.14, [1, 1.5, 2.3]);
      return scaled(together([1, sigh], [0.9, lid], [0.08, tone(4, 58, [1, 0.5, 0.2])]));
    }
    case 'rotor': {
      const air = band(hiss(3, 91), 60, 300);
      const spin = each(silence(3), (t, i) => (air[i] ?? 0) * (0.6 + 0.4 * Math.sin(TAU * 3 * t)));
      // A tone and its neighbour beat against each other.
      const drone = together([1, tone(3, 41, [1, 0.6, 0.4, 0.3])], [0.8, tone(3, 43, [1, 0.6])]);
      return scaled(together([1, spin], [0.16, drone]));
    }
    case 'maw': {
      // It gapes twice in two seconds, and its teeth meet.
      const [throat, gravel] = [band(hiss(4, 101), 40, 240), band(hiss(4, 102), 200, 900)];
      const chew = each(silence(4), (t, i) => {
        const open = Math.sin(Math.PI * t) ** 2;
        return (throat[i] ?? 0) * (0.3 + open) + (gravel[i] ?? 0) * (1 - open) ** 3 * 0.7;
      });
      const teeth = silence(4);
      for (let i = 0; i < 4; i++) strike(teeth, i, 88, 0.8, 0.09, [1, 1.42, 3.1]);
      // The growl trembles.
      const growl = tone(4, 37, [1, 0.8, 0.5, 0.35, 0.2]);
      const trembling = each(
        silence(4),
        (t, i) => (growl[i] ?? 0) * (0.7 + Math.sin(TAU * 11 * t) * 0.3),
      );
      return scaled(together([1, chew], [0.35, teeth], [0.14, trembling]));
    }
    case 'maul': {
      // One blow a second, and chains that settle after it.
      const blows = silence(4);
      for (let i = 0; i < 4; i++) {
        strike(blows, i, 52, 1.4, 0.16, [1, 1.5, 2.2]);
        strike(blows, i + 0.01, 310, 0.3, 0.09, [1, 1.7, 2.9]);
        strike(blows, i + 0.22, 940, 0.07, 0.05);
        strike(blows, i + 0.31, 1130, 0.05, 0.05);
      }
      const furnace = band(hiss(4, 111), 50, 380);
      return scaled(together([1, blows], [0.8, furnace], [0.09, tone(4, 44, [1, 0.6, 0.4])]));
    }
    default:
      return engine(Number(name.replace('engine-', '')));
  }
}

/** Seconds of the shots that take longer than a click. */
const LENGTHS: Partial<Record<ShotName, number>> = { stage: 4, rupture: 3 };

function shot(name: ShotName): Float32Array {
  const seconds = LENGTHS[name] ?? 0.6;
  const samples = silence(seconds);
  const dust = below(hiss(seconds, 61), 900);
  const add = (at: (t: number, i: number) => number) => {
    for (let i = 0; i < samples.length; i++)
      samples[i] = (samples[i] ?? 0) + at(i / SAMPLE_RATE, i);
  };
  switch (name) {
    case 'place':
      strike(samples, 0, 105, 1, 0.05, [1, 1.7]);
      strike(samples, 0.012, 520, 0.3, 0.06);
      add((t, i) => (dust[i] ?? 0) * 2 * Math.exp(-t * 34));
      break;
    case 'demolish':
      strike(samples, 0, 78, 0.8, 0.06, [1, 1.7]);
      strike(samples, 0.05, 330, 0.25, 0.05);
      strike(samples, 0.12, 410, 0.18, 0.045);
      strike(samples, 0.2, 290, 0.12, 0.04);
      add((t, i) => (dust[i] ?? 0) * 4 * Math.exp(-t * 12));
      break;
    case 'refuse':
      strike(samples, 0, 150, 1, 0.045, [1, 1.05, 2.1]);
      strike(samples, 0.12, 118, 1, 0.055, [1, 1.05, 2.1]);
      break;
    case 'stage': {
      // The iron groans, the fire comes up, and a great bell answers.
      add((t, i) => {
        const swell = Math.min(t / 0.9, 1) * Math.exp(-Math.max(t - 0.9, 0) * 1.5);
        const groan =
          Math.sin(TAU * (34 * t + 9 * t * t)) + 0.5 * Math.sin(TAU * (51 * t + 13 * t * t));
        return swell * (groan * 0.5 + (dust[i] ?? 0) * 1.6);
      });
      const bell = silence(seconds);
      strike(bell, 0.85, 98, 1, 0.55, [1, 2, 2.4, 3, 4.5]);
      add((_, i) => bell[i] ?? 0);
      break;
    }
    case 'rupture': {
      // The ground gives way at once, sinks, and what is left of it rains down.
      const rubble = band(hiss(seconds, 131), 90, 700);
      add((t, i) => {
        const blow = Math.min(t * 200, 1) * Math.exp(-t * 2.2);
        const sinking = Math.sin(TAU * (58 * t - 9 * t * t)) + 0.6 * Math.sin(TAU * 31 * t);
        return blow * (sinking * 0.8 + (dust[i] ?? 0) * 3.4);
      });
      add((t, i) => (rubble[i] ?? 0) * 0.7 * Math.min(t / 0.4, 1) * Math.exp(-t * 1.6));
      strike(samples, 0, 47, 1, 0.3, [1, 1.5, 2.2]);
    }
  }
  // To silence at the very end.
  const fade = 0.15 * SAMPLE_RATE;
  return scaled(samples.map((value, i) => value * Math.min((samples.length - 1 - i) / fade, 1)));
}

const isShot = (name: LoopName | ShotName): name is ShotName =>
  (SHOTS as readonly string[]).includes(name);

export const synthesize = (name: LoopName | ShotName): Float32Array =>
  isShot(name) ? shot(name) : loop(name);
