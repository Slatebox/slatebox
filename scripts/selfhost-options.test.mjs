// The header's Move to Cloud on a self-hosted install (owner, 2026-11-25), without Meteor.
// Integrations are free on every install since 2026-11-26, so the button's only job is the move:
// there is no trial, no license key, no unlock and no "Upgrade" any more.
// - who sees it (cloudMoveOffer): Cloud never; nobody signed out; this server's administrator only;
// - what it says: the move and that staying is free; never a trial, a license, a plan, a price or Pro;
// - the server: no trial, key or license calls are left, and nothing asks Slatebox Cloud for a key;
// - the move: export here, upload to Cloud, counts compared section by section, live only on the
//   administrator's yes, identical slates on Cloud; one at a time, re-runnable, resumable after a
//   restart without uploading twice, a waiting move replaced only when asked, cancellable
//   mid-upload, and Cloud's limits and an unreachable Cloud in plain words.
// Run: node --test scripts/selfhost-options.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import * as options from '../web/app/imports/api/common/selfhost-options.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { originalOf, pictureOnly, withOriginal } from '../web/app/imports/api/common/design/cutout-address.mjs'
import { importLeftOut, leftOutLine } from '../web/app/imports/api/common/import-left-out.mjs'
import { createCloudClient, CloudError } from '../web/app/server/selfhost-options/cloud-client.mjs'
import * as cloudClient from '../web/app/server/selfhost-options/cloud-client.mjs'
import { createMoveService, memoryFlows, MoveError, stillIn } from '../web/app/server/selfhost-options/service.mjs'
import { createTeamExporter } from '../web/app/server/team-export/export-core.mjs'
import { createTeamImporter } from '../web/app/server/team-export/import-core.mjs'
import { createTeamTransfer, createTicketStore, MOVES_PER_DAY } from '../web/app/server/team-export/transfer.mjs'
import { classifyUpload } from '../web/app/server/common/upload-kinds.mjs'
import { namedTeam } from '../web/app/server/teams/named-team.mjs'
import { memoryDb } from './team-export-store.mjs'
import { startFakeCloud, testSigner } from './fake-slatebox-cloud.mjs'

const { cloudMoveOffer, COMPARE_LABEL, COMPARE_URL, FLOW_WORDS, FREE_HERE, MOVE_LABEL, MOVED_LABEL, moveLabel, MOVE_WHAT_CHANGES, MOVE_WHAT_MOVES, MOVE_WHAT_YOU_GET } = options
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
appRequire('slateboxjs/workshops/behaviour')
appRequire('slateboxjs/workshops/rules')
const { validateWorkshop } = appRequire('slateboxjs/workshops/model')

const signer = testSigner()
const HOST = 'boards.acme.test'
const selfHost = (extra = {}) => ({ public: { env: 'selfhost', edition: 'self-host', baseUrl: `https://${HOST}`, ...extra } })
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
// What self-host copy never says (owner rules): no trial, license, unlock, upgrade, plan, price or payment.
const NOT_SAID = /trial|licen[cs]e|unlock|upgrade|enterprise features|\bPro\b|Business|\$\s?\d|price|pay(ment)?s?\b|stripe|plans\//i

// ------------------------------------------------------------------ who sees it, and what it says

test('who sees Move to Cloud: never on Cloud or signed out; this server\'s administrator only, whatever runs here', () => {
  const cloud = { public: { edition: 'cloud', enterprise: { unlocked: true, via: 'cloud', features: [] } } }
  for (const serverAdmin of [true, false, null]) assert.deepEqual(cloudMoveOffer({ settings: cloud, signedIn: true, serverAdmin }), { show: 'none' }, 'Cloud never')
  assert.deepEqual(cloudMoveOffer({ settings: selfHost(), signedIn: false, serverAdmin: true }), { show: 'none' }, 'nobody signed in (or a guest)')
  assert.deepEqual(cloudMoveOffer({ settings: selfHost(), signedIn: true, serverAdmin: null }), { show: 'none' }, 'not until the server answers who is admin')
  assert.deepEqual(cloudMoveOffer({ settings: selfHost(), signedIn: true, serverAdmin: false }), { show: 'none' }, 'a member cannot move a team: no dead control')
  assert.deepEqual(cloudMoveOffer({ settings: selfHost(), signedIn: true, serverAdmin: true }), { show: 'move' })
  assert.deepEqual(cloudMoveOffer({ settings: {}, signedIn: true, serverAdmin: true }), { show: 'move' }, 'a settings file without an edition is self-host')
  // Integrations running here or not changes nothing: the button only moves the team.
  for (const enterprise of [{ unlocked: true, via: 'self-host', features: ['agents.invite'] }, { unlocked: false }])
    assert.deepEqual(cloudMoveOffer({ settings: selfHost({ enterprise }), signedIn: true, serverAdmin: true }), { show: 'move' })
})

test('the panel says what the team gets on Cloud, and Compare goes to the side-by-side on slatebox.com', () => {
  // The owner's benefits (2026-11-26): calls without a Daily account, the agent without keys, nothing to run, the same team.
  assert.deepEqual([...MOVE_WHAT_YOU_GET], [
    'Calls and huddles ready, with no Daily account to set up',
    'The agent ready, with no provider accounts or keys to manage (you can add your own keys there too)',
    'Nothing to run, update or back up',
    'The same slates and the same people',
  ])
  assert.ok(Object.isFrozen(MOVE_WHAT_YOU_GET))
  // No payment words in what a person reads, and no all-caps tokens.
  const PAYMENT = /pay|paid|price|pricing|\$|\bPro\b|Business|stripe|meter|credit|billing|subscri|per month|a year|free trial/i
  for (const words of [...MOVE_WHAT_YOU_GET, FREE_HERE, COMPARE_LABEL]) {
    assert.doesNotMatch(words, PAYMENT, words)
    assert.doesNotMatch(words, /\b[A-Z]{4,}\b/, words)
  }
  // The link goes to the comparison section itself, not the top of the page.
  assert.equal(COMPARE_URL, 'https://slatebox.com/plans/#compare')
  assert.equal(new URL(COMPARE_URL).hash, '#compare')
  assert.equal(COMPARE_LABEL, 'Compare on slatebox.com')
  // The panel shows the list above What moves, and the footer carries the link (from the shared constants, so the URL is written once).
  const panelSource = read('web/app/imports/ui/components/selfhost/MoveToCloudPanel.jsx')
  const at = (marker) => { const i = panelSource.indexOf(marker); assert.ok(i >= 0, marker); return i }
  assert.ok(at('What you get on Cloud') < at('What moves'), 'the benefits come first')
  assert.match(panelSource, /<Bullets items=\{MOVE_WHAT_YOU_GET\} \/>/)
  assert.match(panelSource, /<Link href=\{COMPARE_URL\} target="_blank" rel="noopener" data-testid="compare-link">\{COMPARE_LABEL\}<\/Link>/)
  assert.ok(at('data-testid="free-here"') < at('data-testid="compare-link"'), 'the link sits in the footer line')
})

