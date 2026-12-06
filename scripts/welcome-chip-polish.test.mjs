// The welcome slate's chips (welcome-ecosystem.mjs), launch polish: three chips clicked in a row all draw (a burst
// of drafts, then a counted-down wait, never a dead refusal); the flowchart chip draws its steps, not its ask; a chip
// acts as a button (nothing left selected); and a phone-wide screen asks for a drawing that keeps to its width.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DRAFT_BURST, takeCanvasDraftSlot } from '../web/app/server/methods/canvas-draft-slot.mjs'
import { draftWaitWords, keptReply } from '../web/app/imports/api/common/chat-words.mjs'
import { ECOSYSTEM_ASKS } from '../web/app/imports/api/common/welcome-ecosystem.mjs'
import { nativeCanvasDraft } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { nativeBriefPaths, nativeFlowchartFromBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { releaseAskChip } from '../web/app/imports/ui/common/askChipPress.mjs'
import { chatPrompts } from '../web/app/server/methods/ai/exec-chat.mjs'

const read = path => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// One user document, with the few Mongo operators the draft lock uses.
function usersOf(doc) {
  const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o)
  const set = (o, path, value) => {
    const keys = path.split('.')
    let at = o
    for (const k of keys.slice(0, -1)) at = at[k] ??= {}
    at[keys.at(-1)] = value
  }
  const ops = {
    $exists: (v, want) => (v !== undefined) === want, $lte: (v, n) => v !== undefined && v <= n,
    $lt: (v, n) => v !== undefined && v < n, $gt: (v, n) => v !== undefined && v > n,
  }
  const matches = (o, filter) => Object.entries(filter).every(([key, want]) => {
    if (key === '$and') return want.every(f => matches(o, f))
    if (key === '$or') return want.some(f => matches(o, f))
    const v = get(o, key)
    if (want && typeof want === 'object') return Object.entries(want).every(([op, arg]) => ops[op](v, arg))
    return v === want
  })
  return {
    doc,
    async updateAsync(filter, update) {
      if (!matches(doc, filter)) return 0
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, structuredClone(v))
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      return 1
    },
    async findOneAsync(filter) { return matches(doc, filter) ? structuredClone(doc) : null },
  }
}

test('three drafts in a row are taken; a fourth inside the minute waits, then the next window opens', async () => {
  assert.deepEqual({ ...DRAFT_BURST }, { count: 3, windowMs: 60000 })
  const users = usersOf({ _id: 'ana' })
  const t = 1_000_000
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t), { ok: true })
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t + 8000), { ok: true }, 'the second chip draws')
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t + 20000), { ok: true }, 'the third chip draws')
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t + 40000), { ok: false, retryAfterMs: 20000 })
  // workshops.draft reads the same lock: it waits out the burst's minute too
  assert.equal(users.doc.workshopDraftAvailableAt, t + 60000)
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t + 60000), { ok: true })
  assert.deepEqual(users.doc.workshopDraftBurst, { since: t + 60000, count: 1 })
})

test('a board draft (workshops.draft) holding the lock is waited out, counted from its own time', async () => {
  const t = 5_000_000
  const users = usersOf({ _id: 'ana', workshopDraftAvailableAt: t + 45000 })
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t), { ok: false, retryAfterMs: 45000 })
  assert.deepEqual(await takeCanvasDraftSlot(users, 'ana', t + 45000), { ok: true })
})

