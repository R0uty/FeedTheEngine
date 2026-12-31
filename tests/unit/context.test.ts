import { afterEach, expect, it, vi } from 'vitest';
import { Brushes } from '../../src/game/brushes';
import { Dark } from '../../src/game/fog';
import type { Frame } from '../../src/game/render/atlas';
import { Batch } from '../../src/game/render/batch';
import { farnessOf, setBallLight } from '../../src/game/render/ballLight';
import { Context } from '../../src/game/render/context';
import { LightPass } from '../../src/game/render/lightPass';
import {
  altitudeAt,
  altitudeOfWhole,
  type BallView,
  type FlatView,
} from '../../src/game/render/projection';
import { Shapes, STRIDE as SHAPE } from '../../src/game/render/shapes';
import { generateWorld } from '../../src/world/generateWorld';
import { emptyBelt } from './emptyBelt';

afterEach(() => vi.unstubAllGlobals());

// Node has no WebGL. This stands in for it: it draws nothing, but writes down what it is asked.

const isNamed = (location: unknown, uniform: string) =>
  (location as { of: unknown }).of === uniform;

function pretend(driver = 'A card') {
  const calls: { name: string; args: unknown[] }[] = [];
  const gl = new Proxy(
    {},
    {
      get: (_, name: string) =>
        // Constants are written in capitals.
        name === name.toUpperCase()
          ? name
          : (...args: unknown[]) => {
              calls.push({ name, args });
              if (name === 'getParameter') return driver;
              return { name, of: args[1] };
            },
    },
  );
  const canvas = { getContext: () => gl } as unknown as HTMLCanvasElement;
  return {
    context: new Context(canvas),
    gl: gl as WebGL2RenderingContext,
    names: () => calls.map(({ name }) => name),
    /** All values that a uniform of one number was given. */
    given: (uniform: string) =>
      calls
        .filter(({ name, args }) => name === 'uniform1f' && isNamed(args[0], uniform))
        .map(({ args }) => args[1]),
    argsOf: (name: string) => calls.filter((call) => call.name === name).map(({ args }) => args),
    count: (name: string) => calls.filter((call) => call.name === name).length,
    /** How many pictures or shapes each call drew. */
    drawn: () =>
      calls.filter(({ name }) => name === 'drawElements').map(({ args }) => Number(args[1]) / 6),
  };
}

const projection: FlatView = {
  kind: 'flat',
  left: 0,
  top: 0,
  zoom: 1,
  width: 800,
  height: 600,
  ratio: 1,
};
const ball: BallView = {
  kind: 'ball',
  x: 0,
  y: 60 * 64,
  altitude: altitudeAt(1, 600),
  tilt: 0,
  width: 800,
  height: 600,
  ratio: 1,
};
const frames = new Map<string, Frame>([['glow', { sheet: 0, x: 0, y: 0, w: 128, h: 128 }]]);
const sheets = [{ texture: {}, width: 2048, height: 2048 }];

it.each([
  [
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    true,
  ],
  ['llvmpipe (LLVM 19.1.0, 256 bits)', true],
  ['ANGLE (AMD, AMD Radeon RX 9070 XT (radeonsi), OpenGL ES 3.2)', false],
])('knows whether there is a graphics card: %s', (driver, isSlow) => {
  expect(pretend(driver).context.isSlow).toBe(isSlow);
});

it('compiles the same program only once', () => {
  const { context, count } = pretend();
  const draw = (layer: Shapes | Batch, add: () => void) => {
    add();
    layer.draw(projection);
  };
  for (const shapes of [new Shapes(context), new Shapes(context)])
    draw(shapes, () => shapes.rect(0, 0, 1, 1, 0));
  expect(count('createProgram')).toBe(1);
  for (const batch of [new Batch(context, frames, sheets), new Batch(context, frames, sheets)])
    draw(batch, () => batch.add('glow', 0, 0));
  expect(count('createProgram')).toBe(2);
});

it('a batch that begins anew draws nothing of what it had', () => {
  const { context, drawn } = pretend();
  const batch = new Batch(context, frames, sheets);
  batch.add('glow', 1, 2);
  batch.add('glow', 3, 4);
  batch.begin(projection);
  batch.draw(projection);
  expect(drawn()).toEqual([]);
  batch.add('glow', 5, 6);
  batch.draw(projection);
  expect(drawn()).toEqual([1]);
});

