// A pull request Slatebox keeps open can always be merged, whatever happens in the repository meanwhile: it was
// squashed and its branch kept, the same files changed on the default branch, a person committed to its branch.
// Over the shared write path (perform.mjs, rejoin.mjs) and Sync to GitHub's own run.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-kept-pull.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { REPO_SYNC_ERRORS } from '../enterprise/common/recipes/repo-sync.mjs'
import recipe from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { createGithubClient } from '../enterprise/server/recipes/vendors/github/client.mjs'
import { GITHUB_WRITE_KINDS, performWrite } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createTestContext, memoryLedger } from './fakes/github-recipe-context.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const drawn = (text) => diagramPlans(parseMermaid(text), { origin: { x: 0, y: 0 } }).plans.reduce((s, plan) => applyPlanToJSON(s, { message: 'x', ...plan }, { userMessage: 'x', requireMatches: true }).slate, { options: { name: 'Plan' }, nodes: [] })

const REPO = 'acme/web'
const BRANCH = 'slatebox/architecture'
const DIR = 'docs/architecture/'
const kept = (text) => `<!-- Kept by Slatebox from the slate "Plan". -->\n\n${text}\n`
const grant = { scope: { repos: [REPO], branchPrefix: BRANCH, paths: [`${DIR}**`] } }