test('the move panel is called Move to Cloud (the header says Do more: scripts/selfhost-reasons.test.mjs), and nothing it opens offers a trial, a license or a figure of its own (its payment first: scripts/selfhost-upgrade.test.mjs)', () => {
  assert.equal(MOVE_LABEL, 'Move to Cloud')
  assert.deepEqual(Object.keys(options).sort(), ['CLOUD_ORIGIN', 'COMPARE_LABEL', 'COMPARE_URL', 'FLOW_WORDS', 'FREE_HERE', 'MOVED_LABEL', 'MOVE_LABEL', 'MOVE_WHAT_CHANGES', 'MOVE_WHAT_MOVES', 'MOVE_WHAT_YOU_GET', 'cloudMoveOffer', 'moveLabel'])
  // After a finished move the header says where the team is, and still opens the panel.
  assert.equal(MOVED_LABEL, 'On Slatebox Cloud')
  assert.equal(moveLabel(null), MOVE_LABEL)
  assert.equal(moveLabel({ serverAdmin: true, move: { state: 'review' }, movedSaved: null }), MOVE_LABEL)
  assert.equal(moveLabel({ serverAdmin: true, move: { state: 'moved' }, movedSaved: null }), MOVED_LABEL)
  assert.equal(moveLabel({ serverAdmin: true, move: null, movedSaved: { url: 'https://app.slatebox.com/', banner: false } }), MOVED_LABEL)
  assert.deepEqual(Object.keys(FLOW_WORDS).sort(), ['cancelled', 'confirming', 'exporting', 'failed', 'moved', 'review', 'signing_in', 'uploading'])
  for (const words of [MOVE_LABEL, MOVED_LABEL, FREE_HERE, COMPARE_LABEL, ...MOVE_WHAT_YOU_GET, ...MOVE_WHAT_MOVES, ...MOVE_WHAT_CHANGES, ...Object.values(FLOW_WORDS)]) assert.doesNotMatch(words, NOT_SAID, words)
  assert.match(FREE_HERE, /integrations[\s\S]*free on this server/)
  const ui = ['web/app/imports/ui/components/selfhost/MoveToCloudButton.jsx', 'web/app/imports/ui/components/selfhost/HeaderMoveEntry.jsx', 'web/app/imports/ui/components/selfhost/MoveToCloudPanel.jsx']
  // The move panel takes the payment for everyone moving before the move (owner, 2026-12-16): its words
  // for that are in selfhost-upgrade.mjs (scripts/selfhost-upgrade.test.mjs). It still never offers a
  // trial, a license, an unlock, Pro or a figure of its own.
  const PANEL_NOT_SAID = /trial|licen[cs]e|unlock|enterprise features|\bPro\b|\$\s?\d|plans\//i
  for (const path of ui) {
    // What a person reads: JSX text and string literals (comments are for developers).
    const shown = read(path).replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    assert.doesNotMatch(shown, path.endsWith('MoveToCloudPanel.jsx') ? PANEL_NOT_SAID : NOT_SAID, path)
    assert.doesNotMatch(shown, /selfhost\.(startTrial|resumeTrial|enterKey|cloudOffer)|adoptEnterpriseState|license-key|start-trial/, path)
  }
  assert.match(read(ui[0]), /cloudMoveOffer/)
  assert.match(read('web/app/imports/ui/Main.jsx'), /<MoveToCloudButton \/>/)
})

test('the server keeps no trial, key or unlock path: nothing asks Slatebox Cloud for a key', () => {
  for (const name of ['licenseKey', 'licenseOffer']) assert.equal(createCloudClient({ origin: 'https://app.slatebox.com' })[name], undefined, name)
  assert.equal(cloudClient.LICENSE_SCOPE, undefined)
  const service = createMoveService({ cloud: createCloudClient({ origin: 'https://app.slatebox.com' }), flows: memoryFlows(), isServerAdmin: async () => true, preflight: async () => ({}), exportStream: async () => null, install: { label: HOST } })
  for (const name of ['offer', 'startTrial', 'resumeTrial', 'enterKey']) assert.equal(service[name], undefined, name)
  const meteor = read('web/app/server/selfhost-options/meteor.js')
  for (const method of ['selfhost.cloudOffer', 'selfhost.startTrial', 'selfhost.resumeTrial', 'selfhost.enterKey']) assert.ok(!meteor.includes(`'${method}'`), method)
  assert.doesNotMatch(meteor, /enterpriseRuntime|licenseKeys|installProofs|LICENSE_URL|PLANS_URL/)
  // This server answers no license proofs, and keeps no entered key.
  assert.doesNotMatch(read('web/app/server/apiHooks.js'), /installProofs|PROOF_PATH/)
  for (const gone of ['web/app/server/enterprise-key.mjs', 'web/app/server/enterprise-runtime.mjs', 'web/app/server/selfhost-options/proofs.mjs']) {
    assert.throws(() => read(gone), /ENOENT/, gone)
  }
})

test('an unreachable Cloud is explained, not shown as an errno', async () => {
  const client = createCloudClient({ origin: 'https://app.slatebox.com', fetch: async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }) } })
  const error = await client.deviceAuthorize({ scope: 'team:export team:move' }).catch((e) => e)
  assert.ok(error instanceof CloudError)
  assert.deepEqual([error.code, error.detail], ['unreachable', 'ENOTFOUND'])
  assert.doesNotMatch(error.message, /ENOTFOUND/)
  assert.match(error.message, /outbound https connections to app\.slatebox\.com \(a proxy or firewall may block them\)\.$/)
  assert.doesNotMatch(error.message, NOT_SAID)
})

// ------------------------------------------------------------------ a self-hosted server with a team

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('picture bytes '.repeat(50))])
function selfHostedServer() {
  const origin = `https://${HOST}`
  const db = memoryDb()
  const files = new Map([['2026/11/01/u_alice_pic.png', PNG]])
  const put = (rows) => {
    for (const [collection, list] of Object.entries(rows)) for (const row of list) db[collection].rows.set(row._id, structuredClone(row))
  }
  put({
    organizations: [{ _id: 'orgA', name: 'Acme', createdOn: 1 }],
    users: [
      { _id: 'alice', orgId: 'orgA', isOrgOwner: true, emails: [{ address: 'alice@acme.test', verified: true }], profile: { firstName: 'Alice', lastName: 'A' } },
      { _id: 'bob', orgId: 'orgA', emails: [{ address: 'bob@acme.test', verified: true }], profile: { firstName: 'Bob', lastName: 'B' } },
    ],
    permissions: [
      { _id: 'p1', userId: 'alice', orgId: 'orgA', claimId: 'admin' },
      { _id: 'p2', userId: 'alice', claimId: 'uberMensch' },
      { _id: 'p3', userId: 'bob', orgId: 'orgA', claimId: 'canViewUsers' },
    ],
    slates: [
      { _id: 'slateA1', shareId: 'aaaa000001', userId: 'alice', orgId: 'orgA', options: { id: 'slateA1', shareId: 'aaaa000001', name: 'Roadmap', isUnlisted: true }, nodes: [{ options: { id: 'n1', text: 'Ship it', image: `${origin}/files/2026/11/01/u_alice_pic.png` } }] },
      { _id: 'slateA2', shareId: 'aaaa000002', userId: 'bob', orgId: 'orgA', options: { id: 'slateA2', shareId: 'aaaa000002', name: 'Notes', isPrivate: true }, nodes: [{ options: { id: 'n2', text: 'Plain note' } }, { options: { id: 'n3', text: 'Second note' } }] },
    ],
    orgSettings: [{ _id: 's1', orgId: 'orgA', type: 'color', value: { role: 'primary', hex: '#123456' } }],
  })
  let n = 0
  const closed = new Set() // slates the administrator may not open now
  const transfer = createTeamTransfer({
    exporter: createTeamExporter({ classCopyMark: async () => ({}), db, cloudUrl: `${origin}/files`, readFile: async (key) => files.get(key) ?? null }),
    importer: createTeamImporter({ db, home: () => origin, newId: () => 'S' + String(++n).padStart(16, '0'), newShareId: async () => 's' + String(++n).padStart(9, '0'), newAccessKey: async () => 'k' + String(++n), createSlate: (row) => db.slates.insertOne(row), classifyFile: (bytes, ext) => classifyUpload(bytes, 'file.' + ext), storeFile: async () => ({}), deleteFile: async () => {}, validateBoard: validateWorkshop, teamClaims: ['admin'], aiProviders: [] }),
    tickets: createTicketStore({ collection: db.tickets }),
    loadUser: (id) => db.users.findOne({ _id: id }),
    isTeamAdmin: async (user) => db.permissions.docs().some((row) => row.userId === user._id && row.orgId === user.orgId && row.claimId === 'admin'),
    isServerAdmin: async (userId) => db.permissions.docs().some((row) => row.userId === userId && row.claimId === 'uberMensch'),
    mayOpen: async (userId, slateId) => !closed.has(slateId),
    instance: { origin, name: 'Acme boards' },
  })
  return { origin, db, transfer, closed, files }
}

