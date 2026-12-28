// Infographics ship dark (coordinator 2026-12-03): off unless the operator sets SLATEBOX_INFOGRAPHICS=1 (or
// settings.infographics.on). Off: infographics.* refuse plainly and are left out of what a surface lists (the
// registry's available(), describe and the typed tools); Ask Slatebox's instructions and the start conversation never
// offer one; the page shows no infographic entry. On: everything as built. The generated contract and clients still
// describe every action (list() is every action), so turning the flag on needs no new build.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INFOGRAPHICS_OFF, infographicsHere, infographicsOn } from '../web/app/imports/api/common/infographics/flag.mjs'
import { SLATE_INFOGRAPHIC_ACTIONS, createAppRegistry } from '../web/app/server/actions/index.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { buildClientManifest, listedManifest, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { SLATE_BOARD_KINDS, readPlan, slateBoardKinds } from '../web/app/imports/api/common/start-interview.mjs'
import { talkTools } from '../web/app/server/start/interview-core.mjs'
import { drawBriefOf } from '../web/app/server/start/talk-build.mjs'
import { picturesOn } from './pictures-on.mjs'

delete process.env.SLATEBOX_INFOGRAPHICS
const code = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const ana = { kind: 'person', userId: 'anaUserIdAAAAAAAA', scopes: ['slates:read', 'slates:write'] }
const withFlag = (value, fn) => {
  const before = process.env.SLATEBOX_INFOGRAPHICS
  if (value === undefined) delete process.env.SLATEBOX_INFOGRAPHICS
  else process.env.SLATEBOX_INFOGRAPHICS = value
  try { return fn() } finally { if (before === undefined) delete process.env.SLATEBOX_INFOGRAPHICS; else process.env.SLATEBOX_INFOGRAPHICS = before }
}

test('the flag: off unless SLATEBOX_INFOGRAPHICS is 1, true or on, or settings.infographics.on; the published flag wins', () => {
  assert.equal(infographicsOn({}, {}), false)
  assert.equal(infographicsOn(undefined, undefined), false)
  for (const value of ['1', 'true', 'on', 'ON', ' True ']) assert.equal(infographicsOn({ SLATEBOX_INFOGRAPHICS: value }, {}), true, value)
  for (const value of ['0', 'false', 'off', '', 'yes']) assert.equal(infographicsOn({ SLATEBOX_INFOGRAPHICS: value }, {}), false, value)
  assert.equal(infographicsOn({}, { infographics: { on: true } }), true)
  assert.equal(infographicsOn({}, { infographics: { on: 'true' } }), false, 'settings take a real true')
  assert.equal(withFlag(undefined, infographicsHere), false)
  assert.equal(withFlag('1', infographicsHere), true)
  // the page (and the server after start) read the published flag, whatever the environment says
  globalThis.Meteor = { settings: { public: { infographics: { on: false } } } }
  try {
    assert.equal(withFlag('1', infographicsHere), false)
    globalThis.Meteor.settings.public.infographics.on = true
    assert.equal(withFlag(undefined, infographicsHere), true)
  } finally { delete globalThis.Meteor }
  assert.match(code('server/infographics/meteor.js'), /Meteor\.settings\.public\.infographics = \{ \.\.\.\(Meteor\.settings\.public\.infographics \|\| \{\}\), on: infographicsOn\(process\.env, Meteor\.settings\) \}/)
})

