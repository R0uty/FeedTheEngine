import { ESLint } from 'eslint';
import { describe, expect, test } from 'vitest';

const eslint = new ESLint();

async function violations(filePath: string, code: string): Promise<(string | null)[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .map((message) => message.ruleId)
    .filter((rule) => rule?.startsWith('no-restricted'));
}

const core = ['src/simulation', 'src/world', 'src/data'];

describe.each(core)('%s', (layer) => {
  test.each([
    `import Phaser from 'phaser'; Phaser;`,
    `import type { Scene } from 'phaser'; export type S = Scene;`,
    `import { useState } from 'react'; useState;`,
    `import { createRoot } from 'react-dom/client'; createRoot;`,
    `import { create } from 'zustand'; create;`,
    `import { Hud } from '../ui/Hud'; Hud;`,
    `import { GameLoop } from '../app/gameLoop'; GameLoop;`,
    `export const load = () => import('phaser');`,
    `export const x = Math.random();`,
    `export const x = Date.now();`,
    `export const x = performance.now();`,
    `export const x = document.title;`,
    `export const x = globalThis.document;`,
  ])('rejects %s', async (code) => {
    expect(await violations(`${layer}/example.ts`, code)).not.toEqual([]);
  });

  test('allows shared code', async () => {
    const code = `import type { HudModel } from '../shared/hud'; export type H = HudModel;`;
    expect(await violations(`${layer}/example.ts`, code)).toEqual([]);
  });
});

test.each([
  ['src/ui/example.ts', '../game/createWorldView'],
  ['src/ui/example.ts', '../app/gameLoop'],
  ['src/ui/example.ts', 'phaser'],
  ['src/game/example.ts', '../ui/hudStore'],
  ['src/game/example.ts', 'react'],
  ['src/data/example.ts', '../simulation/simulation'],
  ['src/world/example.ts', '../simulation/simulation'],
  ['src/shared/example.ts', '../simulation/simulation'],
  ['src/saves/example.ts', 'phaser'],
  ['src/saves/example.ts', '../ui/hudStore'],
])('%s may not import %s', async (file, source) => {
  expect(await violations(file, `import * as x from '${source}'; x;`)).not.toEqual([]);
});

describe.each(['src/ui', 'src/game', 'src/saves'])('%s', (layer) => {
  test('may not use the simulation at runtime', async () => {
    const code = `import { Simulation } from '../simulation/simulation'; new Simulation().tick();`;
    expect(await violations(`${layer}/example.ts`, code)).not.toEqual([]);
  });

  test('may use simulation types', async () => {
    const code = `import type { Command } from '../simulation/simulation'; export type C = Command;`;
    expect(await violations(`${layer}/example.ts`, code)).toEqual([]);
  });
});
