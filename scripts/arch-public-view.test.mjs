// Public Living architecture slates opened by someone signed out (review 2026-12-06, from the site's
// architecture page and HN): no team name and no "join the team" offer, the welcome at most once and
// never on a drill, and breadcrumbs with the slates' real names (not "Slate › Slate").
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { viewerBarAnswer, viewerBarWords } from '../web/app/imports/api/common/architecture-public.mjs'
import { WELCOME_SEEN_KEY, arrivedByDrill, markWelcomeSeen, sharedWelcomeLine, welcomeDue } from '../web/app/imports/api/common/canvas-welcome.mjs'
import { trailAnswer } from '../web/app/server/common/slate-trail.mjs'
import { trailLabel } from '../web/app/imports/api/common/slate-links.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ORG = { id: 't1', name: 'SBTEST' }

test('signed out: the bar names no team and offers no join, only make your own or try Slatebox', () => {
  for (const user of [null, { _id: 'g', isAnonymous: true, orgId: null }]) {
    const answer = viewerBarAnswer({ repo: 'acme/api', org: ORG, user, join: 'open' })
    assert.deepEqual(answer, { repo: 'acme/api', team: null, join: null, member: false })
    assert.doesNotMatch(JSON.stringify(answer), /SBTEST/)
  }
  const words = viewerBarWords({ repo: 'acme/api', teamName: 'SBTEST', signedOut: true })
  assert.equal(words.join, null)
  assert.equal(words.try, 'Try Slatebox free')
  assert.equal(words.make, 'Make one for your repo (free)')
  assert.doesNotMatch(Object.values(words).filter(Boolean).join(' | '), /SBTEST|join/i)
  // a signed-in account outside the team still may ask
  const signedIn = viewerBarAnswer({ repo: 'acme/api', org: ORG, user: { _id: 'dev', orgId: null }, join: 'open' })
  assert.deepEqual(signedIn.team, { id: 't1', name: 'SBTEST' })
  assert.equal(viewerBarWords({ repo: 'acme/api', teamName: 'SBTEST' }).join, 'Request to join SBTEST')
  assert.equal(viewerBarWords({ repo: 'acme/api', teamName: 'SBTEST' }).try, null)
  assert.equal(viewerBarAnswer({ repo: 'acme/api', org: ORG, user: { _id: 'm', orgId: 't1' }, join: 'member' }).member, true)
})

test('wiring: the server answers through viewerBarAnswer; the bar has no signed-out join link', () => {
  const meteor = read('web/app/server/join-requests/meteor.js')
  assert.match(meteor, /const join = found\.org && user && !user\.isAnonymous \? await joinRequests\.state\(user, found\.org\._id\) : null\n\s+return viewerBarAnswer\(\{ repo: found\.found\.repo, org: found\.org && \{ id: found\.org\._id, name: found\.org\.name \}, user, join \}\)/)
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  assert.doesNotMatch(bar, /archJoinLoginPath/)
  assert.match(bar, /viewerBarWords\(\{ repo: view\.repo, teamName: view\.team\?\.name, signedOut \}\)/)
  assert.match(bar, /data-arch-try=""/)
  // no standing join message (owner 2026-12-17): words about joining only after this person pressed Request to join
  assert.match(bar, /\{!signedOut && note && \(/)
  assert.doesNotMatch(bar, /JOIN_WORDS|view\.join\]/)
  assert.match(bar, /setNote\(joinRefusalWords\(error\?\.error, view\.team\?\.name\)\)/)
})

function memoryStorage() {
  const kept = new Map()
  return { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)), kept }
}

test('welcome: at most once for a visitor (localStorage or session), never on a drill', () => {
  const local = memoryStorage()
  const session = memoryStorage()
  assert.equal(welcomeDue({ signedIn: false, local, session }), true, 'first visit')
  markWelcomeSeen({ local, session })
  assert.equal(local.kept.get(WELCOME_SEEN_KEY), '1')
  assert.equal(welcomeDue({ signedIn: false, local, session }), false, 'second slate')
  // either storage alone keeps it to once (one blocked, or a new tab of the same visit)
  assert.equal(welcomeDue({ signedIn: false, local: null, session }), false)
  assert.equal(welcomeDue({ signedIn: false, local, session: null }), false)
  const throwing = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.doesNotThrow(() => markWelcomeSeen({ local: throwing, session }))
  // a drill never shows it, signed in or not, first visit or not
  assert.equal(welcomeDue({ signedIn: false, drilled: true, local: memoryStorage(), session: memoryStorage() }), false)
  assert.equal(welcomeDue({ signedIn: true, drilled: true }), false)
  assert.equal(welcomeDue({ signedIn: true, local, session }), true, 'an account sees what access each shared slate gives')
  assert.equal(arrivedByDrill({ fromNote: 'n1', fromShareId: 'QdhuskgG' }), true)
  for (const state of [null, undefined, {}, { openLibrary: true }, { fromShareId: '' }]) assert.equal(arrivedByDrill(state), false)
})