test('off: the generation actions refuse plainly and are not available; an infographic slate\'s own (read, facts, re-layout, export) always run; on: they all run', async () => {
  const off = createAppRegistry({ infographics: false })
  const all = off.list().map((a) => a.id).filter((id) => id.startsWith('infographics.'))
  assert.deepEqual(all.sort(), ['infographics.create', 'infographics.export', 'infographics.facts.get', 'infographics.facts.update', 'infographics.fonts', 'infographics.get', 'infographics.hero', 'infographics.plan', 'infographics.relayout', 'infographics.sendToCanva', 'infographics.themes', 'infographics.update'])
  // the switch gates only making new ones (§12): it never changes how an existing slate behaves
  const always = ['infographics.export', 'infographics.facts.get', 'infographics.facts.update', 'infographics.fonts', 'infographics.get', 'infographics.relayout']
  assert.deepEqual(off.available().map((a) => a.id).filter((id) => id.startsWith('infographics.')).sort(), always)
  for (const id of always) assert.equal(off.turnedOn(id), true, id)
  const ids = all.filter((id) => !always.includes(id))
  assert.deepEqual(ids, ['infographics.create', 'infographics.hero', 'infographics.plan', 'infographics.sendToCanva', 'infographics.themes', 'infographics.update'])
  assert.ok(off.available().some((a) => a.id === 'slates.get'), 'everything else stays')
  // A caller each action admits (who may call is answered first), holding every scope: the refusal is the flag's.
  const callerFor = (id) => {
    const kind = off.list().find((a) => a.id === id).principals.includes('person') ? 'person' : 'agent'
    return { kind, userId: 'anaUserIdAAAAAAAA', scopes: [...API_TOKEN_SCOPES] }
  }
  for (const id of ids) {
    assert.equal(off.turnedOn(id), false, id)
    await assert.rejects(off.run(callerFor(id), id, {}), (error) => error.status === 501 && error.code === 'not_available' && error.message === INFOGRAPHICS_OFF, id)
    assert.throws(() => off.admits(callerFor(id), id, {}), (error) => error.message === INFOGRAPHICS_OFF, id)
  }
  // A caller an action does not admit hears that first, as for any other action.
  await assert.rejects(off.run(ana, 'infographics.get', {}), (error) => error.status === 403 && error.message !== INFOGRAPHICS_OFF)
  assert.equal(INFOGRAPHICS_OFF, 'Infographics are not turned on on this server.')
  // Restated (Join by phone, 2026-12-03): rooms.* have their own switch (roomsGate); turned on too, every action is available.
  const on = createAppRegistry({ infographics: true, rooms: true, photoLinks: true })
  // Restated (the studio's switch, 2026-12-22): what is the design studio's follows its setting (studio-gate.mjs).
  const studio = process.env.SLATEBOX_DESIGN
  let pictures = () => {}
  try {
    process.env.SLATEBOX_DESIGN = '1'
    pictures = picturesOn()
    process.env.SLATEBOX_CUTOUT_DIR = '/srv/cutout' // (cutting a photo out needs its files' folder too, 2026-12-26)
    assert.equal(on.available().length, on.list().length)
    delete process.env.SLATEBOX_DESIGN
    pictures()
    const waits = on.list().map((a) => a.id).filter((id) => !on.available().some((a) => a.id === id))
    // (and the design methods, 2026-12-22)
    assert.deepEqual(waits.sort(), ['designs.check', 'designs.export', 'designs.resize', 'designs.start', 'designs.starters', 'drawings.create', 'drawings.list', 'drawings.place', 'drawings.recolor', 'drawings.remove', 'drawings.update', 'fonts.list', 'pictures.cutOut', 'pictures.search', 'slates.addPhoto', 'slates.addPicture'])
  } finally { pictures(); delete process.env.SLATEBOX_CUTOUT_DIR; if (studio === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = studio }
  // Restated (Join by phone reveal, 2026-12-03): 18 rooms.* now (ask, asks, removeAsk, showJoinCard, reveal, seats, questions).
  assert.equal(createAppRegistry({ infographics: true, rooms: false, photoLinks: true }).available().length, on.available().length - 18)
  // Restated (photos by link, 2026-12-21): photoLinks.* have their own switch too (photoLinksGate), off by default.
  assert.equal(createAppRegistry({ infographics: true, rooms: true }).available().length, on.available().length - 5)
  const themes = await on.run(ana, 'infographics.themes', {})
  assert.equal(themes.status, 200)
  assert.ok(themes.body.themes.length >= 4)
  // the default follows the environment, asked on every call
  const flagged = createAppRegistry()
  await withFlag(undefined, () => assert.rejects(flagged.run(ana, 'infographics.themes', {}), (error) => error.message === INFOGRAPHICS_OFF))
  assert.equal(withFlag('1', () => flagged.turnedOn('infographics.themes')), true)
})

test('off: describe and the typed tools leave infographic generation out (an infographic slate\'s own methods stay); the runner keeps the methods so a script hears the refusal', () => {
  const registry = createAppRegistry({ infographics: false })
  const manifest = buildClientManifest(registry)
  assert.ok(manifest.methods.some((m) => m.id.startsWith('infographics.')), 'the runner client keeps every method')
  const listed = listedManifest(manifest, registry.turnedOn)
  const GENERATION = ['infographics.create', 'infographics.hero', 'infographics.plan', 'infographics.sendToCanva', 'infographics.themes', 'infographics.update']
  assert.equal(listed.methods.some((m) => GENERATION.includes(m.id)), false)
  assert.ok(listed.methods.every((m) => !m.id.startsWith('infographics.') || SLATE_INFOGRAPHIC_ACTIONS.has(m.id)))
  const typedNames = (tools) => tools.typed.map((t) => t.name)
  const offTools = typedNames(renderExecTool(listed))
  const onTools = typedNames(renderExecTool(listedManifest(manifest, createAppRegistry({ infographics: true }).turnedOn)))
  const generationTools = ['plan_infographic', 'create_infographic', 'update_infographic', 'make_infographic_hero', 'list_infographic_themes']
  assert.ok(onTools.filter((name) => generationTools.includes(name)).length > 0, 'on: the generation tools are typed')
  assert.equal(offTools.some((name) => generationTools.includes(name)), false)
  assert.deepEqual(listedManifest(manifest, null), manifest, 'no gate: the whole manifest')
  assert.match(code('server/mcp/meteor.js'), /manifest: listedManifest\(exec\.manifest, registry\.turnedOn\),\n\s+tools: renderExecTool\(listedManifest\(exec\.manifest, registry\.turnedOn\)\),/)
})

test('Ask Slatebox and the start conversation offer an infographic only when it is on', () => {
  const exec = (on) => promptText('exec.chat.system', { rules: '', shareId: 'abc', hasDeclarations: false, infographics: on })
  assert.doesNotMatch(exec(false), /infographic/i)
  assert.match(exec(true), /call slatebox\.infographics\.create\(\{ shareId: "abc", brief \}\)/)
  const values = { maxBoards: 3, planBy: 4, icons: 'chart', hasSite: false, hasSiteNote: false, hasGuesses: false }
  const offSystem = promptText('start.talk.system', { ...values, infographics: false })
  const onSystem = promptText('start.talk.system', { ...values, infographics: true })
  assert.doesNotMatch(offSystem, /infographic/i)
  assert.match(offSystem, /Slatebox can build three things on one slate: a drawing \(kind slate:[^)]*\), a smart component/)
  assert.match(offSystem, /At most one slate board, and at most 3 boards in all\./)
  assert.match(onSystem, /Slatebox can build four things on one slate: a drawing \(kind slate:[^)]*\), an infographic \(kind infographic/)
  assert.match(onSystem, /At most one slate or infographic board, and at most 3 boards in all\. An infographic brief says/)
  assert.doesNotMatch(promptText('start.talk.plan', { maxBoards: 3, infographics: false }), /infographic/i)
  assert.match(promptText('start.talk.plan', { maxBoards: 3, infographics: true }), /at most one of kind slate or infographic/)
  // the plan tool: its kinds and its words
  const offTool = withFlag(undefined, () => talkTools().plan)
  const onTool = withFlag('1', () => talkTools().plan)
  assert.deepEqual(offTool.parameters.properties.boards.items.properties.kind.enum, ['component', 'grid', 'slate'])
  assert.deepEqual(onTool.parameters.properties.boards.items.properties.kind.enum, [...SLATE_BOARD_KINDS])
  assert.doesNotMatch(offTool.description, /infographic/i)
  assert.match(onTool.description, /for an infographic, what it is about and who it is for/)
  assert.deepEqual(slateBoardKinds(false), ['component', 'grid', 'slate'])
  assert.deepEqual(slateBoardKinds(true), SLATE_BOARD_KINDS)
  // a plan that holds one is refused off, and a stored one never builds an infographic
  const plan = { title: 'Remote work', blurb: 'Where people work in 2026', summary: 'They want a one-page visual for the board.', icon: 'chart', boards: [{ kind: 'infographic', name: 'Remote work facts', brief: 'Remote work in 2026 for our board', why: 'They asked for a visual of the numbers' }] }
  const offPlan = withFlag(undefined, () => readPlan(plan, { slateMode: true }))
  assert.ok(offPlan.problems.some((p) => /kind is component or grid or slate\./.test(p)), JSON.stringify(offPlan.problems))
  assert.equal(withFlag(undefined, () => drawBriefOf({ boards: [{ kind: 'infographic', brief: 'Remote work' }] })), null)
  assert.match(withFlag('1', () => drawBriefOf({ boards: [{ kind: 'infographic', brief: 'Remote work' }] })), /^Make an infographic: Remote work/)
})

test('the page: no infographic entry while off, and an infographic slate is an ordinary slate', () => {
  assert.match(code('imports/ui/components/stylebar/NoteBar.jsx'), /const infographic = infographicsHere\(\) && Boolean\(slate\?\.shareId\)/)
  assert.match(code('imports/ui/components/slate/SlateExport.jsx'), /\{infographicsHere\(\) && slate\?\.options\?\.infographic && \(\n\s+<InfographicExportCard/)
  // one mode (native slates): the switch gates making new ones only; an infographic slate plays and edits the same
  // either way, and the canvas follows none of its edits
  assert.match(code('imports/ui/components/PresentSlate.jsx'), /const graphic = infographicDeck\(slate\)\n/)
  assert.doesNotMatch(code('imports/ui/components/PresentSlate.jsx'), /infographicsHere/)
  assert.doesNotMatch(code('imports/ui/pages/Canvas.jsx'), /infographicsHere|infographicSections/)
  // the shared flag is the one the page reads: Meteor.settings.public.infographics.on
  assert.match(code('imports/api/common/infographics/flag.mjs'), /globalThis\.Meteor\?\.settings\?\.public\?\.infographics/)
})