test('past the burst the person reads a countdown, and the method says how long (the conversation asks again then)', () => {
  assert.equal(draftWaitWords(20000), 'One moment: I can start the next drawing in 20 seconds.')
  assert.equal(draftWaitWords(400), 'One moment: I can start the next drawing in 1 second.')
  const method = read('server/methods/canvas-conversation.js')
  assert.match(method, /const slot = await takeCanvasDraftSlot\(Meteor\.users, this\.userId\)/)
  assert.match(method, /throw new Meteor\.Error\('busy', draftWaitWords\(slot\.retryAfterMs\), \{ retryAfterMs: slot\.retryAfterMs \}\)/)
  assert.doesNotMatch(method, /Please wait a minute before requesting another draft/)
  // the meter decides first, as before: spend caps and the guest and network allowances are untouched
  assert.match(method, /const result = useAI \? await runAIAction\(\{ feature: 'workshop' \}, turn\) : await turn\(\)/)
  const chat = read('imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(chat, /const wait=e\?\.error==='busy' \? Math\.min\(60000,Math\.floor\(Number\(e\.details\?\.retryAfterMs\)\|\|0\)\) : 0/)
  assert.match(chat, /setDraftWait\(\{id,message,turn,outside,until:Date\.now\(\)\+wait\}\)/)
  assert.match(chat, /if\(asked\.current!==draftWait\.turn\) \{setDraftWait\(null\);return\}/)
  assert.match(chat, /ask\(draftWait\.message,\{replace:draftWait\.id,outside:draftWait\.outside\}\)/)
})

test('the flowchart chip draws its steps: "Drew sign up → …", never "Drew Draw a flowchart: sign up"', () => {
  const ask = ECOSYSTEM_ASKS[1]
  assert.match(ask, /^Draw a flowchart: /)
  const draft = nativeCanvasDraft({ nodes: [] }, ask, 'A'.repeat(17))
  assert.deepEqual(draft.labels, ['sign up', 'verify email', 'pick a plan', 'invite the team'])
  const reply = keptReply({ ...draft, links: 3 })
  assert.equal(reply, 'Drew sign up → verify email → pick a plan → invite the team, with 3 connections.')
  assert.doesNotMatch(reply, /Drew Draw/)
  assert.deepEqual(nativeBriefPaths('Make a flowchart: Intake -> Review'), [['Intake', 'Review']])
  assert.equal(nativeFlowchartFromBrief(ask).options.name, 'sign up')
  // a title of the drawing's own still names it; the words alone are kept as they are
  assert.equal(nativeFlowchartFromBrief('Signup flow: Visit site -> Sign up').options.name, 'Signup flow')
  assert.deepEqual(nativeBriefPaths('Draw a flowchart:'), [['Draw a flowchart:']])
})

test('a chip acts as a button: the click asks, and the chip is not left selected under the style bar', () => {
  const chip = { id: 'eco-chip-0' }, other = { id: 'note' }
  let selected = [chip], cleared = 0, waited = null
  const slate = { getSelectedNodes: () => selected, clearSelection: () => { cleared += 1; selected = [] } }
  const later = []
  releaseAskChip(slate, chip, (fn, ms) => { waited = ms; later.push(fn) })
  assert.equal(cleared, 0, 'after the engine has settled the press, not before')
  assert.ok(waited > 10, 'after the engine re-selects a pressed note (Node settleAfterDrag, 10 ms)')
  later.shift()()
  assert.equal(cleared, 1)
  // a selection the person made since is theirs
  selected = [other]
  releaseAskChip(slate, chip, fn => fn())
  assert.equal(cleared, 1)
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /if \(asked && askChipRef\.current\) \{\n\s+releaseAskChip\(node\?\.slate, node\)\n\s+return askChipRef\.current\(asked\)/)
})

test('a phone-wide screen asks for a drawing that keeps to its width; a wide one is asked as before', () => {
  const board = { nodes: [] }
  const ask = ECOSYSTEM_ASKS[2]
  const wide = JSON.parse(chatPrompts({ board, shareId: 's1', message: ask }).at(-1).content)
  assert.equal(wide.screen, undefined)
  const narrow = JSON.parse(chatPrompts({ board, shareId: 's1', message: ask, view: { narrow: true } }).at(-1).content)
  assert.match(narrow.screen, /mind map out round its central idea \(or its branches in two columns either side of it\), never in one long row/)
  const chat = read('imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(chat, /const narrow=via==='canvasConversation' && typeof window!=='undefined' && window\.innerWidth<600/)
  const method = read('server/methods/canvas-conversation.js')
  assert.match(method, /async 'canvasConversation\.preview'\(shareId, message, history = \[\], selection = null, view = null\)/)
  assert.match(method, /selection, view, model:/)
})