test('welcome wiring: the canvas asks welcomeDue with the drill state; a drill navigates with fromShareId', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /arrivedByDrillRef\.current = arrivedByDrill\(routeLocation\.state\)/)
  // the welcome is a line at the top of the canvas now, never a dialog (shared-link sign-up 2026-12-13)
  const at = canvas.indexOf('setArrival({ key: id, line: sharedWelcomeLine(')
  assert.ok(at > 0)
  const gate = canvas.slice(at - 900, at)
  assert.match(gate, /welcomeDue\(\{ signedIn: [^}]+drilled: arrivedByDrillRef\.current/)
  assert.match(gate, /markWelcomeSeen\(/)
  assert.match(canvas, /history\(path, \{ state: \{ fromNote: via, fromShareId: here \} \}\)/)
})

test('breadcrumbs for someone signed out: the trail names each slate (no "Slate › Slate")', async () => {
  const slates = {
    QdhuskgG: { readable: true, name: 'Overview — Slatebox', level: null, up: null },
    GCWisqtA: { readable: true, name: 'System context — Slatebox system', level: null, up: { shareId: 'QdhuskgG' } },
    CF8ZqBZB: { readable: true, name: 'Containers — Slatebox system', level: null, up: { shareId: 'GCWisqtA' } },
    hidden01: { readable: false },
  }
  const look = async (id) => slates[id] ?? null
  const answer = await trailAnswer(look, { shareId: 'CF8ZqBZB', links: ['hidden01', 'gone0001'] })
  assert.deepEqual(answer.trail.map(trailLabel), ['Overview — Slatebox', 'System context — Slatebox system', 'Containers — Slatebox system'])
  assert.ok(answer.trail.every((e) => trailLabel(e) !== 'Slate'))
  assert.deepEqual(answer.links, [{ shareId: 'hidden01', state: 'none' }, { shareId: 'gone0001', state: 'deleted' }])
  assert.deepEqual(await trailAnswer(look, { shareId: 'hidden01' }), { trail: [], links: [] })
  // the canvas asks trail.visitor when signed out (trail.get needs a session and refused it)
  assert.equal(CONSTANTS.methods.slates.trailVisitor, 'trail.visitor')
  const ui = read('web/app/imports/ui/components/SlateTrail.jsx')
  assert.match(ui, /Meteor\.userId\(\) \? CONSTANTS\.methods\.slates\.trail : CONSTANTS\.methods\.slates\.trailVisitor/)
  const server = read('web/app/server/methods/slate-trail.js')
  assert.match(server, /async \[CONSTANTS\.methods\.slates\.trailVisitor\]\(input\) \{\n\s+if \(this\.userId\) throw/)
  assert.match(server, /return trailAnswer\(lookFor\(null\), \{ shareId: input\.shareId, links \}\)/)
  assert.match(server, /name: CONSTANTS\.methods\.slates\.trailVisitor, connectionId: \(\) => true/)
})

test("a shared link's welcome says what the visitor can do, and names the sharer only by a real name", () => {
  assert.equal(sharedWelcomeLine({ verb: 'full', owner: 'Guest' }), 'You can edit this slate.')
  assert.equal(sharedWelcomeLine({ verb: 'full', owner: 'Mara Ruiz' }), 'You can edit this slate, shared by Mara Ruiz.')
  assert.equal(sharedWelcomeLine({ verb: 'read-only', owner: '' }), 'You can view this slate.')
  assert.equal(sharedWelcomeLine({ verb: 'comment-only' }), 'You can view and comment on this slate.')
  assert.equal(sharedWelcomeLine({ verb: '', owner: undefined }), 'You can open this slate.')
})
