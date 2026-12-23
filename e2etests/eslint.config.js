'use strict'

// Targeted ESLint flat config for the E2E suite (issue #168 §4).
//
// Intentionally minimal: this exists to enforce the suite's own custom rules, not to run a
// general lint sweep of the suite:
// - `clubbar/no-data-dependent-skip` bans data-dependent test.skip()/test.fixme() calls (the
//   issue #146 ruling)
// - `clubbar/no-wait-for-timeout` bans page.waitForTimeout() unless a next-line disable names
//   what the wait is for (#1076) Do not enable
// eslint:recommended or typescript-eslint recommended sets here — that would produce hundreds
// of unrelated errors across this codebase.

const tsParser = require('@typescript-eslint/parser')
const clubbar = require('./eslint-rules')

module.exports = [
  {
    ignores: ['node_modules/**', 'playwright-report/**', 'test-results/**', 'results/**', 'dist/**'],
  },
  {
    // Page objects and fixtures as well as specs: most waits are reached through a page
    // object, so a rule that looked only at tests/ would miss where they live.
    files: ['tests/**/*.ts', 'utils/**/*.ts', 'pages/**/*.ts', 'fixtures/**/*.ts', '*.ts'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    plugins: {
      clubbar,
    },
    rules: {
      'clubbar/no-data-dependent-skip': 'error',
      'clubbar/no-wait-for-timeout': 'error',
    },
  },
]
