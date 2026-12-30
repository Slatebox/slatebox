// "Ready to merge" (owner 2026-12-07, after merging Slatebox/slatebox#86 that Sync to GitHub opened: "how would a
// user know to do this?"). Before this, nothing told a person a pull request was waiting. Now:
//   1. the bell: one notification when a sync pull request opens ("Your architecture diagrams are ready to merge:
//      pull request #86 in Slatebox/slatebox"), its link the pull request, its second action the recipe; again
//      only when it got new changes and waited more than a day since (never one per push);
//   2. the call to action "Waiting for you: pull request #86 · Review and merge on GitHub ↗" on the recipe card,
//      the "Synced: …" chip panel and the "Kept up to date by" row;
//   3. merged (the webhook, or found on the next run): "Merged ✓ <date>", the call to action gone, the
//      notification read and resolved, one line "Pull request #86 merged; diagrams are in main";
//   4. Ask Slatebox: "do I need to merge anything?" answers with the same card and link;
//   5. the install wizard says once, after Turn on, who merges and where Slatebox tells them.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-pr-ready.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { KEEPER, REMIND_AFTER_MS, createPrWaiting, pullRequestWrite, reminderDue } from '../enterprise/server/recipes/pr-waiting.mjs'
import { MERGE_HINT, mergeQuestion, mergedLine, mergedNoticeText, pullRequestCall, readyToMergeText, shownPullRequest, waitingLine } from '../web/app/imports/api/common/pr-ready-words.mjs'
import { messageLinks } from '../web/app/imports/ui/components/messageLinks.mjs'
import { maintainedRows, recipePullRequest, syncedState } from '../enterprise/client/recipes/recipesModel.mjs'
import { mergeHint } from '../enterprise/client/recipes/install/wizardModel.mjs'
import { matchFacilitationIntent } from '../web/app/imports/api/common/chat-intents/facilitation-match.mjs'
import { pullRequestsWaiting, startIntent } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'
import { ROWS } from './conversational-parity.table.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const DAY = 24 * 60 * 60 * 1000
const T0 = Date.UTC(2026, 11, 7, 15, 0, 0)

