import js from '@eslint/js';
import globals from 'globals';
import eslintConfigPrettier from 'eslint-config-prettier/flat';

export default [
  {
    ignores: ['node_modules/**', '.generated/**', 'test-results/**', 'playwright-report/**', 'src/chart/vendor/**'],
  },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', vars: 'local' }],
    },
  },
  {
    files: ['src/chart/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: {
        ...globals.browser,
        echarts: 'readonly',
        L: 'readonly',
        airData: 'readonly',
        chartDefaults: 'readonly',
        positionsGz: 'readonly',
        windSite: 'readonly',
      },
    },
  },
  {
    files: ['tests/**/*.js', 'playwright.config.js', 'scripts/**/*.mjs', 'tests/support/flight-view.js', 'eslint.config.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        airData: 'readonly',
        chartDefaults: 'readonly',
        positionsGz: 'readonly',
        windSite: 'readonly',
      },
    },
  },
  eslintConfigPrettier,
];
