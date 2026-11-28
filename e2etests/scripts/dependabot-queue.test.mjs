/**
 * Tests for the Dependabot merge queue's decision logic.
 *
 * This code merges to main unattended, so the interesting cases are the ones
 * where a wrong answer is expensive rather than annoying: reading a commit no
 * workflow ever ran as "green", letting a major through inside a group, or
 * merging a pull request whose build belongs to a commit that has since been
 * rebased away. Each has a case below.
 *
 * The fixtures are shaped after real data — #844 (a slim/slim security patch)
 * for the green shape, including the skipped path-filtered jobs and CodeQL's
 * neutral roll-up, which a naive "every check is success" rule would refuse
 * forever.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ALLOWED_UPDATE_TYPES,
  checksVerdict,
  chooseAction,
  classify,
  planQueue,
  resolveMergeability,
  runQueue,
  summaryMarkdown,
  updateTypesFromVersions,
  updateTypesIn,
} from './dependabot-queue.mjs'

/** The version step each trailer type stands for, so the prose and the trailer agree. */
const STEP = { patch: '4.15.3', minor: '4.16.0', major: '5.0.0' }

const commitMessage = (type = 'patch') => `Bump slim/slim from 4.15.2 to ${STEP[type]}

---
updated-dependencies:
- dependency-name: slim/slim
  dependency-version: 4.15.3
  dependency-type: direct:production
  update-type: version-update:semver-${type}
  dependency-group: slim
...

Signed-off-by: dependabot[bot] <support@github.com>`

/** The check runs #844 carried when it was green, trimmed to the shapes that matter. */
const GREEN_CHECKS = [
  { name: 'changes', status: 'completed', conclusion: 'success' },
  { name: 'audit', status: 'completed', conclusion: 'success' },
  { name: 'test-backend', status: 'completed', conclusion: 'success' },
  { name: 'build-terminal', status: 'completed', conclusion: 'skipped' },
  { name: 'CodeQL', status: 'completed', conclusion: 'neutral' },
]

const pr = (overrides = {}) => ({
  number: 844,
  title: 'Bump slim/slim from 4.15.2 to 4.15.3',
  draft: false,
  user: 'dependabot[bot]',
  base: 'main',
  head: 'abc123',
  labels: ['dependencies', 'php'],
  ...overrides,
})

const details = (overrides = {}) => ({
  mergeable: true,
  mergeable_state: 'blocked',
  commitMessages: [commitMessage()],
  checkRuns: GREEN_CHECKS,
  statuses: [],
  behindBy: 0,
  ...overrides,
})

test('the update type comes from the commit trailer Dependabot writes', () => {
  assert.deepEqual(updateTypesIn([commitMessage('patch')]), ['patch'])
  assert.deepEqual(updateTypesIn([commitMessage('major')]), ['major'])
})

test('a group carries every update type its commits contain', () => {
  assert.deepEqual(updateTypesIn([commitMessage('minor'), commitMessage('major')]), ['minor', 'major'])
})

test('a commit with no trailer yields nothing', () => {
  assert.deepEqual(updateTypesIn(['Fix: reach the registrations inbox from a phone']), [])
})

/** The shape of #1016: a security update, which carries no `update-type:` trailer at all. */
const securityCommitMessage = (from = '1.16.1', to = '1.16.2') => `build(deps): Bump follow-redirects in /admin-frontend

Bumps [follow-redirects](https://github.com/follow-redirects/follow-redirects) from ${from} to ${to}.
- [Release notes](https://github.com/follow-redirects/follow-redirects/releases)

---
updated-dependencies:
- dependency-name: follow-redirects
  dependency-version: ${to}
  dependency-type: indirect
...

Signed-off-by: dependabot[bot] <support@github.com>`

test('a security update without a trailer is read from the versions it bumps', () => {
  assert.deepEqual(updateTypesIn([securityCommitMessage('1.16.1', '1.16.2')]), ['patch'])
  assert.deepEqual(updateTypesIn([securityCommitMessage('1.16.1', '1.17.0')]), ['minor'])
  assert.deepEqual(updateTypesIn([securityCommitMessage('1.16.1', '2.0.0')]), ['major'])
  assert.deepEqual(updateTypesIn([securityCommitMessage('v4.7.0', 'v4.7.1')]), ['patch'])
})