it('light of a frame that was never finished does not shine in the next', () => {
  const { context, drawn } = pretend();
  const light = new LightPass(context, frames, sheets);
  light.begin(projection, 0);
  for (let i = 0; i < 3; i++) light.add(i, 0, 10, 0xffffff, 1);
  light.begin(projection, 0);
  light.add(0, 0, 10, 0xffffff, 1);
  light.end();
  expect(drawn()).toEqual([1]);
});

it('multiplies a picture so that its transparent parts leave the world as it is', () => {
  const { context, argsOf, drawn } = pretend();
  const batch = new Batch(context, frames, sheets);
  batch.add('glow', 0, 0);
  batch.add('glow', 0, 0, { blend: 'multiply' });
  batch.draw(projection);
  expect(argsOf('blendFunc')).toEqual([
    ['ONE', 'ONE_MINUS_SRC_ALPHA'],
    ['DST_COLOR', 'ONE_MINUS_SRC_ALPHA'],
  ]);
  expect(drawn()).toEqual([1, 1]);
});

it('draws each run of a batch from where it starts', () => {
  const { context, argsOf } = pretend();
  const batch = new Batch(context, frames, sheets);
  for (const blend of ['normal', 'normal', 'add'] as const) batch.add('glow', 0, 0, { blend });
  batch.draw(projection);
  // Six corners of four bytes for each picture.
  expect(argsOf('drawElements')).toEqual([
    ['TRIANGLES', 12, 'UNSIGNED_INT', 0],
    ['TRIANGLES', 6, 'UNSIGNED_INT', 48],
  ]);
});

it('knows the corners of as many pictures as are drawn, and sends them only when there are more', () => {
  const { context, argsOf } = pretend();
  const sent = () =>
    argsOf('bufferData')
      .filter(([target]) => target === 'ELEMENT_ARRAY_BUFFER')
      .map(([, indices]) => indices as Uint32Array);
  context.drawQuads(0, 1);
  context.drawQuads(1, 3);
  expect(sent()).toHaveLength(1);
  // The two triangles meet between the upper right and the lower left corner.
  expect(Array.from(sent()[0]?.subarray(0, 12) ?? [])).toEqual([
    0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7,
  ]);
  context.drawQuads(30_000, 1);
  expect(sent()).toHaveLength(2);
  expect(sent()[1]?.at(30_000 * 6 + 5)).toBe(30_000 * 4 + 3);
});

it('gives the GPU each shape four times, once for each corner', () => {
  const { context, argsOf, drawn } = pretend();
  const shapes = new Shapes(context);
  shapes.circle(1, 2, 3, 0xffffff);
  shapes.circle(4, 5, 6, 0xffffff);
  shapes.draw(projection);
  const numbers = argsOf('bufferData').find(([target]) => target === 'ARRAY_BUFFER')?.[1];
  const xs = Array.from(numbers as Float32Array).filter((_, i) => i % SHAPE === 0);
  expect(xs).toEqual([1, 1, 1, 1, 4, 4, 4, 4]);
  expect(drawn()).toEqual([2]);
});

it('paints the light apart, then lays it over the whole canvas', () => {
  const { context, argsOf, count } = pretend();
  const light = new LightPass(context, frames, sheets);
  light.begin({ ...projection, ratio: 1.5 }, 0);
  light.add(0, 0, 10, 0xffffff, 1);
  light.end();
  const [apart, canvas] = argsOf('bindFramebuffer').map(([, framebuffer]) => framebuffer);
  expect(apart).toBeTruthy();
  expect(canvas).toBeNull();
  expect(argsOf('viewport')).toEqual([
    [0, 0, 102, 77],
    [0, 0, 1200, 900],
  ]);
  // The answer would be waited for, in every frame. Only a new context asks, for its driver.
  expect(count('getParameter')).toBe(1);
});

it('reads the smaller copies of a picture in steps only where asked to', () => {
  const { context, argsOf } = pretend();
  const picture = { width: 64, height: 64 } as ImageBitmap;
  context.texture(picture, 0, true);
  context.texture(picture, 5);
  context.texture(picture, 5, true);
  const filters = argsOf('texParameteri').filter(([, name]) => name === 'TEXTURE_MIN_FILTER');
  expect(filters.map(([, , filter]) => filter)).toEqual([
    'LINEAR',
    'LINEAR_MIPMAP_LINEAR',
    'LINEAR_MIPMAP_NEAREST',
  ]);
});