// ── a small in-memory Mongo for the keeper, its source recipe, its runs and the bell ───────────────
// a path through an array reads every element's value (Mongo's 'writes.kind')
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : Array.isArray(v) && !/^\d+$/.test(k) ? v.map((x) => x?.[k]) : v[k]), doc)
function matches(doc, q) {
  return Object.entries(q).every(([k, want]) => {
    if (k === '$and') return want.every((part) => matches(doc, part))
    const have = get(doc, k)
    if (want && typeof want === 'object' && !Array.isArray(want)) {
      if ('$in' in want) return want.$in.includes(have)
      if ('$lte' in want) return have <= want.$lte
      if ('$exists' in want) return (have !== undefined) === want.$exists
      if ('$ne' in want) return have !== want.$ne
    }
    return Array.isArray(have) && !Array.isArray(want) ? have.includes(want) : have === want
  })
}
function setPath(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
function collection(rows = []) {
  return {
    rows,
    async findOne(q) { return rows.find((r) => matches(r, q)) || null },
    find(q) { return { toArray: async () => rows.filter((r) => matches(r, q)).map((r) => structuredClone(r)) } },
    async updateOne(q, u) { const r = rows.find((x) => matches(x, q)); if (r) for (const [k, v] of Object.entries(u.$set)) setPath(r, k, structuredClone(v)) },
    async updateMany(q, u) { for (const r of rows.filter((x) => matches(x, q))) for (const [k, v] of Object.entries(u.$set)) setPath(r, k, structuredClone(v)) },
  }
}

function world({ pull = null, canSee = null } = {}) {
  let now = T0
  const instances = collection([
    { _id: 'k1', recipeId: KEEPER, ownerId: 'u1', projectId: 'p1', config: { repo: 'Slatebox/slatebox', branch: 'slatebox/architecture' }, sourceIds: ['src1'], lastRun: { runId: 'run1' } },
    { _id: 'src1', recipeId: 'github-architecture', ownerId: 'u1', projectId: 'p1', name: 'Living architecture: code' },
  ])
  const runs = collection([])
  const bell = []
  const notices = []
  const pulls = []
  const pr = createPrWaiting({
    instances, runs, clock: () => now,
    messages: {
      insert: async (doc) => { bell.push({ _id: `m${bell.length + 1}`, ...structuredClone(doc) }) },
      update: async (q, set) => { for (const m of bell.filter((x) => matches(x, q))) Object.assign(m, set) },
    },
    notice: async (instanceId, userId, text) => { notices.push({ instanceId, userId, text }) },
    pullState: async (keeper, number) => { pulls.push(number); return typeof pull === 'function' ? pull(number) : pull },
    recipePath: (i) => `/projects/${i.projectId}?tab=recipes&recipe=${i._id}`,
    ...(canSee && { canSee }),
  })
  const keeper = () => instances.rows.find((r) => r._id === 'k1')
  const source = () => instances.rows.find((r) => r._id === 'src1')
  let n = 0
  async function run(writes) {
    n += 1
    const id = `run${n}`
    runs.rows.push({ _id: id, writes })
    keeper().lastRun = { runId: id }
    return pr.afterRun(structuredClone(keeper()))
  }
  return { pr, instances, runsRows: runs.rows, bell, notices, pulls, keeper, source, run, later: (ms) => { now += ms }, now: () => now }
}
const opened = (number = 86, commit = 'abc1234') => [{ kind: 'github.pull_request', state: 'done', ref: String(number), ...(commit && { commit }) }]

test('the words: the bell, the call to action, merged, the notice and the wizard hint', () => {
  const pr = { number: 86, repo: 'Slatebox/slatebox' }
  assert.equal(readyToMergeText(pr), 'Your architecture diagrams are ready to merge: pull request #86 in Slatebox/slatebox')
  assert.equal(waitingLine(pr), 'Waiting for you: pull request #86 · Review and merge on GitHub ↗')
  assert.equal(mergedNoticeText({ ...pr, base: 'main' }), 'Pull request #86 merged; diagrams are in main')
  assert.equal(mergedLine({ mergedAt: '2026-12-07T15:00:00Z' }, { timeZone: 'UTC' }), 'Merged ✓ Dec 7')
  assert.equal(MERGE_HINT, 'When diagrams change, Slatebox opens a pull request and tells you here. You review and merge it on GitHub.')
  const shown = shownPullRequest({ ...pr, state: 'open', openedAt: T0 })
  assert.equal(shown.url, 'https://github.com/Slatebox/slatebox/pull/86')
  assert.deepEqual(pullRequestCall(shown), { kind: 'waiting', text: waitingLine(pr), url: shown.url, number: 86 })
  assert.equal(pullRequestCall({ ...pr, state: 'closed' }), null, 'closed without merging: no call to action')
  assert.equal(pullRequestCall(null), null)
})

test('1. bell: one notification when the pull request opens, with the pull request and the recipe', async () => {
  const w = world()
  const pr = await w.run(opened())
  assert.equal(pr.state, 'open')
  assert.equal(w.bell.length, 1)
  const [note] = w.bell
  assert.equal(note.userId, 'u1', 'the person the recipe runs for')
  assert.equal(note.type, 'system')
  assert.equal(note.read, false)
  assert.equal(note.text, 'Your architecture diagrams are ready to merge: pull request #86 in Slatebox/slatebox')
  assert.deepEqual(messageLinks(note), {
    primary: { url: 'https://github.com/Slatebox/slatebox/pull/86', external: true },
    secondary: { label: 'Open recipe', url: '/projects/p1?tab=recipes&recipe=src1' },
    resolved: null,
  })
  assert.equal(w.keeper().pullRequest.number, 86)
  assert.equal(w.source().syncPullRequest.number, 86, 'the recipe it syncs for carries it too (its card)')
})

test('1. bell: never one per push; again only after new changes and more than a day', async () => {
  const w = world({ pull: { state: 'open' } })
  await w.run(opened())
  for (let k = 0; k < 5; k += 1) { w.later(60 * 60 * 1000); await w.run(opened(86, `c${k}`)) }
  assert.equal(w.bell.length, 1, 'five pushes within a day: still the one notification')
  w.later(DAY)
  assert.equal(await w.pr.sweep(), 1, 'new changes, a day since the last notification: one reminder')
  assert.equal(w.bell.length, 2)
  assert.equal(w.bell[0].read, true, 'the reminder takes the earlier one\'s place')
  assert.equal(w.bell[1].read, false)
  w.later(2 * DAY)
  assert.equal(await w.pr.sweep(), 0, 'no new changes since: no more reminders')
  await w.run([{ kind: 'github.pull_request', state: 'done', ref: '86' }])
  w.later(DAY)
  assert.equal(await w.pr.sweep(), 0, 'a run that changed nothing is not a new change')
  assert.equal(reminderDue({ state: 'open', changedAt: 5, toldChangeAt: 1, toldAt: 0 }, REMIND_AFTER_MS - 1), false)
  assert.equal(reminderDue({ state: 'open', changedAt: 5, toldChangeAt: 1, toldAt: 0 }, REMIND_AFTER_MS), true)
})

test('2. a file somebody changed where the pull request goes: said in plain words everywhere, until it is settled', async () => {
  const lead = 'Waiting for you: pull request #86 · '
  const words = (pr) => waitingLine({ number: 86, repo: 'Slatebox/slatebox', ...pr })
  const one = { stuck: ['docs/a.mmd'], onto: 'main' }
  assert.equal(words(one), `${lead}Someone changed docs/a.mmd on main. Merge or close this pull request on GitHub; the next save starts a fresh one. ↗`)
  assert.match(words({ stuck: ['docs/a.mmd', 'docs/b.mmd'] }), /Someone changed docs\/a\.mmd and docs\/b\.mmd on the default branch\./)
  assert.match(words({ stuck: ['a/1', 'a/2', 'a/3', 'a/4'] }), /Someone changed a\/1, a\/2, a\/3 and 1 more file on/)
  assert.match(words({ stuck: ['*'], onto: 'main' }), /The same files changed on main, so GitHub can't merge it as it is\. Merge or close/)
  const put = { replaced: ['docs/SPEC.md'], onto: 'main' }
  assert.equal(words(put), `${lead}Someone had changed docs/SPEC.md on main, and merging puts Slatebox's newest text in its place. Look before you merge. ↗`)
  let pull = { state: 'open', mergeable: true, base: 'main' }
  const w = world({ pull: () => pull })
  const write = (extra) => ({ kind: 'github.pull_request', state: 'done', ref: '86', ...extra })
  await w.run([write({ commit: 'c1' }), write(one)])
  assert.equal(w.bell[0].text, 'Pull request #86 in Slatebox/slatebox: Someone changed docs/a.mmd on main. Merge or close this pull request on GitHub; the next save starts a fresh one.', 'the bell never says it is ready to merge')
  const card = recipePullRequest(w.source())
  assert.deepEqual([card.kind, card.text, card.url], ['waiting', words(one), 'https://github.com/Slatebox/slatebox/pull/86'])
  assert.deepEqual(shownPullRequest(w.source().syncPullRequest).stuck, ['docs/a.mmd'])
  // nothing to write: GitHub is asked, and a settled one is ready again
  pull = { state: 'open', mergeable: null, base: 'main' }
  await w.run([])
  assert.deepEqual(w.keeper().pullRequest.stuck, ['docs/a.mmd'], 'GitHub has not worked it out: as it was')
  pull = { ...pull, mergeable: true }
  await w.run([])
  assert.equal(recipePullRequest(w.source()).text, waitingLine({ number: 86 }))
  // it got stuck while there was nothing to write
  pull = { ...pull, mergeable: false }
  await w.run([])
  assert.equal(recipePullRequest(w.source()).text, words({ stuck: ['*'], onto: 'main' }))
  // the next write brought main in, over somebody's edit of a file only Slatebox makes: said while it is open
  await w.run([write({ commit: 'c2', ...put })])
  pull = { ...pull, mergeable: true }
  await w.run([])
  assert.equal(recipePullRequest(w.source()).text, words(put))
  await w.run(opened())
  assert.equal(recipePullRequest(w.source()).text, waitingLine({ number: 86 }))
})

test('3. merged by webhook: Merged, the notification resolved, one notice, no call to action', async () => {
  const w = world()
  await w.run(opened())
  assert.equal(await w.pr.closed({ selector: {}, repo: 'Slatebox/slatebox', number: 86, merged: true, base: 'main' }), 1)
  const pr = w.keeper().pullRequest
  assert.equal(pr.state, 'merged')
  assert.equal(pr.mergedAt, w.now())
  assert.equal(w.source().syncPullRequest.state, 'merged')
  assert.equal(pullRequestCall(pr, { timeZone: 'UTC' }).text, 'Merged ✓ Dec 7')
  assert.equal(w.bell[0].read, true)
  assert.equal(w.bell[0].resolved, 'merged')
  assert.deepEqual(messageLinks(w.bell[0]).resolved, 'merged')
  assert.equal(w.bell[0].details, 'Pull request #86 merged; diagrams are in main')
  assert.deepEqual([...new Set(w.notices.map((x) => x.text))], ['Pull request #86 merged; diagrams are in main'])
  assert.deepEqual(w.notices.map((x) => x.instanceId), ['k1', 'src1'])
  assert.equal(await w.pr.closed({ selector: {}, repo: 'Slatebox/slatebox', number: 86, merged: true }), 0, 'a second delivery changes nothing')
  assert.equal(w.notices.length, 2)
  assert.equal(await w.pr.closed({ selector: {}, repo: 'Other/repo', number: 86, merged: true }), 0, 'another repository\'s #86 is not this one')
})

test('3. closed without merging: the call to action goes, the notification is resolved, no merged notice', async () => {
  const w = world()
  await w.run(opened())
  await w.pr.closed({ selector: {}, repo: 'Slatebox/slatebox', number: 86, merged: false })
  assert.equal(w.keeper().pullRequest.state, 'closed')
  assert.equal(pullRequestCall(w.keeper().pullRequest), null)
  assert.equal(w.bell[0].resolved, 'closed')
  assert.equal(w.notices.length, 0)
})

test('3. merged, found on the next run (no webhook): settled, then the next pull request is told about', async () => {
  const w = world({ pull: (n) => (n === 86 ? { state: 'merged', base: 'main', mergedAt: '2026-12-07T16:00:00Z' } : { state: 'open' }) })
  await w.run(opened())
  w.later(60 * 60 * 1000)
  await w.run([]) // the push of the merge: nothing written
  assert.deepEqual(w.pulls, [86], 'GitHub is asked once, about the one it told about')
  assert.equal(w.keeper().pullRequest.state, 'merged')
  assert.equal(w.bell[0].resolved, 'merged')
  assert.equal(w.notices[0].text, 'Pull request #86 merged; diagrams are in main')
  await w.run(opened(91))
  assert.equal(w.keeper().pullRequest.number, 91)
  assert.equal(w.bell.length, 2)
  assert.equal(w.bell[1].text, 'Your architecture diagrams are ready to merge: pull request #91 in Slatebox/slatebox')
})

test('permissions: the bell only for a person who can still see the project; a take-over still resolves the first notification', async () => {
  // the owner loses the project between the run and the reminder: no reminder
  const access = new Set(['u1:p1'])
  const w = world({ pull: { state: 'open' }, canSee: async (userId, projectId) => access.has(`${userId}:${projectId}`) })
  await w.run(opened())
  assert.equal(w.bell.length, 1)
  w.later(60 * 60 * 1000)
  await w.run(opened(86, 'c2'))
  access.delete('u1:p1')
  w.later(DAY)
  await w.pr.sweep()
  assert.equal(w.bell.length, 1, 'no reminder to a person who can no longer see the project')
  // a keeper stopped for lost access tells nobody, even if the check would pass
  access.add('u1:p1')
  w.keeper().state = 'blocked_access'
  w.later(DAY)
  w.keeper().pullRequest.changedAt = w.now()
  await w.pr.sweep()
  assert.equal(w.bell.length, 1, 'a keeper stopped for lost access sends no reminder')
  // someone else takes it over: the merge still resolves the notification its first person got
  w.keeper().state = 'active'
  w.keeper().ownerId = 'u2'
  await w.pr.closed({ selector: {}, repo: 'Slatebox/slatebox', number: 86, merged: true, base: 'main' })
  assert.equal(w.bell[0].userId, 'u1')
  assert.equal(w.bell[0].resolved, 'merged', 'the first person\'s notification shows Merged after a take-over')
})

test('only a done pull request write counts; other recipes and commits are not touched', async () => {
  assert.equal(pullRequestWrite({ writes: [{ kind: 'github.pull_request', state: 'refused' }] }), null)
  assert.equal(pullRequestWrite({ writes: [{ kind: 'github.commit', state: 'done', commit: 'abc' }] }), null)
  assert.deepEqual(pullRequestWrite({ writes: opened(7) }), { number: 7, changed: true })
  const w = world()
  assert.equal(await w.pr.afterRun({ _id: 'x', recipeId: 'github-architecture', lastRun: { runId: 'r' } }), null)
  assert.equal(w.bell.length, 0)
})

test('a pull request from before this shipped: recorded silently, merged shows Merged, never a late "ready to merge"', async () => {
  // #86 merged before the deploy (owner 2026-12-07): the keeper has no pullRequest yet; a run wrote #86, and the
  // run after the merge (its last run) wrote nothing
  const w = world({ pull: (n) => (n === 86 ? { state: 'merged', base: 'main', mergedAt: '2026-12-07T13:20:00Z' } : { state: 'open' }) })
  w.instances.rows.push(
    { _id: 'k2', recipeId: KEEPER, ownerId: 'u1', projectId: 'p1', config: { repo: 'Slatebox/other' }, sourceIds: [], lastRun: { runId: 'old2' } },
    { _id: 'k3', recipeId: KEEPER, ownerId: 'u1', projectId: 'p1', config: { repo: 'Slatebox/third' }, sourceIds: [], lastRun: { runId: 'old3' } },
    { _id: 'k4', recipeId: KEEPER, ownerId: 'u1', projectId: 'p1', state: 'deleted', config: { repo: 'Slatebox/gone' }, sourceIds: [], lastRun: { runId: 'old1' } },
  )
  w.instances.rows.find((r) => r._id === 'k1').lastRun = { runId: 'after1' }
  w.runsRows.push({ _id: 'old1', instanceId: 'k1', writes: opened(86) }, { _id: 'after1', instanceId: 'k1', writes: [] }, { _id: 'old2', writes: opened(12) }, { _id: 'old3', writes: [{ kind: 'github.commit', state: 'done', commit: 'abc' }] })
  assert.equal(await w.pr.adopt(), 2)
  assert.equal(w.keeper().pullRequest.state, 'merged')
  assert.equal(w.keeper().pullRequest.mergedAt, Date.parse('2026-12-07T13:20:00Z'))
  assert.equal(w.source().syncPullRequest.state, 'merged')
  assert.equal(pullRequestCall(w.keeper().pullRequest, { timeZone: 'UTC' }).text, 'Merged ✓ Dec 7')
  const k2 = w.instances.rows.find((r) => r._id === 'k2').pullRequest
  assert.equal(k2.state, 'open')
  assert.equal(pullRequestCall(k2).kind, 'waiting')
  assert.equal(w.instances.rows.find((r) => r._id === 'k3').pullRequest, null, 'a commit, not a pull request: none recorded')
  assert.equal(w.instances.rows.find((r) => r._id === 'k4').pullRequest, undefined, 'a deleted keeper is left alone')
  assert.equal(w.bell.length, 0, 'no bell for #86 merged, nor a late one for #12')
  assert.equal(w.notices.length, 0, 'no merged notice either')
  assert.equal(await w.pr.adopt(), 0, 'adopted once')
  w.later(2 * DAY)
  assert.equal(await w.pr.sweep(), 0, 'an adopted open pull request with no new changes gets no reminder')
  assert.equal(w.bell.length, 0)
})

test('the server wiring: webhook closed, the run, the sweep, and what each place reads', () => {
  const meteor = read('enterprise/server/recipes/meteor.js')
  assert.match(meteor, /event\?\.event === 'github\.pull_request' && event\.action === 'closed'[\s\S]{0,200}prWaiting\.closed\(\{ selector, repo: event\.repo, number: event\.number, merged: event\.merged, base: event\.baseRef \}\)/)
  assert.match(meteor, /instance\?\.recipeId === SYNC_KEEPER\) await prWaiting\.afterRun\(instance\)/)
  assert.match(meteor, /await prWaiting\.sweep\(\)/)
  assert.match(meteor, /await prWaiting\.adopt\(\)/, 'a pull request from before this shipped is recorded silently')
  assert.match(meteor, /'repoSync\.mode': 1, pullRequest: 1, syncPullRequest: 1 \}/, 'the Recipes tab\'s cards get it live')
  assert.doesNotMatch(read('enterprise/server/recipes/pr-waiting.mjs'), /sendEmail|Email\.send|createPauseMailer|tellOwner/, 'in-app only')
  const service = read('enterprise/server/recipes/service.mjs')
  assert.match(service, /pullRequest: shownPullRequest\(instance\.pullRequest\),/, 'recipes.syncedOn (the chip panel)')
  assert.match(service, /pullRequest: shownPullRequest\(instance\.pullRequest \|\| instance\.syncPullRequest\),/, 'recipes.notesOn (Kept up to date by)')
  assert.match(service, /\{ pullRequest: shownPullRequest\(instance\.pullRequest \|\| instance\.syncPullRequest\) \}/, 'recipes.list / get (agents and Ask Slatebox)')
  assert.match(read('enterprise/server/recipes/repo-sync.mjs'), /last, pullRequest,/, 'recipes.repoSyncStatus')
  assert.match(read('enterprise/server/recipes/schemas.mjs'), /pullRequest: \{ \.\.\.pullRequestOutput/)
})

test('2. the call to action on the recipe card, the chip panel and the Kept up to date row', async () => {
  const open = shownPullRequest({ number: 86, repo: 'Slatebox/slatebox', state: 'open' })
  assert.equal(recipePullRequest({ syncPullRequest: { number: 86, repo: 'Slatebox/slatebox', state: 'open' } }).text, 'Waiting for you: pull request #86 · Review and merge on GitHub ↗')
  assert.equal(recipePullRequest({}), null)
  const [row] = maintainedRows([{ instanceId: 'src1', name: 'Living architecture: code', noteIds: ['n1'], projectId: 'p1', pullRequest: open }])
  assert.equal(row.pullRequest.text, 'Waiting for you: pull request #86 · Review and merge on GitHub ↗')
  assert.equal(syncedState({ state: 'active', pullRequest: open }), 'Changes wait in the pull request for a review.')
  const { default: PullRequestCall } = await import('../enterprise/client/recipes/PullRequestCall.jsx')
  const html = renderToStaticMarkup(React.createElement(PullRequestCall, { call: pullRequestCall(open) }))
  assert.match(html, /href="https:\/\/github\.com\/Slatebox\/slatebox\/pull\/86"/)
  assert.match(html, /target="_blank"/)
  assert.match(html, /Waiting for you: pull request #86 · Review and merge on GitHub ↗/)
  assert.match(renderToStaticMarkup(React.createElement(PullRequestCall, { call: pullRequestCall({ ...open, state: 'merged', mergedAt: '2026-12-07T15:00:00Z' }, { timeZone: 'UTC' }) })), /Merged ✓ Dec 7/)
  assert.equal(renderToStaticMarkup(React.createElement(PullRequestCall, { call: null })), '')
  assert.match(read('enterprise/client/recipes/ProjectRecipes.jsx'), /<PullRequestCall call=\{recipePullRequest\(instance\)\} id=\{instance\._id\} \/>/)
  assert.match(read('enterprise/client/recipes/SyncedWithRepo.jsx'), /<PullRequestCall call=\{pullRequestCall\(s\.pullRequest\)\} id=\{s\.instanceId\} \/>/)
  assert.match(read('enterprise/client/recipes/MaintainedNotes.jsx'), /<PullRequestCall call=\{r\.pullRequest\} id=\{r\.instanceId\} \/>/)
})

test('1. the bell opens a pull request on GitHub, and nothing else outside the app', () => {
  assert.deepEqual(messageLinks({ action: { type: 'link', url: '/projects/p1?tab=recipes' } }).primary, { url: '/projects/p1?tab=recipes', external: false })
  for (const url of ['https://evil.example/pull/1', 'https://github.com/a/b/issues/1', '//github.com/a/b/pull/1', 'javascript:alert(1)']) {
    assert.equal(messageLinks({ action: { type: 'link', url } }).primary, null, url)
  }
  assert.equal(messageLinks({ action: { type: 'link', url: '/x' }, secondary: { label: 'Open', url: 'https://evil.example' } }).secondary, null)
  const menu = read('web/app/imports/ui/components/MessagesMenu.jsx')
  assert.match(menu, /messageLinks\(message\)/)
  assert.match(menu, /target="_blank" rel="noopener noreferrer"/)
  assert.match(menu, /data-message-secondary=""/)
  assert.match(menu, /data-message-resolved=\{links\.resolved\}/)
})

test('4. Ask Slatebox: "do I need to merge anything?" answers with the same call to action', async () => {
  for (const words of ['do I need to merge anything?', 'is there a pull request waiting?', 'Is there a PR waiting for me', 'anything to merge?']) {
    assert.equal(matchFacilitationIntent(words)?.intent, 'recipes.pullRequestsWaiting', words)
  }
  for (const words of ['merge these notes', 'draw how we merge pull requests', 'make a recipe that merges pull requests']) assert.notEqual(matchFacilitationIntent(words)?.intent, 'recipes.pullRequestsWaiting', words)
  assert.equal(mergeQuestion('do I need to merge anything into the slate and draw a flow'), null)
  const pr = shownPullRequest({ number: 86, repo: 'Slatebox/slatebox', state: 'open' })
  const ctx = (recipes) => ({ typed: true, shareId: 's1', slate: { projectId: 'p1' }, call: async (id) => (id === 'recipes.list' ? { recipes } : {}) })
  const both = [{ instanceId: 'src1', name: 'Living architecture: code', pullRequest: pr }, { instanceId: 'src2', name: 'Living architecture: infrastructure', pullRequest: pr }, { instanceId: 'r3', name: 'Roadmap' }]
  assert.equal(pullRequestsWaiting(both).length, 1, 'one pull request two recipes share is named once')
  const out = await startIntent(matchFacilitationIntent('do I need to merge anything?'), ctx(both))
  assert.equal(out.reply, 'Yes: pull request #86 in Slatebox/slatebox is waiting for you. Review and merge it on GitHub.')
  assert.equal(out.card.kind, 'repo-sync')
  assert.equal(out.card.mode, 'waiting')
  const { default: RepoSyncCard } = await import('../web/app/imports/ui/components/chat-cards/RepoSyncCard.jsx')
  const html = renderToStaticMarkup(React.createElement(RepoSyncCard, { card: out.card, busy: false, onPress: () => {} }))
  assert.match(html, /Waiting for you: pull request #86 · Review and merge on GitHub ↗/)
  assert.match(html, /href="https:\/\/github\.com\/Slatebox\/slatebox\/pull\/86"/)
  const none = await startIntent(matchFacilitationIntent('is there a pull request waiting?'), ctx([{ instanceId: 'r3', name: 'Roadmap' }]))
  assert.equal(none.reply, 'Nothing to merge. No pull request from Slatebox is waiting for you in this project.')
  // a status card says it too
  const status = renderToStaticMarkup(React.createElement(RepoSyncCard, { card: { kind: 'repo-sync', mode: 'status', instanceId: 'src1', name: 'Code', view: { on: true, repo: 'Slatebox/slatebox', state: 'ok', pullRequest: pr } }, busy: false, onPress: () => {} }))
  assert.match(status, /Waiting for you: pull request #86/)
  // parity rows
  const rows = ROWS.filter((r) => r.askIntent === 'recipes.pullRequestsWaiting')
  assert.ok(rows.length >= 3, 'the card, the slate and the bell each have a row')
  for (const r of rows) assert.ok(r.mcpTool && r.actionId, r.uiAction)
})

test('5. the install wizard says once, after Turn on, who merges and where Slatebox tells them', () => {
  assert.equal(mergeHint({ repoSync: { on: true, repo: 'acme/web', mode: 'pull_request' } }), MERGE_HINT)
  assert.equal(mergeHint({ repoSync: { on: true, repo: 'acme/web' } }), MERGE_HINT, 'a pull request is the default')
  assert.equal(mergeHint({ repoSync: { on: true, repo: 'acme/web', mode: 'branch' } }), null, 'commits to a branch: nothing to merge')
  assert.equal(mergeHint({ repoSync: { on: false } }), null)
  const turnOn = read('enterprise/client/recipes/install/steps/TurnOn.jsx')
  assert.match(turnOn, /const merge = mergeHint\(view\)/)
  assert.match(turnOn, /data-install-merge-hint="">\{merge\}/)
  assert.equal(turnOn.match(/mergeHint\(/g).length, 1, 'said once')
})