test('below 1.0 a minor step is read as major — that is where semver lets it break', () => {
  assert.deepEqual(updateTypesFromVersions([securityCommitMessage('0.4.14', '0.5.7')]), ['major'])
  assert.deepEqual(updateTypesFromVersions([securityCommitMessage('0.4.14', '0.4.15')]), ['patch'])
})

test('a version the queue cannot read yields nothing, so the pull request is held', () => {
  assert.deepEqual(updateTypesIn([securityCommitMessage('1.16.1', '1.17.0-rc.1')]), [])
  assert.deepEqual(updateTypesIn([securityCommitMessage('dbcb813', '81c6f93')]), [])
  assert.deepEqual(updateTypesIn([securityCommitMessage('1.16.2', '1.16.1')]), [])
})

test('one unreadable bump among several holds the whole commit', () => {
  const message = `${securityCommitMessage('1.16.1', '1.16.2')}\nUpdates \`other\` from 2.0.0 to 2.1.0-beta`
  assert.deepEqual(updateTypesFromVersions([message]), [])
})

test('the fallback needs Dependabot metadata — a prose "from x to y" is not a bump', () => {
  assert.deepEqual(updateTypesIn(['Move the timeout from 1.0.0 to 1.0.1 seconds']), [])
})

test('a trailer that agrees with the prose is taken as it is', () => {
  assert.deepEqual(updateTypesIn([commitMessage('minor')]), ['minor'])
})

/**
 * The shape of #1011 after Dependabot rebuilt it: the body moved to two majors,
 * the `updated-dependencies:` block still describes the patch the pull request
 * started as. Had its build been green, the queue would have merged both majors.
 */
const staleTrailerMessage = `build(deps): Bump the i18n group across 1 directory with 2 updates

Updates \`i18next\` from 26.7.2 to 27.2.9
- [Release notes](https://github.com/i18next/i18next/releases)

Updates \`react-i18next\` from 17.1.13 to 18.0.3
- [Changelog](https://github.com/i18next/react-i18next/blob/master/CHANGELOG.md)

---
updated-dependencies:
- dependency-name: i18next
  dependency-version: 26.5.11
  dependency-type: direct:production
  update-type: version-update:semver-patch
  dependency-group: i18n
- dependency-name: react-i18next
  dependency-version: 17.1.9
  dependency-type: direct:production
  update-type: version-update:semver-patch
  dependency-group: i18n
...

Signed-off-by: dependabot[bot] <support@github.com>`

test('a stale trailer cannot hide a major the prose names', () => {
  assert.ok(updateTypesIn([staleTrailerMessage]).includes('major'))
})

test('a stale-trailer major is held, however green its build', () => {
  const row = classify(pr({ number: 1011 }), details({ commitMessages: [staleTrailerMessage] }))
  assert.equal(row.state, 'held')
  assert.match(row.reason, /major/)
})

test('below 1.0 a minor step is a major even when the trailer calls it minor', () => {
  // #1036: window_manager 0.5.2 -> 0.7.1, trailered `semver-minor`.
  const message = commitMessage('minor').replace('from 4.15.2 to 4.16.0', 'from 0.5.2 to 0.7.1')
  assert.ok(updateTypesIn([message]).includes('major'))
})

test('a trailer stands alone when the prose has no versions to read', () => {
  const message = commitMessage('patch').replace('from 4.15.2 to 4.15.3', 'from dbcb813 to 81c6f93')
  assert.deepEqual(updateTypesIn([message]), ['patch'])
})

test('a green security patch without a trailer is ready to merge', () => {
  const row = classify(pr({ number: 1016 }), details({ commitMessages: [securityCommitMessage()] }))
  assert.equal(row.state, 'ready')
  assert.deepEqual(row.updateTypes, ['patch'])
})

test('a security update that jumps a major is still held for a person', () => {
  const row = classify(pr({ number: 1016 }), details({ commitMessages: [securityCommitMessage('1.16.1', '2.0.0')] }))
  assert.equal(row.state, 'held')
  assert.match(row.reason, /major/)
})

