// "Run it with your team" (growth tick 59): slatebox.com's team link (/library/<slug>?copy=1&team=1) opens the person's
// own copy with Share at its team step. imports/api/common/team-start.mjs, LibraryItem.jsx, SlateSharing.jsx, growth.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { TEAM_SOURCE, TEAM_START_WORDS, readTeamRequest, teamCanvasPath, teamStartDue } from '../web/app/imports/api/common/team-start.mjs'
import { SHARE_SOURCES, TEAMMATE_REASONS, stepSource, teammateReasonKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('readTeamRequest: the flag once, and the query without it', () => {
  assert.deepEqual(readTeamRequest('?team=1'), { team: true, rest: '' })
  assert.deepEqual(readTeamRequest('?copy=1&team=1'), { team: true, rest: '?copy=1' })
  assert.deepEqual(readTeamRequest('?team=1&probe=1'), { team: true, rest: '?probe=1' })
  for (const search of ['', '?team=0', '?team=true', '?teams=1', '?copy=1']) assert.equal(readTeamRequest(search).team, false, search)
  assert.deepEqual(readTeamRequest(), { team: false, rest: '' })
})

test('teamCanvasPath: the copy\'s canvas, with the flag only when asked', () => {
  assert.equal(teamCanvasPath('abc123', true), '/canvas/abc123?team=1')
  assert.equal(teamCanvasPath('abc123', false), '/canvas/abc123')
  assert.equal(teamCanvasPath('abc123'), '/canvas/abc123')
  assert.equal(teamCanvasPath('a/b', true), '/canvas/a%2Fb?team=1')
  for (const bad of ['', null, undefined, 7]) assert.equal(teamCanvasPath(bad, true), null, String(bad))
})

test('teamStartDue: asked, signed in (a guest counts), the person\'s own slate, never a student', () => {
  const ready = { asked: true, signedIn: true, own: true }
  assert.equal(teamStartDue(ready), true)
  assert.equal(teamStartDue({ ...ready, student: true }), false)
  assert.equal(teamStartDue({ ...ready, own: false }), false)
  assert.equal(teamStartDue({ ...ready, asked: false }), false)
  assert.equal(teamStartDue({ ...ready, signedIn: false }), false)
  assert.equal(teamStartDue(), false)
})

test('the words: calm, plain, say the slate becomes unlisted, agent-era US spelling, no pressure', () => {
  assert.equal(TEAM_START_WORDS.heading, 'Run it with your team')
  assert.match(TEAM_START_WORDS.body, /Slack, Teams or your call’s chat/)
  assert.match(TEAM_START_WORDS.body, /no account needed/)
  assert.match(TEAM_START_WORDS.body, /The slate becomes unlisted: anyone with the link can open it\./)
  assert.equal(TEAM_START_WORDS.edit, 'Copy edit link')
  assert.equal(TEAM_START_WORDS.view, 'Copy view link')
  assert.equal(TEAM_START_WORDS.after, 'Paste it in your team’s chat. Whoever opens it joins this board.')
  const all = Object.values(TEAM_START_WORDS).join(' ')
  assert.doesNotMatch(all, /\bAI\b|!|now or never|hurry|free trial|upgrade/i)
  assert.doesNotMatch(all, /colour|organis|behaviour|favourite/i)
})

test('growth: team-start is a known share source and a teammate-shown kind, nothing else', async () => {
  assert.equal(TEAM_SOURCE, 'team-start')
  assert.ok(SHARE_SOURCES.includes('team-start'))
  assert.equal(stepSource('share', 'team-start'), 'team-start')
  assert.equal(stepSource('invite', 'team-start'), null)
  assert.ok(TEAMMATE_REASONS.includes('team-start'))
  assert.equal(teammateReasonKind('team-start'), 'team-start')
  assert.equal(teammateReasonKind('team'), null)
  // the funnel keeps it as the kind of teammate-shown, once per account
  const rows = []
  const people = new Map([['u1', { _id: 'u1', source: 'direct', campaign: null, steps: {} }]])
  const funnel = createGrowthFunnel({
    on: () => true,
    events: { insertOne: async (row) => { rows.push(row) }, createIndex: async () => {} },
    days: { updateOne: async () => {}, createIndex: async () => {} },
    people: {
      findOne: async ({ _id }) => people.get(_id) || null,
      updateOne: async ({ _id, ...rest }, update) => {
        const p = people.get(_id); if (!p) return { modifiedCount: 0 }
        const field = Object.keys(update.$set || {})[0]
        for (const [k, v] of Object.entries(rest)) { if (k.startsWith('steps.') && v?.$exists === false && p.steps[k.slice(6)] !== undefined) return { modifiedCount: 0 } }
        if (field?.startsWith('steps.')) p.steps[field.slice(6)] = update.$set[field]
        return { modifiedCount: 1 }
      },
    },
    io: { account: async () => null, state: async () => null },
    log: { warn() {} },
  })
  assert.equal(await funnel.step({ userId: 'u1', step: 'teammate-shown', kind: 'team-start' }), true)
  assert.equal(await funnel.step({ userId: 'u1', step: 'teammate-shown', kind: 'team-start' }), false)
  const shown = rows.filter(r => r.step === 'teammate-shown')
  assert.equal(shown.length, 1)
  assert.equal(shown[0].kind, 'team-start')
})

test('LibraryItem: the team flag is read once and carried to the copy\'s canvas', () => {
  const page = read('web/app/imports/ui/pages/LibraryItem.jsx')
  assert.match(page, /import \{ readTeamRequest, teamCanvasPath \} from '\.\.\/\.\.\/api\/common\/team-start\.mjs'/)
  assert.match(page, /const teamAsked = useRef\(readTeamRequest\(location\.search\)\.team\)/)
  assert.match(page, /navigate\(made\.projectId \? `\/projects\/\$\{made\.projectId\}` : teamCanvasPath\(made\.shareId, teamAsked\.current\)\)/)
})

test('SlateSharing: the team step opens Share once, the owner only, never a student, counted as team-start', () => {
  const sharing = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  // read from the address, which is cleared before anything opens, so a reload or Back never asks again
  assert.match(sharing, /const teamRequested = readTeamRequest\(location\.search\)\.team/)
  assert.match(sharing, /if \(!teamRequested \|\| !ownSlate \|\| !person\) return\n\s*navigate\(\{ search: readTeamRequest\(location\.search\)\.rest \}, \{ replace: true \}\)/)
  assert.match(sharing, /if \(!teamStartDue\(\{ asked: true, signedIn: true, own: ownSlate\.userId === person\.id, student: person\.student \}\)\) return\n\s*setShareAsk\(TEAM_SOURCE\)\n\s*setOpenShareDialog\(true\)/)
  assert.match(sharing, /student: Boolean\(u\.classroom\?\.student\)/)
  // shown: Cloud only, never with Do Not Track or Global Privacy Control
  assert.match(sharing, /if \(growthOn\(Meteor\.settings\) && !privacySignal\(\)\) \{\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.growth\.teammate, \{ step: 'shown', reason: TEAM_SOURCE \}\)/)
  // the opening effect runs after the one that forgets why Share was opened, so it is never cleared on the same pass
  assert.ok(sharing.indexOf('if (!openShareDialog) { setShareAsk(null); setCopied(null) }') < sharing.indexOf('setShareAsk(TEAM_SOURCE)'))
  // the step: one press makes the unlisted link with the role chosen and copies it, counted from team-start
  assert.match(sharing, /const teamAsked = shareAsk === TEAM_SOURCE/)
  assert.match(sharing, /onClick=\{\(\) => copyNewLink\('EDIT', TEAM_SOURCE\)\}>\{TEAM_START_WORDS\.edit\}/)
  assert.match(sharing, /onClick=\{\(\) => copyNewLink\('READ', TEAM_SOURCE\)\}>\{TEAM_START_WORDS\.view\}/)
  assert.match(sharing, /async function copyNewLink\(nextPermission, source = COPY_SOURCE\)/)
  assert.match(sharing, /\{!copied\.manual && <Typography sx=\{\{ mt: \.5 \}\}>\{TEAM_START_WORDS\.after\}<\/Typography>\}/)
  // and the plain Create edit link stays out of the way while it shows
  assert.match(sharing, /\{!copyAsked && !teamAsked && visibility === 'private' && expandedPanel === 'private' && <Box/)
})
