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
const restrict = (files, ...patterns) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});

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
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'No dynamic imports in this layer.' },
      ],
    },
  },
  {
    files: ['src/{ui,game,saves}/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'ImportDeclaration[importKind!="type"][source.value=/^\\.\\.\\/(.*\\/)?simulation(\\/|$)/]',
          message: 'Import simulation types only. State changes go through commands.',
        },
      ],
    },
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
  restrict(['src/game/render/**'], react, theGame),
  {
    files: ['src/game/render/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression', message: 'No dynamic imports in this layer.' },
      ],
    },
  },
  restrict(['src/ui/**'], layers('saves', 'game', 'app')),
);