test('skipped and neutral are green — path filters and CodeQL produce them on every run', () => {
  assert.equal(checksVerdict(GREEN_CHECKS).state, 'green')
})

test('a failed job is red even when everything around it passed', () => {
  const runs = [...GREEN_CHECKS, { name: 'test-e2e (ui, ui-1)', status: 'completed', conclusion: 'failure' }]
  const verdict = checksVerdict(runs)

  assert.equal(verdict.state, 'red')
  assert.match(verdict.reason, /test-e2e \(ui, ui-1\) \(failure\)/)
})

test('a cancelled or timed-out job is red, not green', () => {
  assert.equal(checksVerdict([...GREEN_CHECKS, { name: 'lint', status: 'completed', conclusion: 'cancelled' }]).state, 'red')
  assert.equal(checksVerdict([...GREEN_CHECKS, { name: 'lint', status: 'completed', conclusion: 'timed_out' }]).state, 'red')
})

test('an unfinished job is pending, and red still beats it', () => {
  const running = [...GREEN_CHECKS, { name: 'test-package', status: 'in_progress', conclusion: null }]
  assert.equal(checksVerdict(running).state, 'pending')

  const both = [...running, { name: 'lint', status: 'completed', conclusion: 'failure' }]
  assert.equal(checksVerdict(both).state, 'red')
})

test('a commit no build ever ran is pending, never green', () => {
  // The dangerous case: nothing is red because nothing ran at all. It happens
  // whenever a push is made by a token that cannot trigger workflows.
  const verdict = checksVerdict([])

  assert.equal(verdict.state, 'pending')
  assert.match(verdict.reason, /no Build run for this commit/)
})

test('a build missing only the ungated jobs is pending — a partial run is not a pass', () => {
  const partial = [{ name: 'test-backend', status: 'completed', conclusion: 'success' }]
  assert.equal(checksVerdict(partial).state, 'pending')
})

test('a failing commit status is red even with every check run green', () => {
  const verdict = checksVerdict(GREEN_CHECKS, [{ context: 'dco', state: 'failure' }])

  assert.equal(verdict.state, 'red')
  assert.match(verdict.reason, /dco \(failure\)/)
})

test('a green patch bump is ready to merge', () => {
  const row = classify(pr(), details())

  assert.equal(row.state, 'ready')
  assert.deepEqual(row.updateTypes, ['patch'])
})

test('a major is held, and so is a group that contains one', () => {
  assert.equal(classify(pr(), details({ commitMessages: [commitMessage('major')] })).state, 'held')

  const group = classify(pr(), details({ commitMessages: [commitMessage('patch'), commitMessage('major')] }))
  assert.equal(group.state, 'held')
  assert.match(group.reason, /major update/)
})

test('minor and patch are what merge unattended — nothing else', () => {
  assert.deepEqual(ALLOWED_UPDATE_TYPES, ['patch', 'minor'])
})

test('a blocking label holds a pull request no matter how green it is', () => {
  const row = classify(pr({ labels: ['dependencies', 'blocked-upstream'] }), details())

  assert.equal(row.state, 'held')
  assert.match(row.reason, /blocked-upstream/)
})

test('a conflicted pull request is held, and an uncomputed one waits', () => {
  assert.equal(classify(pr(), details({ mergeable: false })).state, 'held')
  assert.equal(classify(pr(), details({ mergeable: null })).state, 'waiting')
})

test('a red build is held even before GitHub has computed mergeability', () => {
  // The first live round reported #843 as "waiting" with red checks, because
  // the unknown mergeability was tested first. A red build is the reason it is
  // going nowhere; the summary has to say that.
  const row = classify(pr(), details({
    mergeable: null,
    checkRuns: [...GREEN_CHECKS, { name: 'lint', status: 'completed', conclusion: 'failure' }],
  }))

  assert.equal(row.state, 'held')
  assert.match(row.reason, /lint \(failure\)/)
})