// One clock for both sides: the service's waits move it, so a five-second poll interval passes at once.
function sharedClock() {
  let skew = 0
  return {
    now: () => Date.now() + skew,
    sleep: async (ms) => {
      skew += ms
      await new Promise((resolve) => setTimeout(resolve, 2))
    },
  }
}

// as server/selfhost-options/meteor.js: the move is the team's the panel showed
const named = (teamId) => (current) => namedTeam(current, teamId, { here: true })

async function world(t, { cloudFetch, flows = memoryFlows() } = {}) {
  const clock = sharedClock()
  const cloud = await startFakeCloud({ signer, now: clock.now })
  t.after(() => cloud.close())
  const self = selfHostedServer()
  const spent = []
  const admins = new Set(['alice'])
  const service = createMoveService({
    cloud: createCloudClient({ origin: cloud.origin, ...(cloudFetch && { fetch: cloudFetch(cloud.origin) }) }),
    flows,
    isServerAdmin: async (userId) => admins.has(userId),
    preflight: (userId, teamId) => self.transfer.preflight(userId, { inTeam: named(teamId) }),
    async exportStream(userId, teamId, passphrase, onEnd) {
      const issued = await self.transfer.startExport(userId, { inTeam: stillIn(teamId), apart: true })
      return (await self.transfer.openExport(new URL(issued.downloadUrl).pathname.split('/').pop(), passphrase, { onEnd })).stream
    },
    listSlates: (userId, teamId, options) => self.transfer.listSlates(userId, { ...options, inTeam: stillIn(teamId) }),
    slatesStream: (userId, teamId, ids, passphrase, onEnd) => self.transfer.openSlates(userId, ids, passphrase, { onEnd, inTeam: stillIn(teamId) }),
    teamOf: async (userId) => (await self.db.users.findOne({ _id: userId }))?.orgId || null,
    teamsOfSlates: async (ids) => [...new Set(self.db.slates.docs().filter((slate) => ids.includes(slate._id)).map((slate) => slate.orgId))],
    install: { label: HOST },
    spent: async () => { spent.push(clock.now()) },
    sleep: clock.sleep,
    now: clock.now,
  })
  // Polls the move as the panel does, until it reaches one of the states.
  const until = async (id, states) => {
    for (let i = 0; i < 400; i += 1) {
      const flow = await service.follow('alice', id)
      if (states.includes(flow.state)) return flow
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    return assert.fail(`flow ${id} never reached ${states.join(' or ')}: ${JSON.stringify(await service.follow('alice', id))}`)
  }
  return { cloud, self, service, flows, until, clock, spent, admins }
}

test('cancel: a sign-in nobody will finish, and a move mid-upload (discarded, nothing goes live)', async (t) => {
  const w = await world(t)
  await assert.rejects(w.service.startMove('bob'), (error) => error instanceof MoveError && error.code === 'admin_required')
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  const stopped = await w.service.cancel('alice', started._id)
  assert.deepEqual([stopped.state, stopped.signIn], ['cancelled', null])
  await w.service.idle()
  assert.equal((await w.service.follow('alice', started._id)).state, 'cancelled', 'the poll stops without writing over it')

  // The move: the upload is held until cancelled, then aborted.
  let held = 0
  const m = await world(t, {
    cloudFetch: () => async (url, init) => {
      if (init?.headers?.['content-type'] === 'application/octet-stream') {
        held += 1
        return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))
      }
      return fetch(url, init)
    },
  })
  const move = await m.service.startMove('alice', { teamId: 'orgA' })
  await m.cloud.approve(move.signIn.userCode)
  await m.until(move._id, ['uploading'])
  const cancelled = await m.service.cancel('alice', move._id)
  assert.equal(cancelled.state, 'cancelled')
  await m.service.idle()
  const after = await m.service.follow('alice', move._id)
  assert.deepEqual([after.state, after.failure ?? null], ['cancelled', null])
  assert.equal(held, 1)
  assert.equal(m.cloud.db.organizations.docs().filter((org) => !org.hidden).length, 0, 'nothing live on Cloud')
  // And it can start over.
  assert.equal((await m.service.startMove('alice', { teamId: 'orgA' })).state, 'signing_in')
})

// ------------------------------------------------------------------ the move

const slateTexts = (slates) => Object.fromEntries(slates.map((slate) => [slate.options.name, slate.nodes.map((node) => node.options.text)]).sort())

test('a move that left a slate out is no "everything arrived": it is named, with why, before and after it goes live', async (t) => {
  const w = await world(t)
  // a board Cloud can't read, on Bob's slate
  Object.assign(w.self.db.slates.rows.get('slateA2'), { creative: { model: { kind: 'workshop', version: 99, lanes: [], cards: [] }, revision: 1 } })
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(started.signIn.userCode)
  const review = await w.until(started._id, ['review', 'failed'])
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
  assert.equal(review.verify.ok, false, 'counted as sent and as skipped is not arrived')
  assert.deepEqual(review.verify.slates, { sent: 2, arrived: 1 })
  assert.deepEqual(review.verify.skipped.filter((row) => row.section === 'slates'), [{ section: 'slates', id: 'slateA2', name: 'Notes', reason: 'invalid_board' }])
  const left = importLeftOut(review.verify)
  assert.equal(leftOutLine(left, ['was skipped', 'were skipped']), '1 slate was skipped.')
  assert.deepEqual(left.named.map(({ name, why }) => [name, why]), [['Notes', "It has a board this server can't read, so it wasn't imported."]])
  await w.service.confirmMove('alice', started._id, { invite: false })
  const moved = await w.until(started._id, ['moved', 'failed'])
  assert.equal(moved.state, 'moved')
  assert.equal(importLeftOut(moved.verify).named[0].name, 'Notes', 'still said once it is live')
})