function world() {
  const github = createFakeGithub()
  github.addRepo(REPO, { files: { 'README.md': '# web\n', 'src/app.js': 'one\n', [`${DIR}people.md`]: 'a person keeps this\n', [`${DIR}deep/notes.txt`]: 'n\n' } })
  const client = createGithubClient({ fetch: github.fetch, installationId: '42', token: async () => 't' })
  const repo = () => github.repos.get(REPO)
  const at = (branch) => repo().commits.get(repo().branches.get(branch))
  const write = (files, body = {}) => performWrite(client, {
    kind: 'github.pull_request', target: { repo: REPO, branch: `refs/heads/${BRANCH}` },
    body: { files: Object.entries(files).map(([path, content]) => (content === null ? { path: DIR + path, remove: true } : { path: DIR + path, content })), title: 'Update architecture diagrams', message: 'Update architecture diagrams', trailer: 'Slatebox-Recipe-Run: r1', ...body },
  }, { grant })
  const onMain = (changes, message = 'Later work') => github.commit(REPO, { changes, message })
  const person = (changes, extra = {}) => github.commit(REPO, { branch: BRANCH, changes, message: 'By hand', ...extra })
  /** Every commit a branch holds. */
  const holds = (branch) => {
    const seen = new Set()
    const next = [repo().branches.get(branch)]
    while (next.length) { const sha = next.pop(); if (sha && !seen.has(sha)) { seen.add(sha); next.push(...repo().commits.get(sha).parents) } }
    return seen
  }
  const clean = (number) => assert.deepEqual(github.conflictsOf(REPO, Number(number)), [])
  return { github, client, repo, at, write, onMain, person, holds, clean, text: (path, branch = BRANCH) => at(branch).files.get(DIR + path) }
}
const forced = (w) => w.github.calls.filter((c) => c.method === 'PATCH' && /\/git\/refs\//.test(c.path) && c.body?.force)

test('squashed and its branch kept: the next pull request can be merged and shows only what is new', async () => {
  const w = world()
  const first = await w.write({ 'a.mmd': kept('one'), 'b.mmd': kept('b') })
  w.person({ [`${DIR}b.mmd`]: kept('b, by hand') })
  w.github.squash(REPO, Number(first.ref))
  w.onMain({ 'src/app.js': 'two\n' })
  const before = w.repo().branches.get(BRANCH)
  const second = await w.write({ 'a.mmd': kept('two') })
  assert.equal(second.opened, true)
  w.clean(second.ref)
  const head = w.at(BRANCH)
  assert.deepEqual(head.parents, [before, w.repo().branches.get('main')], 'an ordinary merge: the branch first, then main')
  assert.equal(w.text('a.mmd'), kept('two'))
  assert.equal(w.text('b.mmd'), kept('b, by hand'), 'what a person changed there is in main and stays')
  assert.equal(head.files.get('src/app.js'), 'two\n')
  const seen = await w.client.compare(REPO, 'main', BRANCH)
  assert.deepEqual(seen.files.map((f) => f.path), [`${DIR}a.mmd`])
  // that person's commit went in with the squash: it holds nothing on this pull request
  // their text is in main now: it stays until the slate has read it
  assert.deepEqual((await w.write({ 'b.mmd': kept('b2') })).held, [`${DIR}b.mmd`])
  const third = await w.write({ 'b.mmd': kept('b2') }, { reads: { [`${DIR}b.mmd`]: w.repo().branches.get('main') } })
  assert.equal(third.held, undefined)
  assert.equal(w.text('b.mmd'), kept('b2'))
  // and once more round
  w.github.squash(REPO, Number(second.ref))
  assert.equal((await w.write({ 'a.mmd': kept('two') })).unchanged, true, 'main has it: nothing to write')
  const fourth = await w.write({ 'a.mmd': kept('three'), 'b.mmd': null })
  w.clean(fourth.ref)
  assert.equal(w.text('b.mmd'), undefined)
  assert.deepEqual(forced(w), [])
})

test('files taken into the default branch as Slatebox wrote them: it is brought in, the rest is as it is there', async () => {
  const w = world()
  const first = await w.write({ 'a.mmd': kept('one'), 'c.mmd': kept('c') })
  await w.write({ 'a.mmd': kept('two') })
  // somebody takes an older save in by hand, and main goes on
  w.onMain({ [`${DIR}a.mmd`]: kept('one'), [`${DIR}deep/notes.txt`]: 'main\n', 'src/app.js': 'two\n', 'docs/new.md': 'new\n' })
  assert.deepEqual(w.github.conflictsOf(REPO, Number(first.ref)), [`${DIR}a.mmd`])
  const before = w.repo().branches.get(BRANCH)
  const next = await w.write({ 'b.mmd': kept('b') })
  assert.deepEqual([next.ref, next.stuck, next.replaced], [first.ref, undefined, undefined])
  w.clean(first.ref)
  assert.deepEqual(w.at(BRANCH).parents, [before, w.repo().branches.get('main')])
  assert.match(w.at(BRANCH).message, /^Slatebox-Recipe-Run: r1$/m)
  assert.deepEqual([w.text('a.mmd'), w.text('b.mmd'), w.text('c.mmd')], [kept('two'), kept('b'), kept('c')])
  assert.deepEqual([w.text('deep/notes.txt'), w.at(BRANCH).files.get('src/app.js'), w.at(BRANCH).files.get('docs/new.md')], ['main\n', 'two\n', 'new\n'])
  // no clash: one more commit, no merge
  w.onMain({ 'src/app.js': 'three\n' })
  await w.write({ 'b.mmd': kept('b2') })
  assert.equal(w.at(BRANCH).parents.length, 1)
  // a clash and nothing new to write: brought in all the same
  w.onMain({ [`${DIR}b.mmd`]: kept('b') })
  assert.ok((await w.write({ 'b.mmd': kept('b2') })).commit)
  w.clean(first.ref)
  assert.equal(w.text('b.mmd'), kept('b2'))
  assert.deepEqual(forced(w), [])
})

test('a file people edit on both sides, one deleted there, one of their own: nothing is merged, it is named, and a fresh start keeps theirs', async () => {
  for (const [what, theirs, body] of [
    ['edited', kept('by hand'), {}],
    ['deleted', null, { keeps: [`${DIR}a.mmd`] }],
    ['their own at a path Slatebox writes', 'mine\n', { keeps: [`${DIR}a.mmd`] }],
  ]) {
    const w = world()
    if (what !== 'their own at a path Slatebox writes') w.github.squash(REPO, Number((await w.write({ 'a.mmd': kept('zero'), 'b.mmd': kept('b') })).ref))
    const first = await w.write({ 'a.mmd': kept('one'), 'b.mmd': kept('b1') }, body)
    w.onMain({ [`${DIR}a.mmd`]: theirs })
    for (const files of [{ 'b.mmd': kept('b2') }, { 'a.mmd': kept('two') }]) {
      const next = await w.write(files, body)
      assert.deepEqual([next.stuck, next.onto, next.replaced], [[`${DIR}a.mmd`], 'main', undefined], what)
      assert.equal(w.at(BRANCH).parents.length, 1, what)
    }
    assert.deepEqual(w.github.conflictsOf(REPO, Number(first.ref)), [`${DIR}a.mmd`], 'GitHub shows it as before')
    // closed: the next save starts from main as it is
    w.github.closePull(REPO, Number(first.ref))
    const fresh = await w.write({ 'a.mmd': kept('three'), 'b.mmd': kept('b3') }, body)
    assert.deepEqual([fresh.opened, fresh.stuck, fresh.held], [true, undefined, [`${DIR}a.mmd`]], what)
    w.clean(fresh.ref)
    assert.equal(w.text('a.mmd'), theirs ?? undefined, what)
    assert.equal(w.text('b.mmd'), kept('b3'))
    assert.match(w.repo().pulls.get(Number(fresh.ref)).body, /Left as on main, because somebody changed it there:\n- `docs\/architecture\/a\.mmd`/)
    assert.deepEqual(forced(w), [])
  }
})

test('a file only Slatebox makes, edited on the default branch: its newest text goes on, and every save names it', async () => {
  for (const text of [kept, (t) => `${t}\n`]) { // with its mark, and a document without one that main had from Slatebox before
    const w = world()
    w.github.squash(REPO, Number((await w.write({ 'spec.md': text('zero'), 'b.mmd': kept('b') })).ref))
    const keeps = { keeps: [`${DIR}spec.md`] }
    const first = await w.write({ 'spec.md': text('one') }, keeps)
    w.onMain({ [`${DIR}spec.md`]: text('zero, edited') })
    const next = await w.write({ 'b.mmd': kept('b2') }, keeps)
    assert.deepEqual([next.stuck, next.replaced, next.onto], [undefined, [`${DIR}spec.md`], 'main'])
    w.clean(first.ref)
    assert.equal(w.text('spec.md'), text('one'))
    const later = await w.write({ 'b.mmd': kept('b3') }, keeps)
    assert.deepEqual(later.replaced, [`${DIR}spec.md`])
    assert.match(w.repo().pulls.get(Number(first.ref)).body, /Somebody had changed this file on main\. Merging puts Slatebox's newest text in place of that edit, so look before you merge:\n- `docs\/architecture\/spec\.md`/)
    // merged: the next pull request has nothing to say of it
    w.github.squash(REPO, Number(first.ref))
    assert.equal((await w.write({ 'b.mmd': kept('b4') }, keeps)).replaced, undefined)
  }
  // outside what its person allowed, it is not Slatebox's to replace
  const v = world()
  v.github.squash(REPO, Number((await v.write({ 'spec.md': kept('zero') })).ref))
  await v.write({ 'spec.md': kept('one') })
  v.onMain({ [`${DIR}spec.md`]: kept('edited') })
  assert.deepEqual((await v.write({ 'b.mmd': kept('b') }, { keeps: ['docs/other/spec.md'] })).stuck, [`${DIR}spec.md`])
})

test('a fresh start and a file its slate reads: an edit it has read is gone on from, one it has not stays', async () => {
  for (const merged of [true, false]) {
    const w = world()
    w.onMain({ [`${DIR}map.mmd`]: 'zero' })
    const first = await w.write({ 'map.mmd': 'one', 'b.mmd': kept('b') })
    if (merged) w.github.squash(REPO, Number(first.ref))
    const start = w.repo().branches.get('main')
    const edit = w.onMain({ [`${DIR}map.mmd`]: 'edited on main' })
    w.onMain({ 'src/app.js': 'two\n' })
    if (!merged) w.github.closePull(REPO, Number(first.ref))
    const early = await w.write({ 'map.mmd': 'two', 'b.mmd': kept('b2') }, { reads: { [`${DIR}map.mmd`]: start } })
    assert.deepEqual([early.files, early.held], [[`${DIR}b.mmd`], [`${DIR}map.mmd`]])
    w.clean(early.ref)
    assert.equal(w.text('map.mmd'), 'edited on main')
    w.github.closePull(REPO, Number(early.ref))
    const late = await w.write({ 'map.mmd': 'two and the edit' }, { reads: { [`${DIR}map.mmd`]: edit } })
    w.clean(late.ref)
    assert.deepEqual([late.held, w.text('map.mmd')], [undefined, 'two and the edit'])
  }
})

test('a person\'s own commit on the branch stays, and what only they can settle is said', async () => {
  const w = world()
  const first = await w.write({ 'a.mmd': kept('one'), 'b.mmd': kept('b') })
  const theirs = w.person({ [`${DIR}b.mmd`]: kept('b, by hand'), 'src/new.js': 'mine\n' })
  // main takes in what Slatebox wrote: the person's text on the branch is the newer one
  w.onMain({ [`${DIR}a.mmd`]: kept('one'), [`${DIR}b.mmd`]: kept('b') })
  const next = await w.write({ 'a.mmd': kept('two'), 'b.mmd': kept('b2') })
  assert.deepEqual([next.held, next.stuck], [[`${DIR}b.mmd`], undefined])
  w.clean(first.ref)
  assert.ok(w.holds(BRANCH).has(theirs))
  assert.deepEqual([w.text('a.mmd'), w.text('b.mmd'), w.at(BRANCH).files.get('src/new.js')], [kept('two'), kept('b, by hand'), 'mine\n'])
  // the file they changed is changed on main by somebody too
  w.onMain({ [`${DIR}b.mmd`]: kept('main') })
  const clash = await w.write({ 'a.mmd': kept('three') }, { keeps: [`${DIR}b.mmd`] })
  assert.deepEqual(clash.stuck, [`${DIR}b.mmd`])
  assert.equal(w.at(BRANCH).parents.length, 1, 'no merge in their place')
  assert.deepEqual([w.text('a.mmd'), w.text('b.mmd')], [kept('three'), kept('b, by hand')])
  // they settle it on GitHub: a merge of main, its result their own
  const main = w.repo().branches.get('main')
  w.person({ [`${DIR}b.mmd`]: kept('settled') }, { message: `Merge branch 'main' into ${BRANCH}`, alsoParent: main })
  const after = await w.write({ 'a.mmd': kept('four'), 'b.mmd': kept('b3') })
  assert.deepEqual([after.held, after.stuck], [[`${DIR}b.mmd`], undefined])
  w.clean(first.ref)
  assert.deepEqual([w.text('a.mmd'), w.text('b.mmd')], [kept('four'), kept('settled')])
  assert.deepEqual(forced(w), [])
})

test('a person commits to the kept branch while no pull request is open: theirs all the same', async () => {
  for (const merged of [true, false]) {
    const w = world()
    const first = await w.write({ 'a.mmd': kept('one'), 'b.mmd': kept('b') })
    if (merged) w.github.squash(REPO, Number(first.ref))
    else w.github.closePull(REPO, Number(first.ref))
    const theirs = w.person({ [`${DIR}b.mmd`]: kept('b, by hand'), 'src/app.js': 'theirs\n' })
    const next = await w.write({ 'a.mmd': kept('two'), 'b.mmd': kept('b2') })
    assert.deepEqual([next.opened, next.held, next.stuck], [true, [`${DIR}b.mmd`], undefined])
    w.clean(next.ref)
    // a file that is not Slatebox's at all, changed on both sides
    w.github.closePull(REPO, Number(next.ref))
    w.person({ 'src/app.js': 'theirs again\n' })
    w.onMain({ 'src/app.js': 'main\n', [`${DIR}a.mmd`]: kept('main') })
    const clash = await w.write({ 'a.mmd': kept('three') })
    assert.deepEqual(clash.stuck, [`${DIR}a.mmd`, 'src/app.js'])
    assert.equal(w.at(BRANCH).files.get('src/app.js'), 'theirs again\n')
    assert.ok(w.holds(BRANCH).has(theirs))
    assert.deepEqual(forced(w), [])
  }
})

test('a pull request a person pointed at another branch is kept in step with that one', async () => {
  const w = world()
  const first = await w.write({ 'a.mmd': kept('one') })
  w.repo().branches.set('develop', w.repo().branches.get('main'))
  w.repo().pulls.get(Number(first.ref)).base.ref = 'develop'
  w.onMain({ 'src/app.js': 'not in develop\n', [`${DIR}a.mmd`]: kept('main') })
  await w.write({ 'a.mmd': kept('two') })
  assert.deepEqual([w.at(BRANCH).parents.length, w.at(BRANCH).files.get('src/app.js')], [1, 'one\n'])
  w.github.commit(REPO, { branch: 'develop', changes: { [`${DIR}a.mmd`]: kept('one') }, message: 'Take it in' })
  assert.equal((await w.write({ 'a.mmd': kept('three') })).stuck, undefined)
  w.clean(first.ref)
  assert.equal(w.at(BRANCH).files.get('src/app.js'), 'one\n')
})

test('a commit whose pull request GitHub did not let it open gets one at the next save', async () => {
  const w = world()
  const { createPull } = w.client
  w.client.createPull = async () => { throw Object.assign(new Error('GitHub answered 403.'), { status: 403 }) }
  assert.equal((await w.write({ 'a.mmd': kept('one') }, { sync: true })).refused, 'app_cannot_write')
  w.client.createPull = createPull
  const next = await w.write({ 'a.mmd': kept('one') })
  assert.deepEqual([next.opened, next.unchanged], [true, true])
  // one a person closed is not opened again for the same files
  w.github.closePull(REPO, Number(next.ref))
  assert.equal((await w.write({ 'a.mmd': kept('one') })).ref, null)
})

test('"Update branch" pressed by a person holds nothing of ours, and a commit after a hundred of ours is seen', async () => {
  const w = world()
  const first = await w.write({ 'a.mmd': kept('one') })
  const main = w.onMain({ 'src/app.js': 'two\n', [`${DIR}people.md`]: 'theirs, on main\n' })
  w.person({ 'src/app.js': 'two\n', [`${DIR}people.md`]: 'theirs, on main\n' }, { message: `Merge branch 'main' into ${BRANCH}`, alsoParent: main })
  const next = await w.write({ 'a.mmd': kept('two') })
  assert.equal(next.held, undefined)
  assert.equal(w.text('a.mmd'), kept('two'))
  for (let i = 0; i < 100; i += 1) w.person({ [`${DIR}a.mmd`]: kept(`${i}`) }, { message: 'Update\n\nSlatebox-Recipe-Run: r1', by: 'app' })
  w.person({ [`${DIR}a.mmd`]: kept('by hand') })
  const held = await w.write({ 'a.mmd': kept('three') })
  assert.deepEqual(held.held, [`${DIR}a.mmd`])
  assert.equal(w.text('a.mmd'), kept('by hand'))
  w.clean(first.ref)
})

test('GitHub does not take the merge: the files still go to the branch and it is said', async () => {
  const w = world()
  await w.write({ 'a.mmd': kept('one') })
  w.onMain({ [`${DIR}a.mmd`]: kept('one') })
  const commit = w.client.createCommit
  w.client.createCommit = (repo, body) => (body.parents.length > 1 ? Promise.reject(Object.assign(new Error('GitHub answered 403.'), { status: 403 })) : commit(repo, body))
  const done = await w.write({ 'a.mmd': kept('two') })
  assert.deepEqual([done.stuck, done.files, w.text('a.mmd')], [['*'], [`${DIR}a.mmd`], kept('two')])
})

test('somebody saves in between: once more from what is there, then in plain words', async () => {
  for (const clash of [false, true]) {
    const w = world()
    await w.write({ 'a.mmd': kept('one') })
    if (clash) w.onMain({ [`${DIR}a.mmd`]: kept('one') })
    const make = w.client.createCommit
    let times = 1
    w.client.createCommit = async (repo, body) => {
      const made = await make(repo, body)
      if (times > 0) { times -= 1; w.person({ [`${DIR}z.txt`]: `${times}\n`, ...(clash && { [`${DIR}a.mmd`]: kept('just now') }) }) }
      return made
    }
    const done = await w.write({ 'a.mmd': kept('two') })
    assert.deepEqual([done.refused, done.held], [undefined, clash ? [`${DIR}a.mmd`] : undefined])
    assert.deepEqual([w.text('a.mmd'), w.text('z.txt')], [clash ? kept('just now') : kept('two'), '0\n'])
    times = 2
    const late = await w.write({ 'b.mmd': kept('b') })
    assert.deepEqual(late, { refused: 'saved_meanwhile' })
    assert.equal(w.text('z.txt'), '0\n')
    assert.deepEqual(forced(w), [])
  }
  assert.equal(REPO_SYNC_ERRORS.saved_meanwhile.words, 'Someone else saved at the same moment. Try again.')
})

test('Sync to GitHub: files taken into the default branch by hand, then Save to repo now', async () => {
  const w = world()
  const slates = {
    P1: { slate: drawn('flowchart LR\n  a["Web"] --> b["Api"]'), revision: 1 },
    M1: { slate: drawn('flowchart LR\n  x["Cart"] --> y["Pay"]'), revision: 1 },
  }
  const config = {
    repo: REPO, folder: DIR, branch: BRANCH, maps: [{ shareId: 'M1', file: `${DIR}flow.mmd` }],
    followed: [{ shareId: 'P1', role: 'containers', key: null, file: `${DIR}containers.mmd` }],
    documents: [{ file: `${DIR}SPEC.md`, text: 'The spec, one.\n' }],
  }
  let cursor = {}
  const ledger = memoryLedger()
  const run = async (trigger) => {
    const t = createTestContext({ github: w.github, config, cursor, trigger, ledger, slates: { read: async ({ shareId }) => ({ ...structuredClone(slates[shareId]), slateId: `id-${shareId}`, metaNoteIds: [], captionNoteIds: [] }) } })
    const out = await recipe.run(t.ctx)
    cursor = t.state.cursor
    const done = []
    for (const write of out.writes) done.push(await performWrite(w.client, write, { grant }))
    return done
  }
  const [first] = await run({ kind: 'manual' })
  // taken in by hand; then a document and a diagram of the code are edited there, and so is a map people keep
  const taken = Object.fromEntries(['containers.mmd', 'SPEC.md', 'flow.mmd'].map((f) => [DIR + f, w.text(f)]))
  w.onMain(taken, 'Take the files in')
  w.onMain({ [`${DIR}SPEC.md`]: 'The spec, edited.\n', [`${DIR}containers.mmd`]: taken[`${DIR}containers.mmd`].replace('Api', 'Backend') })
  slates.P1 = { slate: drawn('flowchart LR\n  a["Web"] --> b["Api"]\n  b --> c["Data"]'), revision: 2 }
  config.documents = [{ file: `${DIR}SPEC.md`, text: 'The spec, two.\n' }]
  const [next] = await run({ kind: 'manual' })
  assert.deepEqual([next.ref, next.stuck, next.replaced], [first.ref, undefined, [`${DIR}SPEC.md`, `${DIR}containers.mmd`]])
  w.clean(first.ref)
  assert.equal(w.text('SPEC.md'), 'The spec, two.\n')
  assert.match(w.text('containers.mmd'), /Data/)
  assert.equal(w.at(BRANCH).parents.length, 2)
  // the map people keep: read onto its slate, never undone by the branch's older text
  const edited = taken[`${DIR}flow.mmd`].replace('Cart', 'Basket')
  slates.M1 = { slate: drawn('flowchart LR\n  x["Cart"] --> y["Pay"]\n  y --> z["Ship"]'), revision: 2 }
  await run({ kind: 'manual' })
  w.onMain({ [`${DIR}flow.mmd`]: edited })
  slates.P1 = { slate: drawn('flowchart LR\n  a["Web"] --> b["Api"]\n  b --> d["Files"]'), revision: 3 }
  const [third] = await run({ kind: 'manual' })
  assert.deepEqual(third.stuck, [`${DIR}flow.mmd`])
  assert.equal(w.at(BRANCH).parents.length, 1)
  assert.equal(w.text('flow.mmd', 'main'), edited)
})

// Every way a save reaches a repository, and what is asked of each: whose is the text that is there now?
const STRAIGHT = 'docs/synced'
const mainId = (w) => w.repo().branches.get('main')
const straight = (branch) => async (w, files, body = {}) => performWrite(w.client, {
  kind: 'github.commit', target: { repo: REPO, branch: `refs/heads/${branch}`, ...(branch === 'main' && { targetsDefaultBranch: true }) },
  body: { files: Object.entries(files).map(([path, content]) => (content === null ? { path: DIR + path, remove: true } : { path: DIR + path, content })), message: 'Update files kept by Slatebox', trailer: 'Slatebox-Recipe-Run: r1', ...body },
}, { grant: { scope: { repos: [REPO], branch, paths: [`${DIR}**`], ...(branch === 'main' && { defaultBranch: true }) } } })
/** An ordinary merge, as GitHub makes it. */
function mergePull(w, number) {
  const { head } = w.repo().pulls.get(Number(number))
  const at = w.repo().commits.get(w.repo().branches.get(head.ref)).files
  w.github.commit(REPO, { changes: Object.fromEntries([...at].filter(([path]) => path.startsWith(DIR))), message: `Merge pull request #${number}`, alsoParent: w.repo().branches.get(head.ref), by: { author: { login: 'zoe', type: 'User' }, committer: { login: 'web-flow', type: 'User' } } })
  w.github.closePull(REPO, Number(number), { merged: true })
}
const gone = (w) => w.repo().branches.delete(BRANCH)
const pull = (w, files, body) => w.write(files, body)
// → { kind, save, on: where a person's text is }, and what happened: before(w, number) the save before was taken in,
// then(w) before a person changed the files there, later(w) after it
const WAYS = {
  'an ordinary merge': { before: (w, n) => mergePull(w, n) },
  'an ordinary merge, the branch deleted': { before: (w, n) => { mergePull(w, n); gone(w) } },
  'a squash, the branch kept': { before: (w, n) => w.github.squash(REPO, n) },
  'a squash, the branch deleted': { before: (w, n) => { w.github.squash(REPO, n); gone(w) } },
  'a squash, and the next pull request open with other files': { before: (w, n) => w.github.squash(REPO, n), later: (w) => w.write({ 'other.mmd': kept('o') }) },
  'an ordinary merge, and the next pull request closed': { before: (w, n) => mergePull(w, n), later: async (w) => w.github.closePull(REPO, Number((await w.write({ 'other.mmd': kept('o') })).ref)) },
  'an ordinary merge, the next pull request closed, and main goes on': { before: (w, n) => mergePull(w, n), then: async (w) => w.github.closePull(REPO, Number((await w.write({ 'other.mmd': kept('o') })).ref)) },
  'the main branch brought in by a person, its pull request open': {
    before: (w, n) => w.github.squash(REPO, n),
    then: (w) => w.write({ 'other.mmd': kept('o') }),
    later: (w) => w.person({ [`${DIR}out.mmd`]: null, ...Object.fromEntries([...w.at('main').files].filter(([p]) => p.startsWith(DIR))) }, { message: `Merge branch 'main' into ${BRANCH}`, alsoParent: mainId(w) }),
  },
  'straight to the main branch': { kind: 'github.commit', save: straight('main'), on: 'main' },
  'straight to a branch': { kind: 'github.commit', save: straight(STRAIGHT), on: STRAIGHT },
}

test('every way a save reaches a repository asks whose text is there: its own goes on, an edit of a file only it makes is named, a person\'s stays', async () => {
  for (const [way, { save = pull, before = () => {}, then = () => {}, later = () => {}, on = 'main' }] of Object.entries(WAYS)) {
    const w = world()
    w.repo().protected.delete('main')
    const keeps = { keeps: [`${DIR}SPEC.md`, `${DIR}own.md`] }
    const first = await save(w, { 'same.mmd': kept('one'), 'SPEC.md': kept('spec'), 'flow.mmd': kept('flow'), 'back.mmd': kept('v1'), 'out.mmd': kept('out') }, keeps)
    await before(w, Number(first.ref))
    await then(w)
    const edit = w.github.commit(REPO, { branch: on, changes: { [`${DIR}SPEC.md`]: kept('spec, by hand'), [`${DIR}flow.mmd`]: kept('flow, by hand'), [`${DIR}out.mmd`]: null, [`${DIR}own.md`]: 'Hers\n' } })
    await later(w)
    if (save !== pull) w.github.commit(REPO, { branch: on, changes: { [`${DIR}own.md`]: null } }) // a file without its mark ends the whole save there, as before
    const files = { 'same.mmd': kept('two'), 'SPEC.md': kept('spec two'), 'flow.mmd': kept('flow two'), 'out.mmd': kept('out two'), 'new.mmd': kept('new'), ...(save === pull && { 'own.md': kept('ours') }) }
    const next = await save(w, files, keeps)
    const at = save === pull ? BRANCH : on
    const own = save === pull ? [`${DIR}own.md`] : []
    assert.deepEqual([[...(next.held || [])].sort(), next.replaced, next.stuck], [[`${DIR}flow.mmd`, `${DIR}out.mmd`, ...own].sort(), [`${DIR}SPEC.md`], undefined], way)
    assert.deepEqual(['same.mmd', 'SPEC.md', 'flow.mmd', 'out.mmd', 'new.mmd'].map((f) => w.text(f, at)), [kept('two'), kept('spec two'), kept('flow, by hand'), undefined, kept('new')], way)
    if (own.length) assert.match(w.text('own.md', at), /Hers/, way)
    assert.match(w.at(at).message, /^Slatebox-Replaced: docs\/architecture\/SPEC\.md$/m, way)
    if (save === pull) {
      const { body } = w.repo().pulls.get(Number(next.ref))
      assert.match(body, /Somebody had changed this file on main\.[^]*SPEC\.md/, way)
      assert.match(body, /Left as on main, because somebody changed them there:[^]*flow\.mmd/, way)
    }
    // a slate that has read the edit goes on from it
    const read = await save(w, { 'flow.mmd': kept('flow, by hand, and two') }, { ...keeps, reads: { [`${DIR}flow.mmd`]: edit } })
    assert.deepEqual([read.held, w.text('flow.mmd', at)], [undefined, kept('flow, by hand, and two')], way)
    assert.deepEqual(forced(w), [], way)
  }
})

test('the very first save: what a person has at one of its paths stays, and is named', async () => {
  for (const save of [pull, straight('main'), straight(STRAIGHT)]) {
    const w = world()
    w.repo().protected.delete('main')
    w.onMain({ [`${DIR}flow.mmd`]: kept('a copy, by hand') })
    const first = await save(w, { 'flow.mmd': kept('ours'), 'a.mmd': kept('one') })
    assert.deepEqual([first.held, first.files], [[`${DIR}flow.mmd`], [`${DIR}a.mmd`]])
    // nor is it taken out
    assert.deepEqual((await save(w, { 'flow.mmd': null })).held, [`${DIR}flow.mmd`])
  }
})

test('every kind of save that makes a commit is in the table, and no other code makes one', async () => {
  const at = new URL('../enterprise/', import.meta.url)
  const makes = /\b(createCommit|createTree)\(|\/contents\/.*'PUT'|'PUT'.*\/contents\//
  const found = readdirSync(at, { recursive: true }).filter((f) => /\.(mjs|js)$/.test(f) && !f.includes('node_modules') && makes.test(readFileSync(new URL(f, at), 'utf8')))
  assert.deepEqual(found, ['server/recipes/vendors/github/perform.mjs'])
  const code = readFileSync(new URL(found[0], at), 'utf8')
  const makers = code.split(/^(?=(?:export )?(?:async )?function )/m).filter((part) => makes.test(part))
  assert.deepEqual(makers.map((part) => part.match(/function (\w+)/)[1]), ['pullRequest', 'commitTo'])
  for (const part of makers) assert.ok(part.indexOf('await asked(') > 0 && part.indexOf('await asked(') < part.search(/createCommit\(/), 'the rule is asked before it writes')
  const kinds = [...code.matchAll(/write\.kind === '([\w.]+)'\) return (?:await )?(\w+)\(/g)].filter(([, , fn]) => fn === 'commitTo').map(([, kind]) => kind)
  assert.deepEqual([...new Set(Object.values(WAYS).map((way) => way.kind || 'github.pull_request'))].sort(), [...kinds, 'github.pull_request'].sort())
  assert.deepEqual([...GITHUB_WRITE_KINDS].sort(), ['github.check_run', 'github.commit', 'github.pr_comment', 'github.pull_request'], 'a new kind of write: does it make a commit? Then it asks too')
})

test('whose a commit is: only one GitHub says the app made, and nobody remade', async () => {
  const app = { login: 'slatebox[bot]', type: 'Bot' }
  for (const [who, by] of Object.entries({
    'remade by somebody GitHub knows': { author: app, committer: { login: 'zoe', type: 'User' } },
    'remade by somebody it does not': { author: app, committer: null },
    'an author it does not know': { author: null, committer: { login: 'web-flow', type: 'User' } },
    'nobody named': { author: null, committer: null },
  })) {
    const w = world()
    await w.write({ 'a.mmd': kept('one') })
    w.person({ [`${DIR}a.mmd`]: kept('remade') }, { message: 'Update architecture diagrams\n\nSlatebox-Recipe-Run: r1', by })
    assert.deepEqual([(await w.write({ 'a.mmd': kept('two') })).held, w.text('a.mmd')], [[`${DIR}a.mmd`], kept('remade')], who)
  }
})

test('a closed pull request that replaced an edit: the next one names it again; a person\'s own file that takes main\'s text is named', async () => {
  const w = world()
  const keeps = { keeps: [`${DIR}SPEC.md`] }
  mergePull(w, (await w.write({ 'SPEC.md': kept('one'), 'b.mmd': kept('b') }, keeps)).ref)
  w.onMain({ [`${DIR}SPEC.md`]: kept('by hand') })
  const second = await w.write({ 'SPEC.md': kept('two') }, keeps)
  assert.deepEqual(second.replaced, [`${DIR}SPEC.md`])
  w.person({ 'src/app.js': 'theirs\n' })
  w.github.closePull(REPO, Number(second.ref))
  const third = await w.write({ 'b.mmd': kept('b2') }, keeps)
  assert.deepEqual([third.opened, third.replaced], [true, [`${DIR}SPEC.md`]])
  w.github.closePull(REPO, Number(third.ref))
  w.onMain({ 'src/app.js': 'main\n', [`${DIR}b.mmd`]: kept('b') })
  const fourth = await w.write({ 'b.mmd': kept('b3') }, keeps)
  assert.deepEqual([fourth.held, w.at(BRANCH).files.get('src/app.js')], [['src/app.js'], 'main\n'])
  assert.match(w.repo().pulls.get(Number(fourth.ref)).body, /Left as on main, because somebody changed it there:\n- `src\/app\.js`/)
})

test('a file people edit too, put back on main to an older text of Slatebox\'s: that is a wish, and stays', async () => {
  for (const merge of [mergePull, (w, n) => w.github.squash(REPO, Number(n))]) {
    const w = world()
    for (const text of ['one', 'two']) merge(w, (await w.write({ 'flow.mmd': kept(text), 'b.mmd': kept(text) })).ref)
    w.onMain({ [`${DIR}flow.mmd`]: kept('one') }, 'Revert')
    const next = await w.write({ 'flow.mmd': kept('three'), 'b.mmd': kept('three') })
    assert.deepEqual([next.held, next.files, w.text('flow.mmd')], [[`${DIR}flow.mmd`], [`${DIR}b.mmd`], kept('one')])
  }
})

test('a merge proves only what Slatebox made in it, however long ago', async () => {
  for (const deleted of [true, false]) {
    const w = world()
    const first = await w.write({ 'flow.mmd': kept('one'), 'old.mmd': kept('old'), 'a.mmd': kept('0') })
    w.person({ [`${DIR}flow.mmd`]: kept('one, by hand') })
    w.github.squash(REPO, Number(first.ref))
    if (deleted) gone(w)
    const next = await w.write({ 'flow.mmd': kept('two'), 'a.mmd': kept('1') })
    assert.deepEqual([next.held, w.text('flow.mmd')], [[`${DIR}flow.mmd`], kept('one, by hand')])
    w.github.squash(REPO, Number(next.ref))
    for (let i = 2; i < 14; i += 1) {
      if (deleted) gone(w)
      w.github.squash(REPO, Number((await w.write({ 'a.mmd': kept(`${i}`) })).ref))
    }
    const late = await w.write({ 'old.mmd': kept('new'), 'flow.mmd': kept('three') })
    assert.deepEqual([late.held, late.replaced, late.files], [[`${DIR}flow.mmd`], undefined, [`${DIR}old.mmd`]])
  }
})
