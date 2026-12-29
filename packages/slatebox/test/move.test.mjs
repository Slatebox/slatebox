// slatebox migrate / import / export (src/move.mjs) against two fake Slatebox servers: the
// archive downloaded from one is the archive uploaded to the other, encrypted with a passphrase
// made here; each token goes only to its own server and is never printed; nothing is confirmed
// without a yes; invitations: asked once at a terminal (yes by default), --invite / --no-invite,
// none from a script; the archive stays after the move unless the person says to delete it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cli, sandbox } from './fakes.mjs'

const OWN = 'https://boards.acme.test'
const CLOUD = 'http://127.0.0.1:3999'
const OWN_TOKEN = 'sbx_own_token_0123456789abcdef'
const CLOUD_TOKEN = 'sbx_cloud_token_0123456789abcdef'
const DEVICE_TOKEN = 'sbo_device_move_token_0123456789'
const ARCHIVE = Buffer.from('fake archive bytes '.repeat(2000))
const REPORT = {
  team: { name: 'Acme' },
  sections: { slates: { created: 2 }, presentations: { created: 1 }, comments: { created: 1 } },
  files: { created: 3 },
  people: [{ name: 'Alice A', email: 'alice@acme.test', owner: true }, { name: 'Bob B', email: 'bob@acme.test' }],
  library: [{ title: 'Launch board', kind: 'component', was: 'published' }],
  ai: { imported: [{ name: 'ours', provider: 'openai-compatible', needsKey: true }] },
  tokens: [{ person: 'Alice A', name: 'CI bot', scopes: ['slates:read'] }],
  skipped: [],
}

// One fake server: the team export and move actions, and the two one-time addresses.
function fakeServer(origin, token, { place = null, seats = {}, links = null, into = 'new_team', refuse = {}, pending = null, deviceScope = null, report = REPORT } = {}) {
  const state = { requests: [], uploaded: null, uploadPassphrase: null, downloadPassphrase: null, confirmed: null, discarded: [], moves: pending ? [pending] : [], deviceScope: null }
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  state.handle = async (url, init = {}) => {
    const u = new URL(url)
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([key, value]) => [key.toLowerCase(), value]))
    const route = `${init.method || 'GET'} ${u.pathname}`
    state.requests.push({ route, headers })
    if (route === 'POST /oauth/device_authorization') {
      state.deviceScope = new URLSearchParams(init.body).get('scope')
      if (deviceScope === 'refuse') return json(400, { error: 'invalid_scope', error_description: 'This client may ask for team-addresses only.' })
      return json(200, { device_code: 'device-code-0123456789abcdef', user_code: 'WDJB-MJHT', verification_uri: `${origin}/device`, expires_in: 600, interval: 1 })
    }
    if (route === 'POST /oauth/token') return json(200, { access_token: DEVICE_TOKEN, token_type: 'Bearer', expires_in: 900 })
    if (u.pathname.startsWith('/api/v1/')) {
      const bearer = headers.authorization?.replace(/^Bearer /, '')
      if (bearer !== token && bearer !== DEVICE_TOKEN) return json(401, { error: { code: 'unauthorized', message: 'A valid Slatebox API token is required.' } })
      if (refuse[route]) return json(403, { error: { code: refuse[route], message: 'Refused.' } })
      if (route === 'POST /api/v1/team/export') return json(200, { downloadUrl: `https://internal.example/team-transfer/export/${'e'.repeat(43)}`, method: 'POST', expiresAt: 'x', team: { name: 'Acme' }, members: 2, slates: 2 })
      if (route === 'POST /api/v1/team/moves') {
        if (state.moves.some((move) => move.state === 'confirming')) return json(409, { error: { code: 'move_pending', message: 'A move of yours stopped on its way live (OLD1). Confirm it again: it goes on from where it stopped.' } })
        if (state.moves.some((move) => move.state === 'pending')) return json(409, { error: { code: 'move_pending', message: 'You have a move waiting.' } })
        return json(200, { uploadUrl: `${origin}/team-transfer/move/${'m'.repeat(43)}`, method: 'POST', expiresAt: 'x', maxBytes: 2 ** 31, into })
      }
      if (route === 'GET /api/v1/team/moves') return json(200, { moves: state.moves })
      const confirm = /^POST \/api\/v1\/team\/moves\/([^/]+)\/confirm$/.exec(route)
      if (confirm) {
        state.confirmed = { importId: confirm[1], invite: JSON.parse(init.body).invite }
        return json(200, { importId: confirm[1], state: 'confirmed', teamId: 'T1', merged: into === 'your_team', seats: { mover: 'Alice A', matched: [], ...seats }, invited: { sent: state.confirmed.invite && !links ? 1 : 0, needsConsent: [], mailDisabled: state.confirmed.invite && links ? links.length : 0, unverified: [] } })
      }
      const invite = /^POST \/api\/v1\/team\/moves\/([^/]+)\/invite$/.exec(route)
      if (invite) {
        state.invitedLater = { importId: invite[1], ...JSON.parse(init.body) }
        if (links) return json(200, state.invitedLater.email ? { importId: invite[1], email: state.invitedLater.email, outcome: 'link', link: links[0].link } : { importId: invite[1], state: 'confirmed', invited: { sent: 0 }, now: { sent: 0, links } })
        if (state.invitedLater.email) return json(200, { importId: invite[1], email: state.invitedLater.email, outcome: 'asked' })
        return json(200, { importId: invite[1], state: 'confirmed', invited: { sent: 1, asked: [], needsConsent: [], mailDisabled: 0, unverified: [] }, now: { sent: 1, asked: [], needsConsent: [], mailDisabled: 0, unverified: [] } })
      }
      const discard = /^POST \/api\/v1\/team\/moves\/([^/]+)\/discard$/.exec(route)
      if (discard) {
        state.discarded.push(discard[1])
        state.moves = state.moves.filter((move) => move.importId !== discard[1])
        return json(200, { importId: discard[1], state: 'discarded' })
      }
    }
    if (route === `POST /team-transfer/export/${'e'.repeat(43)}`) {
      state.downloadPassphrase = headers['slatebox-export-passphrase']
      state.kept = headers['slatebox-passphrase-kept']
      return new Response(ARCHIVE, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
    }
    if (route === `POST /team-transfer/move/${'m'.repeat(43)}`) {
      state.uploaded = Buffer.from(await new Response(init.body).arrayBuffer())
      state.uploadPassphrase = Buffer.from(headers['slatebox-export-passphrase-base64'], 'base64url').toString('utf8')
      return json(201, { importId: 'MOVE1', state: 'pending', report, ...(place && { yourPlace: place }) })
    }
    return json(404, { error: { code: 'unknown_route', message: route } })
  }
  return state
}