test('a graded quiz moves without its answers: every slate came, and it is still no "everything arrived"', async (t) => {
  const w = await world(t)
  const quiz = buildQuizBoard({ title: 'Check', mode: 'graded', questions: [{ type: 'single', prompt: 'Which one?', explain: 'Because.', choices: ['A river', 'A hill'], answer: 0 }] }).workshop
  Object.assign(w.self.db.slates.rows.get('slateA2'), { creative: { model: { kind: 'workshop', workshop: quiz }, revision: 1 } })
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(started.signIn.userCode)
  const review = await w.until(started._id, ['review', 'failed'])
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
  assert.deepEqual(review.verify.slates, { sent: 2, arrived: 2 })
  assert.deepEqual([review.verify.ok, review.verify.quizzesWithoutAnswers, review.verify.rulesSwitchedOff], [false, 1, quiz.behaviour.rules.length])
  assert.deepEqual(review.verify.unfinished, [{ name: 'Notes', rulesSwitchedOff: quiz.behaviour.rules.length, quizzesWithoutAnswers: 1 }], 'the page can name it')
  assert.equal(importLeftOut(review.verify), null, 'nothing was left out: the quiz is there')
})

test('a move into a team that is there: the page says who had which role, before and after', async (t) => {
  const w = await world(t)
  w.cloud.db.organizations.rows.set('cloudTeam00000001', { _id: 'cloudTeam00000001', name: 'Acme Cloud', createdOn: 1 })
  await w.cloud.db.users.updateOne({ _id: w.cloud.account._id }, { $set: { orgId: 'cloudTeam00000001', isOrgOwner: true } })
  await w.cloud.db.permissions.insertOne({ _id: 'cloudPerm00000001', userId: w.cloud.account._id, orgId: 'cloudTeam00000001', claimId: 'admin' })
  await w.self.db.permissions.insertOne({ _id: 'bobsRole', userId: 'bob', orgId: 'orgA', claimId: 'admin' })
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(started.signIn.userCode)
  const review = await w.until(started._id, ['review', 'failed'])
  assert.deepEqual([review.state, review.report?.into], ['review', 'your_team'], JSON.stringify(review.failure))
  assert.match(review.report.note, /^Everybody who comes is a member of your team, without the role they had: [^:]*\(Admin\)\. You can give roles on the team page\.$/)
  await w.service.confirmMove('alice', started._id, { invite: false })
  const moved = await w.until(started._id, ['moved', 'failed'])
  assert.deepEqual([moved.state, moved.merged, moved.waits.note.startsWith(review.report.note)], ['moved', true, true])
})

test('the page says whose place becomes the mover\'s before Make it live, and afterwards who waits for theirs and why, to that administrator only', async (t) => {
  const w = await world(t)
  Object.assign(w.self.db.users.rows.get('bob'), { emails: [{ address: 'bob@acme.test', verified: false }] })
  w.admins.add('carl')
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(started.signIn.userCode)
  const review = await w.until(started._id, ['review', 'failed'])
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
  assert.ok(['yours', 'owner'].includes(review.yourPlace.place), JSON.stringify(review.yourPlace))
  assert.match(review.yourPlace.says, /come to your account\.$/)
  await w.service.confirmMove('alice', started._id, { invite: false })
  const moved = await w.until(started._id, ['moved', 'failed'])
  assert.equal(moved.state, 'moved', JSON.stringify(moved.failure))
  assert.equal(moved.waits.waiting.length, 1)
  assert.match(moved.waits.waiting[0], /\(bob@acme\.test\): the old server never confirmed this address$/)
  assert.match(moved.waits.note, /^These places wait/)
  assert.equal(moved.scoresWait, null, 'no quiz results here')
  // and the sentence about the mover's own quiz results, as Cloud says it
  await w.flows.set(started._id, { scoresWait: '1 quiz result waits.' })
  assert.equal((await w.service.follow('alice', started._id)).scoresWait, '1 quiz result waits.')
  const other = await w.service.follow('carl', started._id)
  assert.deepEqual([other.yourPlace, other.waits, other.scoresWait], [null, null, null])
  // the page shows both, and the way to invite one of them
  const page = readFileSync(new URL('../web/app/imports/ui/components/selfhost/MoveToCloudPanel.jsx', import.meta.url), 'utf8')
  const before = page.slice(page.indexOf("state === 'review' && ("), page.indexOf("state === 'moved' && ("))
  assert.match(page.slice(page.indexOf("state === 'moved' && (")), /\{flow\.scoresWait && <Typography/)
  assert.match(readFileSync(new URL('../web/app/server/selfhost-options/service.mjs', import.meta.url), 'utf8'), /scoresWait: ownScores\(done\?\.seats\), merged/)
  assert.ok(before.indexOf('flow.yourPlace.says') > 0 && before.indexOf('flow.yourPlace.says') < before.indexOf('move-confirm'))
  assert.match(page.slice(page.indexOf("state === 'moved' && (")), /<Waits flow=\{flow\} \/>/)
  assert.match(page, /npx slatebox migrate invite \{flow\.importId\} --email &lt;address&gt; --to cloud/)
})

test('one click: the team moves to Cloud with every slate, counts checked, live only on the admin\'s yes', async (t) => {
  const w = await world(t)
  await assert.rejects(w.service.startMove('bob'), { code: 'admin_required' })
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  assert.equal(started.state, 'signing_in')
  assert.deepEqual([started.team.name, started.members, started.slates], ['Acme', 2, 2])
  assert.equal((await w.service.startMove('alice', { teamId: 'orgA' }))._id, started._id, 'one at a time: the same flow again')
  await w.cloud.approve(started.signIn.userCode)
  const review = await w.until(started._id, ['review', 'failed'])
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
  assert.equal(review.verify.ok, true, JSON.stringify(review.verify))
  assert.deepEqual(review.verify.slates, { sent: 2, arrived: 2 })
  assert.equal(review.verify.sections.slates.sent, 2)
  assert.equal(review.others, 1, 'bob could be invited')
  assert.equal(review.report.into, 'new_team')
  assert.ok(review.progress.bytes > 0)
  // Nothing is visible on Cloud before the yes.
  assert.ok(w.cloud.db.organizations.docs().every((org) => org.hidden), 'hidden until confirmed')
  assert.equal(w.spent.length, 0, 'the move\'s payment is not used up before it goes live')

  const confirming = await w.service.confirmMove('alice', started._id, { invite: false })
  assert.ok(['confirming', 'moved'].includes(confirming.state))
  const moved = await w.until(started._id, ['moved', 'failed'])
  assert.equal(moved.state, 'moved', JSON.stringify(moved.failure))
  assert.equal(moved.cloudUrl, w.cloud.origin + '/')
  assert.equal(w.spent.length, 1, 'live: the move\'s payment is used up, so the next team here pays for its own people')
  const team = w.cloud.db.organizations.docs().find((org) => !org.hidden)
  assert.equal(team.name, 'Acme')
  assert.equal((await w.cloud.db.users.findOne({ _id: w.cloud.account._id })).orgId, team._id, 'the Cloud account owns the moved team')
  // Content equal: the same slates with the same notes on Cloud as here.
  const here = slateTexts(w.self.db.slates.docs())
  const there = slateTexts(w.cloud.db.slates.docs().filter((slate) => slate.orgId === team._id))
  assert.deepEqual(there, here)
  // This install is left exactly as it was.
  assert.equal(w.self.db.slates.docs().length, 2)
  assert.equal(w.self.db.organizations.docs().length, 1)
  // Confirming again is one confirm.
  assert.equal((await w.service.confirmMove('alice', started._id)).state, 'moved')
  assert.equal(w.cloud.db.organizations.docs().filter((org) => org.name === 'Acme').length, 1)
})

test('a sign-in poll that cannot reach Cloud once does not end the move: it keeps asking until approved', async (t) => {
  let dropped = 0
  const w = await world(t, {
    cloudFetch: () => async (url, init) => {
      if (String(url).endsWith('/oauth/token') && dropped < 2) {
        dropped += 1
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })
      }
      return fetch(url, init)
    },
  })
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await new Promise((resolve) => setTimeout(resolve, 30))
  await w.cloud.approve(started.signIn.userCode)
  const review = await w.until(started._id, ['review', 'failed'])
  assert.equal(dropped, 2, 'two polls were dropped')
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
})