it('cuts large lights on a ball, and paints them in one go over its day and night', () => {
  const { context, argsOf, drawn, count } = pretend();
  const light = new LightPass(context, frames, sheets);
  light.begin(ball, 0);
  light.add(0, 60 * 64, 300, 0xffffff, 1);
  light.cover({ texture: {}, width: 384, height: 124 }, [0, 0, 0, 1]);
  light.end();
  expect(argsOf('viewport')).toEqual([
    [0, 0, 100, 75],
    [0, 0, 800, 600],
  ]);
  // 600 pixels wide, in pieces of at most four tiles.
  expect(drawn()).toEqual([9]);
  // The day, the dark, and all of it over the canvas.
  expect(count('drawArrays')).toBe(3);
});

it('leaves lights behind the horizon out', () => {
  const { context, drawn } = pretend();
  const light = new LightPass(context, frames, sheets);
  light.begin(ball, 0);
  light.add(192 * 64, 60 * 64, 300, 0xffffff, 1);
  light.end();
  expect(drawn()).toEqual([]);
});

/** From where the whole planet is in view, and it is night on one side. */
const afar: BallView = { ...ball, altitude: altitudeOfWhole(ball) };

it('darkens at night what is drawn over the light but does not shine', () => {
  const { context, given } = pretend();
  const brushes = new Brushes(context, frames, sheets);
  const dark = { texture: {}, width: 384, height: 124 };
  const night = farnessOf(afar);
  expect(night).toBe(1);
  const shadeOf = (add: () => void) => {
    const before = given('shade').length;
    brushes.wires.clear();
    brushes.begin(afar);
    brushes.light.begin(afar, 0);
    add();
    brushes.draw(afar, dark);
    // The light that is laid over the ground holds the night. It always comes first.
    const [light, ...shades] = given('shade').slice(before);
    expect(light).toBe(night);
    return shades;
  };
  const [x, y] = [ball.x, ball.y];
  expect(shadeOf(() => undefined)).toEqual([]);
  const { wires, overlay } = brushes;
  for (const layer of ['smoke', 'barges'] as const)
    expect(shadeOf(() => brushes[layer].add('glow', x, y))).toEqual([night]);
  expect(shadeOf(() => wires.rect(x, y, 9, 9, 0))).toEqual([night]);
  for (const layer of ['glows', 'sparks', 'flakes', 'preview', 'markers'] as const)
    expect(shadeOf(() => brushes[layer].add('glow', x, y))).toEqual([0]);
  expect(shadeOf(() => overlay.rect(x, y, 9, 9, 0))).toEqual([0]);
});

it('leaves the night out of what the light is laid over later', () => {
  const { gl, given } = pretend();
  setBallLight(gl, {}, afar, { isLitLater: true });
  setBallLight(gl, {}, afar, {});
  expect(given('shade')).toEqual([0, farnessOf(afar)]);
  expect(given('night')).toEqual([farnessOf(afar), farnessOf(afar)]);
});

it('draws the sky after the light, and what shines over both', () => {
  const { context, names } = pretend();
  const brushes = new Brushes(context, frames, sheets);
  brushes.begin(ball);
  brushes.light.begin(ball, 0);
  brushes.standing.add('glow', ball.x, ball.y);
  brushes.glows.add('glow', ball.x, ball.y);
  let before: string[] = [];
  const start = names().length;
  brushes.draw(ball, { texture: {}, width: 384, height: 124 }, undefined, () => {
    before = names().slice(start);
  });
  const isDrawing = (name: string) => name.startsWith('draw');
  // What stands there, then the day, the dark, and both over the canvas.
  expect(before.filter(isDrawing)).toEqual([
    'drawElements',
    'drawArrays',
    'drawArrays',
    'drawArrays',
  ]);
  expect(
    names()
      .slice(start + before.length)
      .filter(isDrawing),
  ).toEqual(['drawElements']);
});

it('repeats the dark in the east and west of a belt, but not of a flat map', () => {
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
    },
  );
  const repeats = (world: ConstructorParameters<typeof Dark>[0]) => {
    const { context, argsOf } = pretend();
    new Dark(world).onGpu(context);
    return argsOf('texParameteri').filter(([, , value]) => value === 'REPEAT');
  };
  expect(repeats(emptyBelt())).toEqual([['TEXTURE_2D', 'TEXTURE_WRAP_S', 'REPEAT']]);
  expect(repeats(generateWorld(1))).toEqual([]);
});
