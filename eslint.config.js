import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Layer boundaries: docs/ARCHITECTURE.md and rules 1 and 3 in AGENTS.md.
// tests/unit/boundaries.test.ts proves that these rules catch violations.

const react = {
  regex: '^(react|react-dom|zustand)(/|$)',
  message: 'Only src/ui and src/app may use React and its state library.',
};
const layers = (...names) => ({
  regex: `^\\.\\./(.*/)?(${names.join('|')})(/|$)`,
  message: 'This layer may not import that one. See docs/ARCHITECTURE.md.',
});
/** From src/game/render, everything outside it but src/shared. */
const theGame = {
  regex: '^\\.\\./(?!\\.\\./shared/)',
  message: 'src/game/render knows nothing of the game. See docs/ARCHITECTURE.md.',
};
const packages = {
  regex: '^(?!\\.|zod$)',
  message: 'src/game/render uses no package but Zod. See docs/ARCHITECTURE.md.',
};
/** All but `./name/name` and `../../name/name`, such as `./../name`, which the other patterns miss. */
const detour = {
  regex: '^(?=\\.)(?!(\\./|(\\.\\./)+)(?!\\.)[^/]+(/(?!\\.)[^/]+)*$)',
  message: 'Write the shortest path, so that the rules for the layers can read it.',
};
const restrict = (files, ...patterns) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns: [detour, ...patterns] }] },
});

const inlineTypeImport = {
  selector: 'TSImportType',
  message: 'Import the type at the top, where the rules for the layers can read it.',
};
/** Everything but types that comes from the simulation, or is handed on from there. */
const simulationAtRuntime = [
  'ImportDeclaration[importKind!="type"]',
  'ExportNamedDeclaration[exportKind!="type"]',
  'ExportAllDeclaration[exportKind!="type"]',
].map((statement) => ({
  selector: `${statement}[source.value=/^\\.\\.\\/(.*\\/)?simulation(\\/|$)/]`,
  message: 'Import simulation types only. State changes go through commands.',
}));
const dynamicImport = {
  selector: 'ImportExpression',
  message: 'No dynamic imports in this layer.',
};

const browserAndClockGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'indexedDB',
  'fetch',
  'performance',
  'Date',
  'crypto',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'globalThis',
  'self',
  'React',
].map((name) => ({
  name,
  message: 'Simulation, world and data code must stay headless and deterministic.',
}));

export default defineConfig(
  { ignores: ['dist', 'archive', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  tseslint.configs.strict,
  reactHooks.configs.flat.recommended,
  {
    files: ['src/{simulation,world,data}/**'],
    rules: {
      'no-restricted-globals': ['error', ...browserAndClockGlobals],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded generator in the state.' },
      ],
      'no-restricted-syntax': ['error', inlineTypeImport, dynamicImport],
    },
  },
  {
    files: ['src/{ui,game,saves}/**'],
    rules: {
      'no-restricted-syntax': ['error', inlineTypeImport, dynamicImport, ...simulationAtRuntime],
    },
  },
  {
    files: ['src/shared/**'],
    rules: { 'no-restricted-syntax': ['error', inlineTypeImport, dynamicImport] },
  },
  restrict(
    ['src/shared/**'],
    react,
    layers('data', 'world', 'simulation', 'saves', 'game', 'ui', 'app'),
  ),
  restrict(['src/data/**'], react, layers('world', 'simulation', 'saves', 'game', 'ui', 'app')),
  restrict(['src/world/**'], react, layers('simulation', 'saves', 'game', 'ui', 'app')),
  restrict(['src/simulation/**'], react, layers('saves', 'game', 'ui', 'app')),
  restrict(['src/saves/**'], react, layers('game', 'ui', 'app')),
  restrict(['src/game/**'], react, layers('saves', 'ui', 'app')),
  // Takes the place of the line above for these files.
  restrict(['src/game/render/**'], packages, theGame),
  {
    files: ['src/game/render/**'],
    rules: {
      'no-restricted-syntax': ['error', inlineTypeImport, dynamicImport],
    },
  },
  restrict(['src/ui/**'], layers('saves', 'game', 'app')),
);