test('the move resumes after a restart from where it stopped, without uploading twice', async (t) => {
  const flows = memoryFlows()
  const w = await world(t, { flows })
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(started.signIn.userCode)
  await w.until(started._id, ['review'])
  const imports = (await w.cloud.db.imports.find({}).toArray()).length
  assert.equal(imports, 1)

  // The server restarts: the same flows, a new service (Cloud's token was in memory only).
  const restarted = createMoveService({
    cloud: createCloudClient({ origin: w.cloud.origin }),
    flows,
    isServerAdmin: async (userId) => userId === 'alice',
    preflight: (userId, teamId) => w.self.transfer.preflight(userId, { inTeam: named(teamId) }),
    exportStream: async () => assert.fail('nothing is exported again'),
    install: { label: HOST },
    sleep: w.clock.sleep,
    now: w.clock.now,
  })
  // The review waits; Make it live asks for a new sign-in first, then confirms the same move.
  assert.equal((await restarted.follow('alice', started._id)).state, 'review')
  const asked = await restarted.confirmMove('alice', started._id, { invite: true })
  assert.equal(asked.state, 'signing_in')
  await w.cloud.approve(asked.signIn.userCode)
  const live = await (async () => {
    for (let i = 0; i < 400; i += 1) {
      const flow = await restarted.follow('alice', started._id)
      if (['moved', 'failed'].includes(flow.state)) return flow
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    return null
  })()
  assert.equal(live?.state, 'moved', JSON.stringify(live?.failure))
  assert.equal((await w.cloud.db.imports.find({}).toArray()).length, imports, 'the archive was not sent twice')
  assert.ok(live.invited, 'the others were invited as asked')

  // A restart mid-export: the flow says so and resumes with a new sign-in.
  const stale = { _id: 'f'.repeat(24), kind: 'move', state: 'uploading', userId: 'alice', keys: { start: 'k1', confirm: 'k2' }, createdAt: w.clock.now() + 10, updatedAt: w.clock.now() }
  await flows.insert(stale)
  const told = await restarted.follow('alice', stale._id)
  assert.deepEqual([told.state, told.failure.code], ['needs_sign_in', 'sign_in_ended'])
})

test('a move already waiting on Cloud is replaced only when asked; Cloud\'s daily limit in its own words', async (t) => {
  const w = await world(t)
  // First move: uploaded, left waiting.
  const first = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(first.signIn.userCode)
  await w.until(first._id, ['review'])
  await w.flows.set(first._id, { state: 'cancelled' })
  // A second move finds the first waiting on Cloud.
  const second = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(second.signIn.userCode)
  const blocked = await w.until(second._id, ['failed', 'review'])
  assert.deepEqual([blocked.state, blocked.failure.code], ['failed', 'move_pending'])
  assert.match(blocked.failure.message, /already waiting/)
  // Replace it: the waiting one is discarded on Cloud, and this one goes on.
  const resumed = await w.service.startMove('alice', { replaceWaiting: true, teamId: 'orgA' })
  assert.equal(resumed._id, second._id)
  await w.cloud.approve(resumed.signIn.userCode)
  assert.equal((await w.until(second._id, ['review', 'failed'])).state, 'review')
  assert.ok((await w.cloud.db.imports.find({}).toArray()).some((row) => row.state === 'discarded'))

  // Cloud's limit: three moves a day per person, refused with Cloud's words.
  assert.equal(MOVES_PER_DAY, 3)
  await w.flows.set(second._id, { state: 'cancelled' })
  for (const row of await w.cloud.db.imports.find({}).toArray()) await w.cloud.db.imports.updateOne({ _id: row._id }, { $set: { state: 'discarded' } })
  await w.cloud.db.imports.insertOne({ _id: 'extra-move', state: 'discarded', move: { actorUserId: w.cloud.account._id }, createdAt: new Date(w.clock.now()) })
  const third = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(third.signIn.userCode)
  const limited = await w.until(third._id, ['failed', 'review'])
  assert.deepEqual([limited.state, limited.failure.code], ['failed', 'move_limit'])
  assert.match(limited.failure.message, /3 times a day/)
})

test('a move is the team\'s it was started for: with another team current, nothing starts and nothing is sent', async (t) => {
  const w = await world(t)
  const inTeam = (orgId) => w.self.db.users.updateOne({ _id: 'alice' }, { $set: { orgId } })
  await assert.rejects(w.service.startMove('alice', { teamId: 'orgB' }), { code: 'team_switched' })
  await assert.rejects(w.service.startMove('alice'), { code: 'team_not_named' })
  // started for A; by the time Cloud's sign-in is approved she is in B, which she runs too
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.self.db.organizations.insertOne({ _id: 'orgB', name: 'Other' })
  await w.self.db.permissions.insertOne({ _id: 'p4', userId: 'alice', orgId: 'orgB', claimId: 'admin' })
  await inTeam('orgB')
  await w.cloud.approve(started.signIn.userCode)
  const stopped = await w.until(started._id, ['failed', 'review'])
  assert.equal(stopped.state, 'failed')
  assert.equal(stopped.failure.message, 'You switched to another team on this server. Switch back, then try again.')
  assert.equal(w.cloud.db.organizations.docs().length, 0)
  // the panel in B is told it is another team's; back in A it is hers to go on with
  assert.equal((await w.service.latest('alice')).otherTeam, true)
  await inTeam('orgA')
  assert.equal('otherTeam' in await w.service.latest('alice'), false)
  await inTeam('orgB')
  // a new one for B is B's own, never the stopped one taken up again
  const next = await w.service.startMove('alice', { teamId: 'orgB' })
  assert.notEqual(next._id, started._id)
  assert.equal(next.team.name, 'Other')
})

test('a move that stopped on its way live on Cloud: another one is told what can be done with it, never offered to replace it, and its own page confirms it again', async (t) => {
  const w = await world(t)
  const first = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(first.signIn.userCode)
  await w.until(first._id, ['review'])
  const { importId } = await w.flows.get(first._id)
  const at = async (ago) => w.cloud.db.imports.updateOne({ _id: importId }, { $set: { state: 'confirming', updatedAt: new Date(w.clock.now() - ago) } })
  await at(0)
  await w.flows.set(first._id, { state: 'cancelled' })
  const second = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(second.signIn.userCode)
  const blocked = await w.until(second._id, ['failed', 'review'])
  assert.deepEqual([blocked.state, blocked.failure.code], ['failed', 'move_going_live'])
  assert.match(blocked.failure.message, /going live right now .*Wait a few minutes/)
  await w.flows.set(second._id, { state: 'cancelled' })
  await at(3 * 60_000)
  await w.flows.set(first._id, { state: 'review' })
  await w.service.confirmMove('alice', first._id, { invite: false })
  assert.equal((await w.until(first._id, ['moved', 'failed'])).state, 'moved')
  assert.equal((await w.cloud.db.imports.findOne({ _id: importId })).state, 'confirmed')
})

test('only a team admin who administers this server can move the team', async (t) => {
  const w = await world(t)
  await w.self.db.permissions.deleteMany({ _id: 'p1' })
  await assert.rejects(w.service.startMove('alice', { teamId: 'orgA' }), { code: 'team_admin_required' })
})

// ------------------------------------------------------------------ slates again, after a move

// a board Cloud can't read, so its slate is left out
const broken = { model: { kind: 'workshop', version: 99, lanes: [], cards: [] }, revision: 1 }
async function movedWithout(t, setUp = () => {}, options) {
  const w = await world(t, options)
  w.self.db.slates.rows.get('slateA2').creative = structuredClone(broken)
  await setUp(w)
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  await w.cloud.approve(started.signIn.userCode)
  await w.until(started._id, ['review'])
  await w.service.confirmMove('alice', started._id, { invite: false })
  await w.until(started._id, ['moved'])
  w.move = started._id
  w.team = () => w.cloud.db.organizations.docs().find((org) => !org.hidden)
  w.there = () => w.cloud.db.slates.docs().filter((slate) => slate.orgId === w.team()._id).map((slate) => slate.options.name).sort()
  w.send = async (ids, options) => {
    const flow = await w.service.startSlates('alice', ids, options)
    await w.cloud.approve(flow.signIn.userCode)
    return w.until(flow._id, ['review', 'failed'])
  }
  return w
}

test('slates left out of a move are sent again: into the same team, by its mover, with nobody added and nothing paid twice', async (t) => {
  const w = await movedWithout(t, ({ self }) => Promise.all([
    self.db.slates.rows.get('slateA1').nodes.push({ options: { id: 'to', text: 'See notes', link: { show: true, type: 'url', data: `${self.origin}/canvas/aaaa000002` } } }),
    self.db.comments.insertOne({ _id: 'c1', slateId: 'slateA2', text: 'Nice', createdByUserId: 'bob', createdByUserName: 'Bob B' }),
    self.db.slateAccess.insertOne({ _id: 'g1', slateId: 'slateA2', owningUserId: 'bob', orgId: 'orgA', type: 'private', userId: 'alice', slateAccessPermissionId: 'edit', endedAt: null }),
  ]))
  assert.deepEqual(w.there(), ['Roadmap'])
  // (as SendSlates.jsx says: a link to it on a slate that moved opens the copy here)
  const links = () => JSON.stringify(w.cloud.db.slates.docs().find((slate) => slate.options.name === 'Roadmap').nodes).match(/https:[^"]*\/canvas\/\w+/g)
  assert.deepEqual(links(), [`${w.self.origin}/canvas/aaaa000002`])
  const left = await w.service.leftSlates('alice')
  assert.deepEqual([left.total, left.known, left.slates, left.more, left.flow], [1, true, [{ _id: 'slateA2', name: 'Notes' }], false, null])
  assert.equal(left.notice, false, 'the panel said it when it moved: no notice too')
  // another administrator's later move doesn't take it away
  await w.flows.insert({ ...(await w.flows.get(w.move)), _id: 'later', userId: 'carol', state: 'cancelled', createdAt: w.clock.now() + 1 })
  assert.equal((await w.service.leftSlates('alice'))?.total, 1)
  w.flows.rows.delete('later')
  await assert.rejects(w.service.leftSlates('bob'), { code: 'admin_required' })

  // Bob's slate is put right here, and sent
  delete w.self.db.slates.rows.get('slateA2').creative
  const people = w.cloud.db.users.docs().length, settings = w.cloud.db.orgSettings.docs().length
  const review = await w.send(['slateA2'])
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
  assert.deepEqual([review.kind, review.report.into, review.report.intoName, review.others], ['slates', 'your_team', 'Acme', 0])
  assert.deepEqual([review.verify.ok, review.verify.slates], [true, { sent: 1, arrived: 1 }], JSON.stringify(review.verify))
  assert.deepEqual(w.there(), ['Roadmap'], 'not there before the yes')
  assert.equal('slateIds' in review || 'first' in review, false)
  await w.service.confirmMove('alice', review._id, { invite: true })
  await w.until(review._id, ['moved'])

  assert.deepEqual(w.there(), ['Notes', 'Roadmap'])
  assert.deepEqual(links(), [`${w.self.origin}/canvas/aaaa000002`])
  assert.equal(w.cloud.db.organizations.docs().length, 1, 'the same team')
  assert.equal(w.cloud.db.users.docs().length, people, 'nobody was added')
  assert.equal(w.cloud.db.orgSettings.docs().length, settings)
  assert.equal(w.spent.length, 1, 'only the move used a payment')
  const notes = w.cloud.db.slates.docs().find((slate) => slate.options.name === 'Notes')
  assert.equal(notes.userId, w.cloud.account._id)
  assert.deepEqual(w.cloud.db.comments.docs().map(({ text, createdByUserId, createdByUserName, slateId }) => [text, createdByUserId, createdByUserName, slateId]), [['Nice', null, 'Bob B', notes._id]], 'Bob keeps his words')
  const after = await w.service.leftSlates('alice')
  assert.deepEqual([after.total, after.slates, after.flow.state], [0, [], 'moved'], 'nothing is left')
  assert.equal((await w.service.latest('alice'))._id, w.move, 'the move is still the move')
})

test('a slate with a cut-out photo that is sent again: the photo and the one it was made from are both on Cloud, and its links too', async (t) => {
  // uploads as the app names them, of a person who has no account here any more: the team's
  const upload = (name) => `2026/12/21/u_${'g'.repeat(17)}_${name.padEnd(17, '0')}.png`
  const [photo, cut, lost] = ['photo', 'cut', 'lost'].map(upload)
  const CUT = Buffer.concat([PNG, Buffer.from('cut out')])
  const w = await movedWithout(t, ({ self }) => {
    const at = (key) => `${self.origin}/files/${key}`
    self.files.set(photo, PNG).set(cut, CUT)
    self.db.slates.rows.get('slateA1').nodes[0].options.image = at(photo)
    const { nodes } = self.db.slates.rows.get('slateA2')
    // cut out of the picture the other slate shows, which has moved by now; and one whose photo is gone here too
    Object.assign(nodes[0].options, { image: withOriginal(at(cut), at(photo)), text: `${self.origin}/canvas/aaaa000002 is this slate, ${self.origin}/canvas/aaaa000001 the other` })
    nodes[1].options.image = withOriginal(at(cut), at(lost))
  })
  const roadmap = () => w.cloud.db.slates.docs().find((slate) => slate.options.name === 'Roadmap')
  const bytesAt = (url) => w.cloud.files.get(url.slice(`${w.cloud.origin}/files/`.length))
  const before = structuredClone(roadmap()), filesBefore = [...w.cloud.files.keys()]
  assert.ok(bytesAt(before.nodes[0].options.image)?.equals(PNG), 'the move brought the other slate\'s picture')
  delete w.self.db.slates.rows.get('slateA2').creative

  // taken back before it is live: what the move brought stays
  const first = await w.send(['slateA2'])
  assert.equal(first.state, 'review', JSON.stringify(first.failure))
  await w.service.cancel('alice', first._id)
  assert.deepEqual([...w.cloud.files.keys()], filesBefore)

  const review = await w.send(['slateA2'])
  assert.deepEqual([review.state, review.verify.slates, review.verify.files], ['review', { sent: 1, arrived: 1 }, 2], JSON.stringify(review))
  assert.deepEqual(review.verify.skipped.map(({ section, id, reason }) => [section, id, reason]), [['files', `${w.self.origin}/files/${lost}`, 'left_out_by_export:missing']], 'the photo that is gone is counted')
  await w.service.confirmMove('alice', review._id, { invite: false })
  await w.until(review._id, ['moved'])

  const notes = w.cloud.db.slates.docs().find((slate) => slate.options.name === 'Notes')
  const [one, two] = notes.nodes.map((node) => node.options)
  assert.ok(bytesAt(pictureOnly(one.image))?.equals(CUT) && bytesAt(originalOf(one.image))?.equals(PNG), one.image)
  assert.equal(pictureOnly(two.image), pictureOnly(one.image), 'one file, however many notes show it')
  assert.equal(originalOf(two.image), `${w.self.origin}/files/${lost}`)
  // its link to itself is the slate there; the one to a slate that moved earlier opens there when it is pressed (moved-links.mjs)
  assert.equal(one.text, `${w.cloud.origin}/canvas/${notes.shareId} is this slate, ${w.self.origin}/canvas/aaaa000001 the other`)
  assert.deepEqual(roadmap(), before, 'the slate that moved earlier is as it was')
  assert.ok(filesBefore.every((key) => w.cloud.files.has(key)))
})

test('a slate one may not open is neither named nor sent, and it is asked again when the slates leave', async (t) => {
  const w = await movedWithout(t)
  delete w.self.db.slates.rows.get('slateA2').creative
  w.self.closed.add('slateA2')
  assert.deepEqual([(await w.service.leftSlates('alice')).total, (await w.service.leftSlates('alice')).slates], [1, []], 'counted, not named')
  assert.deepEqual((await w.service.findSlates('alice')).slates.map((slate) => slate.name), ['Roadmap'])
  await assert.rejects(w.service.startSlates('alice', ['slateA2']), { code: 'no_slates' })
  await assert.rejects(w.service.startSlates('alice', ['of another team']), { code: 'no_slates' })
  w.self.closed.clear()

  // open when it was picked, closed by the time it is sent
  const flow = await w.service.startSlates('alice', ['slateA1', 'slateA2'])
  w.self.closed.add('slateA2')
  await w.cloud.approve(flow.signIn.userCode)
  const review = await w.until(flow._id, ['review', 'failed'])
  assert.equal(review.state, 'review', JSON.stringify(review.failure))
  assert.deepEqual(review.verify.slates, { sent: 1, arrived: 1 })
  assert.deepEqual(importLeftOut(review.verify).named.map(({ name, why }) => [name, why]), [['One slate (the report has no name for it)', "You can't open it on this server now, so it wasn't sent."]])
  assert.ok(!w.cloud.db.slates.docs().some((slate) => slate.options.name === 'Notes'))
  await w.service.cancel('alice', review._id)
  assert.equal((await w.service.leftSlates('alice')).total, 1, 'still left')

  // all of them closed: nothing leaves
  w.self.closed.clear()
  const second = await w.service.startSlates('alice', ['slateA2'])
  w.self.closed.add('slateA2')
  await w.cloud.approve(second.signIn.userCode)
  const failed = await w.until(second._id, ['review', 'failed'])
  assert.deepEqual([failed.state, failed.failure.code], ['failed', 'no_slates'])
  // no longer an admin of the team: not even a name
  w.self.db.permissions.rows.delete('p1')
  await assert.rejects(w.service.findSlates('alice'), { code: 'team_admin_required' })
})

test('slates go only to the account that moved the team, and only into that team', async (t) => {
  const w = await movedWithout(t)
  delete w.self.db.slates.rows.get('slateA2').creative
  const flow = await w.service.startSlates('alice', ['slateA2'])
  const move = w.cloud.db.imports.docs()[0]
  await w.cloud.db.imports.updateOne({ _id: move._id }, { $set: { 'move.actorUserId': 'someone else' } })
  await w.cloud.approve(flow.signIn.userCode)
  const other = await w.until(flow._id, ['review', 'failed'])
  assert.deepEqual([other.state, other.failure.code], ['failed', 'other_account'])
  assert.equal(w.cloud.db.slates.docs().length, 1, 'nothing left this server')
  await w.cloud.db.imports.updateOne({ _id: move._id }, { $set: { 'move.actorUserId': w.cloud.account._id } })

  // another team of theirs is the one they are in now
  await w.cloud.db.organizations.insertOne({ _id: 'orgB', name: 'Bakery' })
  await w.cloud.db.permissions.insertOne({ _id: 'pb', userId: w.cloud.account._id, orgId: 'orgB', claimId: 'admin' })
  await w.cloud.db.users.updateOne({ _id: w.cloud.account._id }, { $set: { orgId: 'orgB', isOrgOwner: true } })
  const wrong = await w.send(['slateA2'])
  assert.deepEqual([wrong.state, wrong.failure.code], ['failed', 'other_team'])
  assert.match(wrong.failure.message, /^On Slatebox Cloud Bakery is your team right now/)
  assert.equal(w.cloud.db.slates.docs().length, 1, 'taken back')
})

test('Cloud has to say which team the slates go into: with either half missing nothing is added', async (t) => {
  let hide = null // which half of the answer is taken out
  const w = await movedWithout(t, () => {}, { cloudFetch: () => async (url, options) => {
    const answer = await fetch(url, options)
    if (!hide || !/json/.test(answer.headers.get('content-type') || '')) return answer
    const body = JSON.parse(await answer.text(), (key, value) => (key === hide && (key !== 'into' || typeof value === 'object') ? undefined : value))
    return new Response(JSON.stringify(body), { status: answer.status, headers: { 'content-type': 'application/json' } })
  } })
  delete w.self.db.slates.rows.get('slateA2').creative
  for (const half of ['teamId', 'into']) {
    const flow = await w.service.startSlates('alice', ['slateA2'])
    hide = half
    await w.cloud.approve(flow.signIn.userCode)
    const refused = await w.until(flow._id, ['review', 'failed'])
    hide = null
    assert.deepEqual([refused.state, refused.failure?.code], ['failed', 'team_unknown'], half)
    // unsaid from the start, nothing is even sent; unsaid afterwards, what was sent is taken back
    assert.equal(w.cloud.db.imports.docs().filter((row) => row.state === 'discarded').length, half === 'into' ? 1 : 0, half)
    assert.equal(w.cloud.db.slates.docs().length, 1, `${half}: nothing stays there`)
    await w.service.cancel('alice', flow._id)
  }
})

// Alice runs a second team here, Bakery, with slates of its own.
function secondTeam({ self }) {
  self.db.organizations.rows.set('orgB', { _id: 'orgB', name: 'Bakery' })
  self.db.permissions.rows.set('pB', { _id: 'pB', userId: 'alice', orgId: 'orgB', claimId: 'admin' })
  self.db.slates.rows.set('slateB1', { _id: 'slateB1', shareId: 'bbbb000001', userId: 'alice', orgId: 'orgB', options: { id: 'slateB1', shareId: 'bbbb000001', name: 'Bread' }, nodes: [] })
  return (orgId) => { self.db.users.rows.get('alice').orgId = orgId }
}

test('slates are sent again only from the team that moved: in another team of theirs nothing is listed, named or sent', async (t) => {
  const w = await movedWithout(t)
  const switchTo = secondTeam(w)
  delete w.self.db.slates.rows.get('slateA2').creative
  switchTo('orgB')
  assert.equal(await w.service.leftSlates('alice'), null, 'no notice')
  for (const ask of [() => w.service.findSlates('alice', ''), () => w.service.startSlates('alice', ['slateB1']), () => w.service.startSlates('alice', ['slateA2'])])
    await assert.rejects(ask(), (error) => error.code === 'team_switched' && /belong to Acme\. Switch to that team/.test(error.message))
  switchTo('orgA')
  assert.equal((await w.service.leftSlates('alice')).total, 1)

  // switched between the sign-in and the packing
  const flow = await w.service.startSlates('alice', ['slateA2'])
  switchTo('orgB')
  await w.cloud.approve(flow.signIn.userCode)
  const stopped = await w.until(flow._id, ['review', 'failed'])
  assert.deepEqual([stopped.state, stopped.failure.code], ['failed', 'team_switched'])
  assert.match(stopped.failure.message, /belong to Acme/)
  assert.equal(w.cloud.db.slates.docs().length, 1, 'nothing left this server')
  // back in the team, the same sending goes on
  switchTo('orgA')
  await w.cloud.approve((await w.service.resumeMove('alice', flow._id)).signIn.userCode)
  assert.equal((await w.until(flow._id, ['review', 'failed'])).state, 'review')

  // a move from before the team was kept: the team its left-out slates are in, or a refusal
  await w.service.cancel('alice', flow._id)
  await w.flows.set(w.move, { teamId: undefined })
  switchTo('orgB')
  await assert.rejects(w.service.findSlates('alice', ''), { code: 'team_switched' })
  switchTo('orgA')
  assert.equal((await w.service.leftSlates('alice')).total, 1)
  assert.equal((await w.flows.get(w.move)).teamId, 'orgA', 'kept from now on')
  await w.flows.set(w.move, { teamId: undefined })
  w.self.db.slates.rows.delete('slateA2')
  assert.equal(await w.service.leftSlates('alice'), null)
  await assert.rejects(w.service.findSlates('alice', ''), { code: 'team_unknown' })
})

test('a move is of the team it was started for, also when its administrator switches before it is packed', async (t) => {
  const w = await world(t)
  const switchTo = secondTeam(w)
  const flow = await w.service.startMove('alice', { teamId: 'orgA' })
  switchTo('orgB')
  await w.cloud.approve(flow.signIn.userCode)
  const stopped = await w.until(flow._id, ['review', 'failed'])
  assert.deepEqual([stopped.state, stopped.failure.code], ['failed', 'team_switched'])
  assert.equal(w.cloud.db.slates.docs().length, 0)
})

test('another administrator of the server sees that a team moves, without the sign-in code or the names of its slates', async (t) => {
  const w = await world(t)
  w.admins.add('bob')
  w.self.db.slates.rows.get('slateA2').creative = structuredClone(broken)
  const started = await w.service.startMove('alice', { teamId: 'orgA' })
  assert.ok(started.signIn.userCode)
  for (const seen of [await w.service.latest('bob'), await w.service.follow('bob', started._id)]) assert.deepEqual([seen.state, seen.signIn, seen.other], ['signing_in', null, true])
  await w.cloud.approve(started.signIn.userCode)
  await w.until(started._id, ['review'])
  const names = (flow) => flow.verify.skipped.filter((row) => row.section === 'slates').map((row) => row.name)
  assert.deepEqual(names(await w.service.latest('alice')), ['Notes'])
  assert.equal((await w.service.latest('alice')).other, undefined)
  for (const seen of [await w.service.latest('bob'), await w.service.follow('bob', started._id)]) assert.deepEqual(names(seen), [undefined])
  assert.deepEqual(names(await w.service.cancel('bob', started._id)), [undefined])
})

test('slates one can\'t open never hide those one can: the list is cut after asking', async (t) => {
  const w = await movedWithout(t)
  delete w.self.db.slates.rows.get('slateA2').creative
  const ids = Array.from({ length: 300 }, (_, i) => `x${String(i).padStart(3, '0')}`)
  for (const id of ids) {
    w.self.db.slates.rows.set(id, { _id: id, shareId: id, userId: 'bob', orgId: 'orgA', options: { id, name: `A ${id}` }, nodes: [] })
    w.self.closed.add(id)
  }
  assert.deepEqual((await w.service.findSlates('alice', '')).slates.map((slate) => slate.name), ['Notes', 'Roadmap'])
  const flow = await w.service.startSlates('alice', [...ids, 'slateA2'])
  assert.equal(flow.state, 'signing_in')
  await w.service.cancel('alice', flow._id)
  w.self.closed.clear()
  const open = await w.service.findSlates('alice', '')
  assert.deepEqual([open.slates.length, open.more], [200, true])
})

test('a move from before names were kept: told once, the number and the first of them, and one picks from a list', async (t) => {
  const w = await movedWithout(t)
  const old = async (skipped, more = {}) => {
    const { verify } = await w.flows.get(w.move)
    await w.flows.set(w.move, { told: undefined, verify: { ...verify, skipped, sections: { ...verify.sections, slates: { sent: 40, arrived: 6, skipped: 34 } } }, ...more })
  }
  await old([{ section: 'slates', id: 'slateA2', reason: 'hash_mismatch' }])
  const left = await w.service.leftSlates('alice')
  assert.deepEqual([left.total, left.known, left.slates, left.notice], [34, false, [{ _id: 'slateA2', name: 'Notes' }], true])
  assert.deepEqual((await w.service.findSlates('alice', 'road')).slates, [{ _id: 'slateA1', name: 'Roadmap' }])
  assert.deepEqual((await w.service.findSlates('alice', '.*')).slates, [], 'words, not a pattern')
  await w.service.closeNotice('alice')
  assert.equal((await w.service.leftSlates('alice')).notice, false, 'closed for good')
  await assert.rejects(w.service.startSlates('alice', Array.from({ length: 501 }, (_, i) => `s${i}`)), { code: 'too_many' })
})
