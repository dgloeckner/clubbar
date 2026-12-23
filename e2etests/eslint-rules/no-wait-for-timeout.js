'use strict'

// Rule: no-wait-for-timeout (#1076)
//
// `page.waitForTimeout(ms)` says nothing about what it is waiting for. Under load
// it is too short and the test flakes; the rest of the time it is wasted. The
// suite's patterns (e2etests/patterns/pattern-008) have said so for a long time,
// and the call sites still drifted to 52, because a rule that lives only in prose
// is one each new test has to remember.
//
// Wait on a condition instead: `expect(locator)…`, `expect.poll()`,
// `waitForResponse()`, `waitForURL()`.
//
// A few waits really are for time itself — a row's created_at has one-second
// precision, a TOTP code changes on the 30-second boundary, a test proving that
// a request does *not* happen has to give it a window in which it could have.
// Those stay, each with a directive that names what it waits for:
//
//   // eslint-disable-next-line clubbar/no-wait-for-timeout -- created_at has second precision
//
// The rule enforces that half too: an `eslint-disable-next-line` directive
// naming this rule without a `-- reason` is reported. The other two forms —
// `eslint-disable-line` and a block-wide `/* eslint-disable */` — cover the
// line the directive itself is on, so they would suppress that report along
// with the call; the rule cannot see them. Use the next-line form.

const RULE_NAME = 'clubbar/no-wait-for-timeout'

/**
 * Parse an ESLint directive comment. Returns null for anything that is not one.
 *
 * @param {string} text The comment's value (without the comment delimiters)
 * @returns {{ kind: string, rules: string[], reason: string } | null}
 */
function parseDirective(text) {
  const match = /^\s*(eslint-disable(?:-next-line|-line)?|eslint-enable)\b([\s\S]*)$/.exec(text)
  if (!match) return null
  const [, kind, rest] = match
  // ESLint's own syntax: rules, then optionally ` -- ` and a free-text reason.
  const separator = rest.search(/\s--\s|\s--$/)
  const rulesPart = separator === -1 ? rest : rest.slice(0, separator)
  const reason = separator === -1 ? '' : rest.slice(separator).replace(/^\s--/, '')
  const rules = rulesPart
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
  return { kind, rules, reason: reason.trim() }
}

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Ban page.waitForTimeout() in the Playwright E2E suite (#1076): wait on a condition, or name the reason the wait is for time itself.',
    },
    schema: [],
    messages: {
      banned:
        'waitForTimeout() says nothing about what it waits for (#1076). Wait on a condition instead — expect(locator)…, expect.poll(), waitForResponse(), waitForURL(). If the wait really is for time itself, say why: // eslint-disable-next-line ' +
        RULE_NAME +
        ' -- <what it waits for>',
      missingReason:
        'A directive disabling ' +
        RULE_NAME +
        ' must name what the wait is for, after " -- " (#1076).',
    },
  },

  create(context) {
    const sourceCode = context.sourceCode

    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          const directive = parseDirective(comment.value)
          if (!directive) continue
          // Only this form leaves its own line uncovered, so only it can be
          // reported (see the header).
          if (directive.kind !== 'eslint-disable-next-line') continue
          // A bare `eslint-disable-next-line` (no rules listed) switches off every rule,
          // this rule included.
          const names = directive.rules.length === 0 ? [RULE_NAME] : directive.rules
          if (!names.includes(RULE_NAME)) continue

          if (directive.reason === '') {
            context.report({ loc: comment.loc, messageId: 'missingReason' })
          }
        }
      },

      CallExpression(node) {
        const { callee } = node
        if (callee.type !== 'MemberExpression') return
        const { property } = callee
        const name = callee.computed
          ? property.type === 'Literal' && property.value
          : property.type === 'Identifier' && property.name
        if (name !== 'waitForTimeout') return
        context.report({ node, messageId: 'banned' })
      },
    }
  },
}