test('mergeability is read again until GitHub answers', async () => {
  // Every merge to main invalidates it for every open pull request, and the
  // queue wakes on exactly that push: the first read is `null` by construction.
  const answers = [{ mergeable: null }, { mergeable: null }, { mergeable: true, mergeable_state: 'blocked' }]
  let reads = 0
  const slept = []

  const detail = await resolveMergeability(async () => answers[reads++], {
    delayMs: 5,
    sleep: async (ms) => slept.push(ms),
  })

  assert.equal(detail.mergeable, true)
  assert.equal(reads, 3)
  assert.deepEqual(slept, [5, 5])
})

test('an answer on the first read costs no wait at all', async () => {
  let reads = 0
  const detail = await resolveMergeability(async () => { reads++; return { mergeable: true } }, {
    sleep: async () => assert.fail('should not wait for an answer it already has'),
  })

  assert.equal(detail.mergeable, true)
  assert.equal(reads, 1)
})

test('giving up returns null, which waits — it never reads as mergeable', async () => {
  let reads = 0
  const detail = await resolveMergeability(async () => { reads++; return { mergeable: null } }, {
    attempts: 3,
    sleep: async () => {},
  })

  assert.equal(detail.mergeable, null)
  assert.equal(reads, 3)
  assert.equal(classify(pr(), details({ mergeable: detail.mergeable })).state, 'waiting')
})

test('a draft is held', () => {
  assert.equal(classify(pr({ draft: true }), details()).state, 'held')
})

test('a red build is held and a running one waits', () => {
  const red = [...GREEN_CHECKS, { name: 'lint', status: 'completed', conclusion: 'failure' }]
  assert.equal(classify(pr(), details({ checkRuns: red })).state, 'held')

  const running = [...GREEN_CHECKS, { name: 'lint', status: 'queued', conclusion: null }]
  assert.equal(classify(pr(), details({ checkRuns: running })).state, 'waiting')
})

test('strict mode holds a green build that predates the base tip; the default merges it', () => {
  const behind = details({ behindBy: 4 })

  assert.equal(classify(pr(), behind, { requireUpToDate: true }).state, 'behind')
  assert.equal(classify(pr(), behind).state, 'ready')
})

test('the first ready pull request is merged, and a held one does not block it', () => {
  // #709 has been red since August. A strict FIFO would let it stop every
  // security patch behind it from ever reaching production.
  const rows = [
    { number: 709, state: 'held', reason: 'red' },
    { number: 844, state: 'ready', reason: 'green' },
    { number: 845, state: 'ready', reason: 'green' },
  ]
  const action = chooseAction(rows)

  assert.equal(action.kind, 'merge')
  assert.equal(action.row.number, 844)
})

test('with nothing ready, the oldest out-of-date branch is updated instead', () => {
  const action = chooseAction([
    { number: 844, state: 'waiting', reason: 'building' },
    { number: 845, state: 'behind', reason: '2 commits behind' },
  ])

  assert.equal(action.kind, 'update')
  assert.equal(action.row.number, 845)
})

test('a run with nothing to do is idle, not an error', () => {
  assert.equal(chooseAction([]).kind, 'idle')
  assert.equal(chooseAction([{ number: 1, state: 'waiting', reason: 'building' }]).kind, 'idle')
})

test('only Dependabot pull requests against the base branch are considered, oldest first', async () => {
  const open = [
    pr({ number: 851, user: 'dgloeckner', title: 'A human pull request' }),
    pr({ number: 848 }),
    pr({ number: 840, base: 'release/1.x' }),
    pr({ number: 844 }),
  ]

  const { rows, action } = await planQueue(open, async () => details())

  assert.deepEqual(rows.map((row) => row.number), [844, 848])
  assert.equal(action.row.number, 844)
})