function world(options = {}) {
  const own = fakeServer(OWN, OWN_TOKEN, options.own)
  const cloud = fakeServer(CLOUD, CLOUD_TOKEN, options.cloud)
  const fetch = async (url, init) => {
    const { origin } = new URL(url)
    if (origin === OWN || origin === 'https://internal.example') return own.handle(url.replace('https://internal.example', OWN), init)
    if (origin === CLOUD) return cloud.handle(url, init)
    throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
  }
  return { own, cloud, fetch, home: sandbox() }
}

const run = (w, argv, { env = {}, ...rest } = {}) =>
  cli(argv, { home: w.home, fetch: w.fetch, env: { SLATEBOX_CLOUD_URL: CLOUD, ...env }, io: { sleep: async () => {}, deviceLabel: 'test-box', openBrowser: () => {} }, ...rest })

test('migrate --to cloud: the archive downloaded from your server is the one Cloud gets, encrypted, confirmed, and kept afterwards for a script', async () => {
  const w = world()
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--json'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(result.code, 0, result.stderr)
  assert.ok(w.cloud.uploaded.equals(ARCHIVE), 'the same bytes arrive')
  assert.ok(w.own.downloadPassphrase && w.own.downloadPassphrase.length >= 24, 'encrypted with a passphrase made here')
  assert.equal(w.own.kept, 'apart', 'it says the passphrase is not beside the file, so quiz scores come')
  assert.equal(w.cloud.uploadPassphrase, w.own.downloadPassphrase)
  assert.deepEqual(w.cloud.confirmed, { importId: 'MOVE1', invite: false }, 'nobody is invited unless asked')
  // Each token went only to its own server, and the one-time addresses got no token at all.
  for (const request of w.own.requests) if (request.headers.authorization) assert.equal(request.headers.authorization, `Bearer ${OWN_TOKEN}`)
  for (const request of w.cloud.requests) if (request.headers.authorization) assert.equal(request.headers.authorization, `Bearer ${CLOUD_TOKEN}`)
  for (const request of [...w.own.requests, ...w.cloud.requests].filter((r) => r.route.includes('/team-transfer/'))) assert.equal(request.headers.authorization, undefined)
  // The download address the server named by another host was fetched from the server's own origin.
  assert.ok(w.own.requests.some((r) => r.route.startsWith('POST /team-transfer/export/')))
  // Never printed: the tokens, the passphrase.
  for (const secret of [OWN_TOKEN, CLOUD_TOKEN, w.own.downloadPassphrase]) assert.equal((result.stdout + result.stderr).includes(secret), false)
  const done = result.events.find((event) => event.event === 'done')
  assert.deepEqual([done.moved, done.importId, done.from, done.to], [true, 'MOVE1', OWN, CLOUD])
  assert.ok(result.events.some((event) => event.event === 'move' && event.report.team.name === 'Acme'))
  // A script is never asked: the archive stays (the default is no), and the done event names it.
  const kept = readdirSync(join(w.home, 'moves')).sort()
  assert.ok(kept.length === 1 && kept[0].endsWith('.sbxteam'), 'the archive alone: whoever copies this folder copies no passphrase')
  const keys = join(w.home, 'move-keys')
  assert.deepEqual(readdirSync(keys), [`${kept[0]}.key`])
  assert.deepEqual([statSync(keys).mode & 0o777, statSync(join(keys, `${kept[0]}.key`)).mode & 0o777], [0o700, 0o600])
  assert.equal(done.archive, join(w.home, 'moves', kept[0]))
})

