'use strict'

// Test-first (#1076): RuleTester cases for the no-wait-for-timeout rule, plus a
// Linter run with the real plugin for the half of the rule RuleTester cannot
// reach — what an `eslint-disable` directive naming the rule has to carry.
// Run with the Node built-in test runner (`npm run test:lint-rules`).

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Linter, RuleTester } = require('eslint')
const tsParser = require('@typescript-eslint/parser')
const rule = require('./no-wait-for-timeout')
const clubbar = require('./index')

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
    parser: tsParser,
  },
})

ruleTester.run('no-wait-for-timeout', rule, {
  valid: [
    // Condition-based waits are the point of the rule.
    { code: `await expect(page.getByTestId('x')).toBeVisible()` },
    { code: `await expect.poll(() => count()).toBe(3)` },
    { code: `await page.waitForResponse((r) => r.url().includes('/api/'))` },
    { code: `await page.waitForURL('**/dashboard')` },
    // A function that merely has the word in its name is not the Playwright call.
    { code: `await waitForTimeoutBanner()` },
  ],
  invalid: [
    { code: `await page.waitForTimeout(500)`, errors: [{ messageId: 'banned' }] },
    // Through a page object, the way most of the suite reaches the page.
    { code: `await this.page.waitForTimeout(300)`, errors: [{ messageId: 'banned' }] },
    { code: `await settingsPage.page.waitForTimeout(300)`, errors: [{ messageId: 'banned' }] },
    // Inside a race it still says nothing about what it is waiting for.
    {
      code: `await Promise.race([responsePromise, page.waitForTimeout(1000)])`,
      errors: [{ messageId: 'banned' }],
    },
    // Computed access is the same call.
    { code: `await page['waitForTimeout'](100)`, errors: [{ messageId: 'banned' }] },
  ],
})

/** Lint `code` with the plugin registered under its real name, as eslint.config.js does. */
function lint(code) {
  const linter = new Linter({ configType: 'flat' })
  // Only this rule's own reports: an unused-directive warning is ESLint's
  // business, not the rule's.
  return linter.verify(code, [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: tsParser, ecmaVersion: 2022, sourceType: 'module' },
      plugins: { clubbar },
      rules: { 'clubbar/no-wait-for-timeout': 'error' },
    },
  ], 'spec.ts').filter((m) => m.ruleId === 'clubbar/no-wait-for-timeout')
}

test('a disable directive with a reason lets the call through', () => {
  const messages = lint(
    [
      '// eslint-disable-next-line clubbar/no-wait-for-timeout -- created_at has second precision',
      'await page.waitForTimeout(1100)',
    ].join('\n'),
  )
  assert.deepEqual(messages, [])
})

test('a disable directive without a reason is itself reported', () => {
  const messages = lint(
    [
      '// eslint-disable-next-line clubbar/no-wait-for-timeout',
      'await page.waitForTimeout(1100)',
    ].join('\n'),
  )
  assert.equal(messages.length, 1)
  assert.equal(messages[0].ruleId, 'clubbar/no-wait-for-timeout')
  assert.equal(messages[0].messageId, 'missingReason')
  assert.equal(messages[0].line, 1)
})

test('a reason of nothing but whitespace is no reason', () => {
  const messages = lint(
    [
      '// eslint-disable-next-line clubbar/no-wait-for-timeout --   ',
      'await page.waitForTimeout(1100)',
    ].join('\n'),
  )
  assert.equal(messages.length, 1)
  assert.equal(messages[0].messageId, 'missingReason')
})

test('a directive for another rule is none of this rule’s business', () => {
  const messages = lint(
    [
      '// eslint-disable-next-line clubbar/no-data-dependent-skip',
      'const x = 1',
    ].join('\n'),
  )
  assert.deepEqual(messages, [])
})