test('the summary names every pull request and the one action taken', () => {
  const rows = [
    { number: 709, title: 'eslint', updateTypes: ['major'], checks: 'red', behindBy: null, state: 'held', reason: 'red: lint (failure)' },
    { number: 844, title: 'slim/slim', updateTypes: ['patch'], checks: 'green', behindBy: 0, state: 'ready', reason: '25 checks green' },
  ]
  const markdown = summaryMarkdown(rows, chooseAction(rows))

  assert.match(markdown, /#709/)
  assert.match(markdown, /Merging \*\*#844\*\*/)
})

test('an empty queue says so rather than rendering an empty table', () => {
  assert.match(summaryMarkdown([], chooseAction([])), /No open Dependabot pull requests/)
})

// ---------------------------------------------------------------------------
// A whole round, against a fake GitHub. These cover the wiring rather than the
// policy: what the queue actually *calls* when it decides to merge, and what it
// does when GitHub says no — which is the path that runs unattended with
// `contents: write` and therefore the one worth pinning down.
// ---------------------------------------------------------------------------

function fakeApi({ open, detailsFor, mergeFails = null } = {}) {
  const calls = { approved: [], merged: [], updated: [], comments: [], dispatched: [] }
  const posted = new Set()

  return {
    calls,
    listOpenPulls: async () => open,
    details: async (pr) => detailsFor(pr),
    approve: async (number) => calls.approved.push(number),
    merge: async (number, sha) => {
      calls.merged.push({ number, sha })
      if (mergeFails) throw Object.assign(new Error('gh failed'), { stderr: mergeFails })
    },
    updateBranch: async (number) => calls.updated.push(number),
    commentOnce: async (number, mark, body) => {
      if (posted.has(mark)) return false
      posted.add(mark)
      calls.comments.push({ number, mark, body })
      return true
    },
    dispatchBuild: async (ref) => calls.dispatched.push(ref),
  }
}

const silent = () => {}

test('a round merges the first ready pull request, at the commit it verified', async () => {
  const api = fakeApi({ open: [pr({ number: 709 }), pr({ number: 844, head: 'deadbee' })], detailsFor: (p) => (p.number === 709 ? details({ checkRuns: [...GREEN_CHECKS, { name: 'lint', status: 'completed', conclusion: 'failure' }] }) : details()) })

  const result = await runQueue(api, { log: silent })

  assert.equal(result.outcome, 'merged')
  assert.deepEqual(api.calls.merged, [{ number: 844, sha: 'deadbee' }])
  // "blocked" is a required review, which the queue supplies before merging.
  assert.deepEqual(api.calls.approved, [844])
})

test('a dry run decides everything and does nothing', async () => {
  const api = fakeApi({ open: [pr()], detailsFor: () => details() })

  const result = await runQueue(api, { dryRun: true, log: silent })

  assert.equal(result.outcome, 'dry-run')
  assert.deepEqual(api.calls.merged, [])
  assert.deepEqual(api.calls.approved, [])
  assert.match(result.summary, /Would merge/)
})

test('nothing mergeable means nothing is touched', async () => {
  const api = fakeApi({ open: [pr()], detailsFor: () => details({ commitMessages: [commitMessage('major')] }) })

  const result = await runQueue(api, { log: silent })

  assert.equal(result.outcome, 'idle')
  assert.deepEqual(api.calls.merged, [])
})

test('a refused merge is explained on the pull request, once per commit', async () => {
  const refusal = 'HTTP 405: At least 1 approving review is required by reviewers with write access.'
  const open = [pr()]
  const api = fakeApi({ open, detailsFor: () => details(), mergeFails: refusal })

  const first = await runQueue(api, { log: silent })
  const second = await runQueue(api, { log: silent })

  assert.equal(first.outcome, 'refused')
  assert.equal(second.outcome, 'refused')
  assert.equal(api.calls.comments.length, 1, 'a run every half hour must not become a comment thread')
  assert.match(api.calls.comments[0].body, /approving review/)
  assert.match(api.calls.comments[0].body, /MERGE_QUEUE_TOKEN/)
  assert.match(first.summary, /refused/)
})

test('a refusal moves on to the next ready pull request instead of stopping', async () => {
  // #845 bumps `.github/workflows/**`, which a GitHub App may not write without
  // the Workflows permission: GitHub answers `Repository rule violations found`
  // every round, forever. Stopping there queued #846, #847 and #848 behind a
  // pull request that could never merge.
  const open = [pr({ number: 845, head: 'aaa' }), pr({ number: 846, head: 'bbb' })]
  const api = fakeApi({
    open,
    detailsFor: () => details(),
    mergeFails: 'gh: Repository rule violations found',
  })

  // Only #845 is refused; #846 merges.
  const realMerge = api.merge
  api.merge = async (number, sha) => {
    if (number === 845) return realMerge(number, sha)
    api.calls.merged.push({ number, sha })
  }

  const result = await runQueue(api, { log: silent })

  assert.equal(result.outcome, 'merged')
  assert.deepEqual(api.calls.merged, [{ number: 845, sha: 'aaa' }, { number: 846, sha: 'bbb' }])
  assert.equal(api.calls.comments.length, 1, 'the one that was refused is explained')
  assert.equal(api.calls.comments[0].number, 845)
  assert.match(result.summary, /#845 was refused/)
})

test('when every ready pull request is refused, each is explained exactly once', async () => {
  const api = fakeApi({
    open: [pr({ number: 845, head: 'aaa' }), pr({ number: 846, head: 'bbb' })],
    detailsFor: () => details(),
    mergeFails: 'gh: Repository rule violations found',
  })

  const result = await runQueue(api, { log: silent })

  assert.equal(result.outcome, 'refused')
  assert.deepEqual(api.calls.merged.map((m) => m.number), [845, 846])
  assert.deepEqual(api.calls.comments.map((c) => c.number), [845, 846])
})

test('a GITHUB_TOKEN merge asks for the build its own push cannot start; a real token does not', async () => {
  const withFallback = fakeApi({ open: [pr()], detailsFor: () => details() })
  await runQueue(withFallback, { tokenKind: 'github-token', log: silent })
  assert.deepEqual(withFallback.calls.dispatched, ['main'])

  const withToken = fakeApi({ open: [pr()], detailsFor: () => details() })
  await runQueue(withToken, { tokenKind: 'merge-queue-token', log: silent })
  assert.deepEqual(withToken.calls.dispatched, [])
})

test('strict mode updates the branch instead of merging a build that predates the base', async () => {
  const api = fakeApi({ open: [pr()], detailsFor: () => details({ behindBy: 3 }) })

  const result = await runQueue(api, { requireUpToDate: true, log: silent })

  assert.equal(result.outcome, 'updated')
  assert.deepEqual(api.calls.updated, [844])
  assert.deepEqual(api.calls.merged, [])
})

// ---------------------------------------------------------------------------
// The workflow's wake-ups. This is a transcription test in the spirit of
// check-ci-lanes.mjs, and it exists because the failure it catches is silent:
// the queue's first two scheduled rounds (17:37 and 18:07) never ran, the
// workflow stayed `active`, no run went red, and eleven green pull requests
// simply sat there. Nothing about a queue that has stopped looks broken, so the
// property worth pinning is that the cron is not its only clock.
// ---------------------------------------------------------------------------

const WORKFLOW = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.github', 'workflows', 'dependabot-merge-queue.yaml'),
  'utf8',
)

test('a merge to the base branch wakes the queue, so it never waits only on cron', () => {
  assert.match(WORKFLOW, /push:\s*\n\s*branches:\s*\n\s*- main/)
})

test('the queue wakes for a Build on main as well as on a Dependabot branch', () => {
  // main is how it chains: its own merge push is made with GITHUB_TOKEN and
  // starts nothing, so the Build it dispatches is the only signal that a merge
  // happened. Drop this and the queue merges once per cron round and no faster.
  const condition = WORKFLOW.match(/if: >-\n([\s\S]*?)\n {4}runs-on:/)[1]

  assert.match(condition, /startsWith\(github\.event\.workflow_run\.head_branch, 'dependabot\/'\)/)
  assert.match(condition, /github\.event\.workflow_run\.head_branch == 'main'/)
})

test('the cron is still there as the floor under both', () => {
  assert.match(WORKFLOW, /schedule:\s*\n\s*- cron: '[^']+'/)
})

test('the queue reaches for the App token first, the PAT second, GITHUB_TOKEN last', () => {
  // The order is the whole point: only the App keeps the automation
  // distinguishable from a person and its pushes able to start a build. Losing
  // a rung would silently demote every merge to a worse identity.
  const token = WORKFLOW.match(/GH_TOKEN: (.+)/)[1]

  assert.match(token, /env\.MERGE_QUEUE_GH_TOKEN \|\| secrets\.MERGE_QUEUE_TOKEN \|\| github\.token/)
})
