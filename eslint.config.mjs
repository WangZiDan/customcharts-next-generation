import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

// A correctness baseline, not a formatting rewrite of the released product.
// TypeScript type checks remain a separate mandatory gate.
export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/storybook-static/**', '**/data/**', '.tmp/**', '.git/**'] },
  {
    files: ['server/**/*.{ts,js,mjs}', 'web/**/*.{ts,tsx,js,mjs}', 'shared/**/*.ts', 'scripts/**/*.{ts,js,mjs}', 'eslint.config.mjs'],
    languageOptions: { parser: tseslint.parser, ecmaVersion: 'latest', sourceType: 'module' },
    // Legacy exhaustive-deps annotations remain valid while dependency cleanup is separate work.
    plugins: { 'react-hooks': reactHooks },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-async-promise-executor': 'error',
      'no-debugger': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'no-dupe-args': 'error',
      'no-dupe-else-if': 'error',
      'no-duplicate-case': 'error',
      'no-func-assign': 'error',
      'no-import-assign': 'error',
      'no-unreachable': 'error',
      'no-unsafe-finally': 'error',
      'no-unsafe-negation': 'error',
      'use-isnan': 'error',
      'valid-typeof': 'error',
    },
  },
];