test('after the move: the archive is deleted only when the person says so, or with --delete-archive; otherwise the command is printed', async () => {
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  const kept = world()
  const keptRun = await run(kept, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env })
  assert.equal(keptRun.code, 0, keptRun.stderr)
  assert.match(keptRun.stdout, /The archive is kept at \S+\/moves\/\S+\.sbxteam \(encrypted\)\. Its passphrase is in \S+\/move-keys\/\S+\.sbxteam\.key\. Send the passphrase separately from the file\. To delete both: rm \S+\.sbxteam \S+\/move-keys\/\S+\.sbxteam\.key/)
  const flag = world()
  assert.equal((await run(flag, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--delete-archive'], { env })).code, 0)
  assert.deepEqual([readdirSync(join(flag.home, 'moves')), readdirSync(join(flag.home, 'move-keys'))], [[], []], 'the archive and its key are gone')
  // At a terminal: start, make it live, invite (yes), delete the archive? The default is no.
  const asked = world()
  const no = await run(asked, ['migrate', '--to', 'cloud', '--from', OWN], { tty: true, input: 'y\ny\ny\n\n', env })
  assert.equal(no.code, 0, no.stderr)
  assert.match(no.stderr, /Delete the archive from this computer now\?/)
  assert.deepEqual([readdirSync(join(asked.home, 'moves')).length, readdirSync(join(asked.home, 'move-keys')).length], [1, 1], 'Enter keeps both')
  const yes = world()
  assert.equal((await run(yes, ['migrate', '--to', 'cloud', '--from', OWN], { tty: true, input: 'y\ny\ny\ny\n', env })).code, 0)
  assert.deepEqual([readdirSync(join(yes.home, 'moves')), readdirSync(join(yes.home, 'move-keys'))], [[], []])
})

test('invitations: asked once at a terminal with yes by default, --no-invite and --invite answer ahead, a script sends none and says how to later', async () => {
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  // Enter at the question: yes.
  const enter = world()
  const byDefault = await run(enter, ['migrate', '--to', 'cloud', '--from', OWN], { tty: true, input: 'y\ny\n\n\n', env })
  assert.equal(byDefault.code, 0, byDefault.stderr)
  assert.match(byDefault.stderr, /Send invitations to the 1 other member now\?/)
  assert.deepEqual(enter.cloud.confirmed, { importId: 'MOVE1', invite: true })
  // --no-invite: never asked, nobody invited, the later command printed.
  const off = world()
  const none = await run(off, ['migrate', '--to', 'cloud', '--from', OWN, '--no-invite'], { tty: true, input: 'y\ny\n\n', env })
  assert.equal(none.code, 0, none.stderr)
  assert.doesNotMatch(none.stderr, /Send invitations/)
  assert.deepEqual(off.cloud.confirmed, { importId: 'MOVE1', invite: false })
  assert.match(none.stdout, /slatebox migrate invite MOVE1 --to cloud/)
  // A script with --invite invites; without it, nobody.
  const scripted = world()
  assert.equal((await run(scripted, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--invite'], { env })).code, 0)
  assert.deepEqual(scripted.cloud.confirmed, { importId: 'MOVE1', invite: true })
  // Later: everyone not invited yet, or one checked address.
  const later = world()
  const all = await run(later, ['migrate', 'invite', 'MOVE1', '--to', 'cloud', '--yes'], { env })
  assert.equal(all.code, 0, all.stderr)
  assert.deepEqual(later.cloud.invitedLater, { importId: 'MOVE1' })
  assert.match(all.stdout, /Invitations sent: 1/)
  const one = await run(later, ['migrate', 'invite', 'MOVE1', '--to', 'cloud', '--email', 'bob@acme.test', '--yes'], { env })
  assert.equal(one.code, 0, one.stderr)
  assert.deepEqual(later.cloud.invitedLater, { importId: 'MOVE1', email: 'bob@acme.test' })
  assert.match(one.stdout, /bob@acme\.test: asked to join/)
  assert.equal((await run(later, ['migrate', 'invite', '--to', 'cloud', '--yes'], { env })).code, 2, 'a move id is needed')
})

test('whose place becomes the mover\'s is said before the yes, and afterwards who waits, why and how to invite them', async () => {
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  const place = { place: 'owner', name: 'Alice A', says: 'The slates of Alice A come to your account.' }
  const seats = { waiting: ['Bob B (bob@acme.test): the old server never confirmed this address'], note: 'These places wait.', scoresWait: '1 quiz result that came for alice@acme.test waits.' }
  const w = world({ cloud: { place, seats } })
  const said = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--no-invite'], { tty: true, input: 'y\nn\n', env })
  assert.match(said.stdout, /Your place: +The slates of Alice A come to your account\./)
  assert.equal(w.cloud.confirmed, null, 'read before anything is live')
  const done = await run(world({ cloud: { place, seats } }), ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env })
  assert.equal(done.code, 0, done.stderr)
  assert.match(done.stdout, /^1 quiz result that came for alice@acme\.test waits\.$/m)
  assert.match(done.stdout, /These places wait\.\n +Bob B \(bob@acme\.test\): the old server never confirmed this address\n.*slatebox migrate invite MOVE1 --email <address> --to cloud/)
})

test('a server that sends no email: the command gives each invitation\'s link to hand over', async () => {
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  const link = `${OWN}/team-move/join?token=${'t'.repeat(43)}`
  const w = world({ cloud: { links: [{ email: 'bob@acme.test', link }] } })
  const live = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--invite'], { env })
  assert.match(live.stdout, /1 not sent: .* cannot send email yet \(links to hand over yourself: .*migrate invite MOVE1 --to cloud\)/)
  for (const more of [[], ['--email', 'bob@acme.test']]) {
    const given = await run(w, ['migrate', 'invite', 'MOVE1', '--to', 'cloud', '--yes', ...more], { env })
    assert.equal(given.code, 0, given.stderr)
    assert.ok(given.stdout.includes(`  bob@acme.test: ${link}`), given.stdout)
    assert.match(given.stdout, /Send each person their own link yourself/)
  }
})

test('an older server than the archive: the refusal says to update that server', async () => {
  const w = world()
  const original = w.cloud.handle
  w.cloud.handle = async (url, init) => (new URL(url).pathname.startsWith('/team-transfer/move/') ? new Response(JSON.stringify({ error: { code: 'section_unknown', message: 'The archive has a section this server does not know (library).' } }), { status: 422 }) : original(url, init))
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(result.code, 4)
  assert.match(result.stderr, /runs an older Slatebox than the archive needs: update that server/)
  assert.match(result.stderr, /slatebox import .*\.sbxteam --to cloud/, 'the archive is kept to finish once updated')
})

test('migrate --to cloud without --yes and nobody to ask stops before anything is downloaded', async () => {
  const w = world()
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--json'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(result.code, 3)
  assert.ok(result.events.some((event) => event.event === 'plan' && event.team === 'Acme' && event.into === 'new_team'))
  assert.equal(w.own.downloadPassphrase, null)
  assert.equal(w.cloud.uploaded, null)
})

test('at a terminal: the plan, then the yes, then the choice to invite', async () => {
  const w = world({ cloud: { into: 'your_team' } })
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN], { tty: true, input: 'y\ny\ny\nn\n', env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /into the team you own there/)
  assert.match(result.stdout, /Library: +1 item \(sent to the review queue there/)
  assert.match(result.stdout, /Agent keys: +add the keys again for ours/)
  assert.match(result.stderr, /Send invitations to the 1 other member now\? \[Y\/n\]/)
  assert.deepEqual(w.cloud.confirmed, { importId: 'MOVE1', invite: true })
  assert.match(result.stdout, /Invitations sent: 1/)
})

test('Cloud signs in with a code for team:export and team:move when no token is given', async () => {
  const w = world()
  const result = await run(w, ['import', '--from', 'cloud', '--to', OWN, '--yes', '--json'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN } })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(w.cloud.deviceScope, 'team:export team:move')
  assert.ok(w.own.uploaded.equals(ARCHIVE))
  assert.match(result.stderr, /WDJB-MJHT/)
  assert.match(result.stderr, /Sign in to Slatebox to move your team from Slatebox Cloud/)
  // Every Cloud call of the move went with the device sign-in's token.
  for (const request of w.cloud.requests.filter((r) => r.route.includes('/api/v1/'))) assert.equal(request.headers.authorization, `Bearer ${DEVICE_TOKEN}`)
  assert.equal((result.stdout + result.stderr).includes(DEVICE_TOKEN), false)
})

test('a Cloud that cannot sign in for a move says how to use a token instead', async () => {
  const w = world({ cloud: { deviceScope: 'refuse' } })
  const result = await run(w, ['import', '--from', 'cloud', '--to', OWN, '--yes'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN } })
  assert.equal(result.code, 4)
  assert.match(result.stderr, /SLATEBOX_CLOUD_TOKEN/)
  assert.equal(w.own.uploaded, null)
})

test('your own server\'s token is needed: asked for at a terminal (hidden), refused with the reason in a script', async () => {
  const w = world()
  const script = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env: { SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(script.code, 3)
  assert.match(script.stderr, /SLATEBOX_API_TOKEN/)
  const asked = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { tty: true, input: `${OWN_TOKEN}\n`, env: { SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(asked.code, 0, asked.stderr)
  assert.equal((asked.stdout + asked.stderr).includes(OWN_TOKEN), false)
})

test('a refusal comes before anything is downloaded, with what to do', async () => {
  const w = world({ cloud: { refuse: { 'POST /api/v1/team/moves': 'team_owner_required' } } })
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(result.code, 4)
  assert.match(result.stderr, /Only the owner of your team there can move a team into it/)
  assert.equal(w.own.downloadPassphrase, null)
})

test('a move already waiting is discarded only with --replace-waiting', async () => {
  const pending = { importId: 'OLD1', state: 'pending', teamName: 'Acme' }
  const w = world({ cloud: { pending } })
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  const refused = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env })
  assert.equal(refused.code, 4)
  assert.match(refused.stderr, /--replace-waiting/)
  assert.deepEqual(w.cloud.discarded, [])
  const replaced = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--replace-waiting'], { env })
  assert.equal(replaced.code, 0, replaced.stderr)
  assert.deepEqual(w.cloud.discarded, ['OLD1'])
})

test('a move that stopped on its way live is finished, not replaced, and nothing new is sent before that', async () => {
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  const half = { importId: 'OLD1', state: 'confirming', stopped: true, teamName: 'Acme' }
  const w = world({ cloud: { pending: half } })
  const asked = await run(w, ['migrate', '--to', 'cloud', '--from', OWN], { env })
  assert.match(asked.stderr, /A move of Acme stopped on its way live on .*Finish it now\?/)
  assert.equal(w.cloud.confirmed, null)
  const finished = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--replace-waiting'], { env })
  assert.deepEqual([w.cloud.confirmed, w.cloud.discarded, w.cloud.uploaded], [{ importId: 'OLD1', invite: false }, [], null])
  assert.match(finished.stdout + finished.stderr, /Acme is live on .*The move from before is finished\. Nothing new was sent/s)
  // one that is still at work is left alone
  const busy = world({ cloud: { pending: { ...half, stopped: undefined } } })
  const told = await run(busy, ['migrate', '--to', 'cloud', '--from', OWN, '--yes', '--replace-waiting'], { env })
  assert.match(told.stderr, /going live on .* right now\. Wait a few minutes/)
  assert.deepEqual([busy.cloud.confirmed, busy.cloud.discarded], [null, []])
})

test('the report names the slates whose link has to be made again', async () => {
  const report = { ...REPORT, links: { rewritten: 0, closed: 2 }, slates: [{ name: 'Plan', linkClosed: true }, { name: 'Open' }, { name: 'Costs', linkClosed: true }] }
  const w = world({ cloud: { report } })
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.match(result.stdout + result.stderr, /2 slates arrive private: Plan, Costs\.\s+Each link had a password or an end date, or was turned off\. Make it again in the slate's Share window there\./)
})

test('export then import: a file in between, its passphrase from the environment', async () => {
  const w = world()
  const out = join(w.home, 'acme.sbxteam')
  const exported = await run(w, ['export', '--from', OWN, '--out', out, '--passphrase', 'env:MOVE_PASSPHRASE'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, MOVE_PASSPHRASE: 'correct horse battery staple' } })
  assert.equal(exported.code, 0, exported.stderr)
  assert.ok(existsSync(out))
  assert.match(exported.stdout, /\(encrypted with your passphrase\)\. Send the passphrase separately from the file\./)
  assert.equal(existsSync(join(w.home, 'move-keys')), false, 'your own passphrase is not written down')
  assert.equal(statSync(out).mode & 0o077, 0, 'readable by this user only')
  assert.equal(w.own.downloadPassphrase, 'correct horse battery staple')
  const imported = await run(w, ['import', out, '--to', 'cloud', '--passphrase', 'env:MOVE_PASSPHRASE', '--yes'], { env: { SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN, MOVE_PASSPHRASE: 'correct horse battery staple' } })
  assert.equal(imported.code, 0, imported.stderr)
  assert.ok(w.cloud.uploaded.equals(ARCHIVE))
  assert.equal(w.cloud.uploadPassphrase, 'correct horse battery staple')
  assert.equal((exported.stdout + exported.stderr + imported.stdout + imported.stderr).includes('correct horse battery staple'), false)
})

test('an export without a passphrase says it leaves the quiz answers out, and how to get them', async () => {
  const w = world()
  const original = w.own.handle
  w.own.handle = async (url, init) => {
    const response = await original(url, init)
    return new URL(url).pathname.endsWith('/team/export') ? new Response(JSON.stringify({ ...(await response.json()), quizAnswers: 2, results: 3 }), { status: 200 }) : response
  }
  const env = { SLATEBOX_API_TOKEN: OWN_TOKEN, MOVE_PASSPHRASE: 'correct horse battery staple' }
  const plain = await run(w, ['export', '--from', OWN, '--out', join(w.home, 'a.sbxteam.gz')], { env })
  assert.equal(plain.code, 0, plain.stderr)
  assert.match(plain.stdout + plain.stderr, /leaves out the answers of 2 quizzes, because it has no passphrase\. To get them, export again: .*export --passphrase prompt/)
  assert.match(plain.stdout + plain.stderr, /leaves out 3 quiz results, because it has no passphrase\. To get them, export again: .*export --passphrase prompt/)
  const sealed = await run(w, ['export', '--from', OWN, '--out', join(w.home, 'b.sbxteam'), '--passphrase', 'env:MOVE_PASSPHRASE'], { env })
  assert.equal(sealed.code, 0, sealed.stderr)
  assert.doesNotMatch(sealed.stdout + sealed.stderr, /leaves out/)
})

test('the report says how to switch board rules on in words the server it moved to knows', async () => {
  const said = async (more) => {
    const w = world()
    const original = w.cloud.handle
    w.cloud.handle = async (url, init) => {
      const response = await original(url, init)
      if (!new URL(url).pathname.startsWith('/team-transfer/move/')) return response
      const body = await response.json()
      return new Response(JSON.stringify({ ...body, report: { ...body.report, rulesSwitchedOff: 5, ...more } }), { status: response.status })
    }
    const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
    assert.equal(result.code, 0, result.stderr)
    return result.stdout + result.stderr
  }
  // 2.70.11 and older: their chat doesn't know the sentence, and their report counts no quizzes.
  const old = await said({})
  assert.match(old, /Board rules: +5 switched off until a team admin reviews them/)
  assert.doesNotMatch(old, /Turn the rules back on/)
  // A server that knows it always sends the count, 0 too.
  const now = await said({ quizzesWithoutAnswers: 0 })
  assert.match(now, /Board rules: +5 switched off\. To switch a board's rules on, open its slate there and type "Turn the rules back on" to Slatebox/)
  assert.doesNotMatch(now, /until a team admin/)
})

test('a failed upload keeps the archive and says how to finish', async () => {
  const w = world({ cloud: { refuse: {} } })
  const original = w.cloud.handle
  w.cloud.handle = async (url, init) => (new URL(url).pathname.startsWith('/team-transfer/move/') ? new Response(JSON.stringify({ error: { code: 'too_large', message: 'Too large.' } }), { status: 413 }) : original(url, init))
  const result = await run(w, ['migrate', '--to', 'cloud', '--from', OWN, '--yes'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN, SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN } })
  assert.equal(result.code, 4)
  const [name, ...others] = readdirSync(join(w.home, 'moves'))
  assert.deepEqual([others, readdirSync(join(w.home, 'move-keys'))], [[], [`${name}.key`]])
  assert.match(result.stderr, /Send the passphrase separately from the file\. Finish with: .*slatebox import .*\.sbxteam --to cloud/)

  // finished later, with nothing typed: from where it is, or after the archive was moved to another folder
  w.cloud.handle = original
  const env = { SLATEBOX_CLOUD_TOKEN: CLOUD_TOKEN }
  const elsewhere = join(w.home, 'elsewhere')
  mkdirSync(elsewhere)
  copyFileSync(join(w.home, 'moves', name), join(elsewhere, name))
  for (const file of [join(w.home, 'moves', name), join(elsewhere, name)]) {
    w.cloud.uploadPassphrase = null
    const finished = await run(w, ['import', file, '--to', 'cloud', '--yes'], { env })
    assert.equal(finished.code, 0, finished.stderr)
    assert.equal(w.cloud.uploadPassphrase, w.own.downloadPassphrase)
    assert.equal((finished.stdout + finished.stderr).includes(w.own.downloadPassphrase), false)
  }
  // an archive from before, with its passphrase beside it; the new place comes first
  const old = join(elsewhere, 'old.sbxteam')
  copyFileSync(join(elsewhere, name), old)
  writeFileSync(`${old}.key`, 'the passphrase kept beside it\n')
  assert.equal((await run(w, ['import', old, '--to', 'cloud', '--yes'], { env })).code, 0)
  assert.equal(w.cloud.uploadPassphrase, 'the passphrase kept beside it')
  writeFileSync(join(w.home, 'move-keys', 'old.sbxteam.key'), 'the one kept apart from it\n')
  assert.equal((await run(w, ['import', old, '--to', 'cloud', '--yes'], { env })).code, 0)
  assert.equal(w.cloud.uploadPassphrase, 'the one kept apart from it')
})

test('migrate needs a direction, and an http address that is not this computer is refused', async () => {
  const w = world()
  assert.equal((await run(w, ['migrate'])).code, 2)
  const plain = await run(w, ['migrate', '--to', 'cloud', '--from', 'http://boards.acme.test'], { env: { SLATEBOX_API_TOKEN: OWN_TOKEN } })
  assert.equal(plain.code, 2)
  assert.match(plain.stderr, /https/)
  writeFileSync(join(w.home, 'x'), '')
  assert.equal((await run(w, ['import'])).code, 2)
})
