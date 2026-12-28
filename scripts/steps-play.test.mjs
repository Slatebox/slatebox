// A random play over one presentation: two windows of its owner (the page's own scene editor, undo and settings), an agent, a
// visitor. After every action the steps that are kept are the ones everybody was told are saved, in both lists, each with its
// name, words, time, scene and speaker notes; a window opened then, and whoever opens the published link, get exactly those.
// The model here knows nothing of how the server finds a step: it goes by names alone.
//   PLAYS=200 FIRST=1 KIND=styled node --import ./scripts/enterprise-resolve.mjs --test scripts/steps-play.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { meteor } from './meteor-stubs.mjs'

// React's hooks for one component drawn over and over, enough for useSceneEdits.jsx.
const cells = globalThis[Symbol.for('steps-play hooks')] = { at: 0, now: null }
const REACT = `const c = globalThis[Symbol.for('steps-play hooks')]; const slot = (make) => { const k = c.at++; return (c.now.slots[k] ??= make()) }
export const useRef = (first) => slot(() => ({ current: first }))
export const useMemo = (make, deps) => { const s = slot(() => ({})); if (!s.deps || deps.some((d, i) => d !== s.deps[i])) { s.value = make(); s.deps = deps } return s.value }
export const useState = (first) => { const on = c.now, s = slot(() => ({ value: typeof first === 'function' ? first() : first })); return [s.value, (next) => { s.value = typeof next === 'function' ? next(s.value) : next; on.later() }] }
export const useEffect = (run, deps) => { const s = slot(() => ({})); if (!s.deps || deps.some((d, i) => d !== s.deps[i])) { s.deps = deps; c.now.after.push(run) } }`
registerHooks({
  resolve: (what, context, next) => (what === 'react' && /useSceneEdits\.jsx/.test(context.parentURL ?? '') ? { url: `data:text/javascript,${encodeURIComponent(REACT)}`, shortCircuit: true } : next(what, context)),
  load: (url, context, next) => (/useSceneEdits\.jsx$/.test(url) ? { format: 'module', source: readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true } : next(url, context)),
})
function mounted(component) {
  const one = { slots: [], after: [], queued: false, result: null }
  one.render = () => { one.queued = false; cells.now = one; cells.at = 0; one.result = component(); const run = one.after; one.after = []; run.forEach((go) => go()) }
  one.later = () => { if (!one.queued) { one.queued = true; queueMicrotask(one.render) } }
  one.render()
  return one
}

const { default: useSceneEdits } = await import('../web/app/imports/ui/components/presentations/useSceneEdits.jsx')
const { cleanLift, heldDeck, heldLook, patchedLift, sceneApplies, stepGivenOut } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const { notesForSteps, stepKey } = await import('../web/app/imports/api/common/speaker-notes.mjs')
const { applyLiftHere } = await import('../web/app/imports/ui/components/presentations/liftApply.mjs')
const { asKeptThere, saveCarried } = await import('../web/app/imports/ui/components/presentations/otherDeck.mjs')
const { layoutToWear, styledDeck } = await import('../web/app/imports/ui/components/presentations/pageLook.mjs')
const { hasStyleOriginal, playableDeck, revertedPresentation, revertToOriginal, wearStyle } = await import('../web/app/imports/ui/components/presentations/presentationBake.mjs')
const { deckFor, directionToWear, remixDirection } = await import('../web/app/imports/ui/components/presentations/presentationCompose.mjs')
const { leftOut } = await import('../web/app/imports/ui/components/presentations/styleRoom.mjs')
const { slateLayout } = await import('../web/app/server/methods/presentationLayout.mjs')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
await import('../web/app/server/permissions.js')
const { asStored } = await import('../web/app/server/methods/presentations.js')
const { deps } = await import('../web/app/server/actions/mount.js')
const { presentationsLift, presentationsSetNotes, presentationsSetStyle } = await import('../web/app/server/actions/presentations.mjs')

const { db } = meteor, me = { userId: 'own' }, person = { kind: 'user', userId: 'own', isAnonymous: false }
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const sorted = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value ?? null)
const J = (value) => JSON.stringify(sorted(value))
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#fff"/></svg>'
const note = (id, text, x, y = 0) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
const chance = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const stepsOf = (row) => (row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints || [])
/** A step as everybody has to have it. */
const fact = (step, said) => ({ sid: step.sid, words: String(step.narrative ?? ''), time: step.duration ?? 3200, lift: cleanLift(step.lift), ...(said !== undefined && { said }) })
const line = (one) => `${one.sid} "${one.words}" ${one.time}${one.lift ? ` ${J(one.lift)}` : ''}${one.said ? ` (${one.said})` : ''}`
/** Of a second view of a style's own opening: another style, whose opening is a title card, has no place for it. */
const ofFrame = (one) => (one.sid.startsWith('_') || one.frame ? { frame: true } : {})
const second = (one) => patchedLift(one.lift, { unset: ['glide', 'off', 'x', 'y'] })

async function play(seed, kind) {
  const r = chance(seed), int = (n) => Math.floor(r() * n), pick = (list) => list[int(list.length)], often = (p) => r() < p
  const log = [], say = (...words) => log.push(words.join(' ')), styled = kind === 'styled'
  let count = 0
  const word = () => `w${count += 1}`
  const is = (now, want, what) => { const [a, b] = [now, want].map((list) => list.map(line).join('\n')); if (a !== b) assert.fail(`seed ${seed}, ${kind}: ${what}\n${log.slice(-(process.env.TELL || 14)).join('\n')}\nthere is\n${a}\nand should be\n${b}`) }
  const wrong = (what) => assert.fail(`seed ${seed}, ${kind}: ${what}\n${log.slice(-(process.env.TELL || 14)).join('\n')}`)

  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  let slate = { _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { name: 'Plan', isPrivate: true }, nodes: Array.from({ length: 10 }, (_no, k) => note(`n${k}`, `Topic number ${k}`, (k % 4) * 300, Math.floor(k / 4) * 260)) }
  // (now and then a step over the same notes as the one before it, or with the same words as another)
  const plan = []
  for (let k = 0, most = 3 + int(5); k < most; k += 1) { const a = int(10); plan.push({ layout: 'group', nodeIds: k && often(0.3) ? [...plan[k - 1].nodeIds] : [`n${a}`, `n${(a + 1 + int(9)) % 10}`], caption: k && often(0.2) ? plan[k - 1].caption : word() }) }
  const { layout } = slateLayout(slate), read = typeof layout === 'string' ? JSON.parse(layout) : layout
  const row = { _id: 'p', slateShareId: 'planShare', userId: 'own', orgId: 'A', author: 'own', version: 1, updated: 10, timestamp: 10, name: 'Plan', presentationData: layout }
  if (kind === 'plain') row.viewpoints = plan.map(({ nodeIds, caption }) => ({ nodeIds, narrative: caption, duration: 3000 }))
  else { const made = deckFor(clone(read), { direction: { title: 'Plan', style: { id: 'calm' }, steps: plan }, style: { id: 'calm' }, name: 'Plan' }); Object.assign(row, clone({ viewpoints: made.deck.steps, direction: made.direction, style: { id: 'calm' } })) }
  await db.slates.insertOne(clone(slate)); await db.slatePresentations.insertOne(clone(row))
  const stored = async () => asStored(await db.slatePresentations.findOne({ _id: 'p' })), slateNow = () => db.slates.findOne({ _id: 'plan' })
  const facts = (one) => { const said = notesForSteps(one.viewpoints, one.speakerNotes); return stepsOf(one).map((step, k) => fact(step, said[k] ?? '')) }

  // what everybody who was told "saved" has put there, by the steps' names
  let truth = facts(await stored())
  if (new Set(truth.map(({ sid }) => sid)).size !== truth.length || truth.some(({ sid }) => !sid)) wrong('a step without a name of its own')
  const of = (sid) => truth.find((one) => one.sid === sid)
  const agree = async (what) => {
    const now = await stored()
    if (published && what !== 'published') { const { presentation } = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true }); if (!isDeepStrictEqual(clone(presentation), published)) wrong(`${what}: visitors have something else before it is published`) }
    is(facts(now), truth, `${what}: what is kept`)
    is(now.viewpoints.map((step) => fact(step)), stepsOf(now).map((step) => fact(step)), `${what}: the two lists`)
    // (a style opens with a wide shot of its own, whatever became of the last one)
    const gone = (now.direction?.steps || []).map(({ sid }) => sid).filter((sid) => !of(sid) && !/^_|\.deep~*$/.test(sid))
    if (gone.length) wrong(`${what}: the next style would bring back ${gone.join(', ')}`)
    const page = clone(await meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } })), shown = styledDeck(page, clone(read))?.viewpoints ?? page.viewpoints
    is(shown.map((step) => fact(step)), truth.map(({ said: _said, ...one }) => one), `${what}: a window opened now`)
  }
  // what visitors were given with the last Publish: nothing else changes it
  let published = null
  const visited = async (what) => {
    const { presentation } = await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })
    // (what a step is called, and who chose what of its scene, is its owner's)
    const eyes = (one) => ({ ...one, sid: '', lift: one.lift && cleanLift(stepGivenOut({ lift: one.lift }).lift) })
    is(stepsOf(presentation).map((step) => eyes(fact(step))), truth.map(({ said: _said, ...one }) => eyes(one)), `${what}: a visitor`)
    published = clone(presentation)
    if (truth.some(({ said }) => said && J(presentation).includes(said))) wrong(`${what}: a visitor is given speaker notes`)
  }

  let names = 0
  const open = async () => {
    const page = { name: `W${names += 1}`, bug: null, backs: [] }
    page.read = async () => {
      const got = clone(await meteor.call('presentations.load', me, { slate: { shareId: 'planShare', name: 'Plan' } })), look = styledDeck(got, clone(read))
      page.kept = clone(await stored())
      page.now = { viewpoints: look?.viewpoints ?? got.viewpoints, look: look?.look ?? null }
      page.hook?.render()
    }
    await page.read()
    /** What the server is sent, and what it is to do. */
    const send = async (change) => {
      let reply
      try { reply = await meteor.call('presentations.update', me, clone({ presentationId: 'p', ...change })) } catch (error) { if (!error.error) throw error; say(page.name, 'is refused', error.error); throw error }
      const { addScene: add, scenes = [] } = change
      if (add?.gone) {
        const at = truth.findIndex(({ sid }) => sid === add.sid), one = truth[at]
        if (!one) wrong('an undo took off a step that is not there')
        if (one.said || !one.born || J([one.words, one.time, one.lift]) !== J(one.born)) { const before = truth[at - 1]; if (one.said || ![one.born?.[0], before?.words].includes(one.words) || ![one.born?.[1], before?.time].includes(one.time) || ![J(one.born?.[2]), J(second(before))].includes(J(one.lift))) wrong(`an undo took off a step somebody worked on: ${line(one)}`) }
        truth.splice(at, 1)
      } else if (add) {
        const at = truth.findIndex(({ sid }) => sid === add.sid), one = truth[at]
        if (!one) wrong('a scene was added after a step that is not there')
        say('  as', add.as, 'after', one.sid, String(one.frame))
        const made = { sid: add.as, words: one.words, time: one.time, lift: second(one), said: '' }
        truth.splice(at + 1, 0, { ...made, ...ofFrame(one), born: [made.words, made.time, made.lift] })
      } else for (const change_ of scenes) {
        const one = of(change_.sid)
        if (!one) wrong(`a scene of a step that is not there was taken: ${J(change_)}`)
        if (sceneApplies(one.lift, change_)) one.lift = patchedLift(one.lift, change_)
      }
      await agree(`${page.name} sent ${JSON.stringify(change).slice(0, 200)}`)
      return clone(reply)
    }
    page.hook = mounted(() => useSceneEdits({
      id: 'p', row: { viewpoints: page.now.viewpoints, deck: page.now.look?.deck, direction: page.now.look?.direction },
      saved: (steps) => asKeptThere(page.kept, steps, slate.nodes),
      keep: (next) => { page.now = { viewpoints: next.viewpoints, look: page.now.look && { ...page.now.look, ...(next.deck && { deck: next.deck }), ...(next.direction && { direction: next.direction }) } }; page.hook.later() },
      send: (change, from) => saveCarried({ change, from, plan: null, backs: page.backs, say() {}, kept: page.kept, save: send, read: async () => null, onPlan() {} }).catch((error) => { if (!error.error) page.bug ??= error; throw error }),
    }))
    page.quiet = async () => { for (let k = 0; k < 500; k += 1) { await new Promise((go) => { setImmediate(go) }); if (page.bug) throw page.bug; if (!page.hook.result.waiting && !page.hook.queued) return } wrong('never quiet') }
    page.has = () => page.now.viewpoints
    page.behind = () => J(page.has().map((step) => fact(step))) !== J(truth.map(({ said: _said, born: _born, frame: _frame, ...one }) => one))
    page.world = () => {
      if (!page.now.look) return null
      const deck = playableDeck({ deck: page.now.look.deck, viewpoints: page.has(), slateJSON: clone(slate) })
      return deck?.steps && { deck: { ...deck, steps: deck.steps.map((step, k) => ({ ...step, narrative: step.narrative || page.has()[k]?.narrative, lift: page.has()[k]?.lift })) }, slate: clone(slate), boards: [] }
    }
    page.save = async (change) => { try { return await meteor.call('presentations.update', me, clone({ presentationId: 'p', marks: true, ...change })) } catch (error) { if (!error.error) throw error; say(page.name, 'is refused', error.error); return { refused: error.error } } }
    return page
  }
  const pages = [await open(), await open()]

  const scene = () => pick([{ turn: int(360) - 180 }, { tilt: int(80) }, { near: 0.5 + int(20) / 10 }, { light: { from: int(359) } }, { light: { warmth: int(20) / 10 - 1 } }, { look: pick(['day', 'dusk', 'night']) }, { space: { name: 'stars' } }, { space: { color: '#123456' } }, { glide: { ms: 300 + int(4000) } }, { x: int(20) / 10 - 1 }])
  const change = async (page, what) => { page.hook.result.change(clone(what)); await page.quiet(); await agree(`${page.name} after ${J(what)}`) }
  const agentDoes = async (action, input) => { try { return await action.handler(person, { shareId: 'planShare', ...input }, { deps, now: () => Date.now(), resource: await slateNow() }) } catch (error) { if (!error.status && !error.code) throw error; say('the agent is refused', error.message); return null } }
  /** After a style: every step of the presentation's own is there, in its order, with its scene, its speaker notes and what was written by hand. */
  const wearing = async (what) => {
    const now = facts(await stored()), own = (sid) => !sid.startsWith('_') && !/\.deep~*$/.test(sid), left = (one) => one.frame && !now.some(({ sid }) => sid === one.sid), before = truth.filter((one) => own(one.sid) && !left(one))
    is(now.filter(({ sid }) => own(sid)).map((one) => ({ ...one, words: '', time: 0 })), before.map((one) => ({ ...one, words: '', time: 0 })), `${what}: the steps`)
    const kept = stepsOf(await stored()), wide = kept.map((step) => step.layout).filter((layout) => ['title', 'cover', 'finale'].includes(layout))
    // (one that somebody moved, wrote on or lit is theirs by now, and the next style opens with its own)
    if (wide.length !== new Set(wide).size) wrong(`${what}: a title or an ending is there twice: ${kept.map(({ sid, layout }) => `${sid}:${layout}`).join(' ')}`)
    for (const one of before) if (/^w\d+$/.test(one.words) && now.find(({ sid }) => sid === one.sid).words !== one.words) wrong(`${what}: the words of ${line(one)}`)
    truth = now.map((one) => { const { born, frame } = of(one.sid) ?? {}; return { ...one, ...(frame && { frame }), ...(born && { born: [born[0], one.time, born[2]] }) } })
    await agree(what)
  }
  const acts = {
    async scene(page) { const k = int(page.has().length), set = scene(); say(page.name, 'scene', page.has()[k].sid, J(set)); await change(page, { scenes: [{ step: k, set, unset: often(0.8) ? ['off'] : pick([['light'], ['near'], ['off', 'glide'], ['space']]).filter((name) => !(name in set)) }] }) },
    async flat(page) { const k = int(page.has().length); say(page.name, '2D', page.has()[k].sid); await change(page, { scenes: [{ step: k, set: { off: true }, unset: [] }] }) },
    async ask(page) {
      const world = page.world(), k = int(page.has().length), ask = pick([{ want: 'on', step: k }, { want: 'off', step: k }, { want: 'on', whole: true }, { want: 'off' }, { want: 'calm' }, { want: 'look', look: 'night' }, { want: 'copy', step: k }, { want: 'auto', step: k }, { want: 'scene', step: k, by: { turn: 20 } }, { want: 'add', step: k }])
      if (!world) return
      const done = applyLiftHere({ ask, here: null, ...world }); say(page.name, 'asks', J(ask))
      if (done.scenes.length || done.add) await change(page, done.add ? { addScene: done.add } : { scenes: done.scenes })
    },
    async add(page) { const k = int(page.has().length); say(page.name, 'adds after', page.has()[k].sid); await change(page, { addScene: { step: k } }) },
    async undo(page) { if (!page.hook.result.canUndo) return; say(page.name, 'undoes'); page.hook.result.undo(); await page.quiet(); await agree('undone') },
    async settings(page) {
      const list = page.has(), k = int(list.length), to = often(0.4) ? int(list.length) : k, before = list[k], { sid } = before, was = page.behind(), known = new Set(list.map((step) => step.sid))
      const edited = { ...before, narrative: often(0.7) ? word() : String(before.narrative ?? ''), duration: often(0.4) ? 1000 + int(9) * 1000 : before.duration ?? 3200 }
      const next = list.filter((_step, at) => at !== k); next.splice(to, 0, edited)
      const after = next[to - 1]?.sid ?? null
      say(page.name, was ? '(behind)' : '', 'writes on', sid, J(edited.narrative), edited.duration, to === k ? '' : `and puts it behind ${after}`)
      const over = new Map(stepsOf(await stored()).map((step) => [step.sid, ['title', 'cover', 'finale'].includes(step.layout) ? step.sid : [...step.nodeIds].map(String).sort().join()]))
      const got = await page.save({ viewpoints: next, updatedViewpoint: { ...edited, at: to, ...(to !== k && { after }) }, before })
      const one = of(sid)
      if (got.refused) { if (one && one.words === String(before.narrative ?? '')) wrong('words were refused though nobody changed the step'); await agree('after a refusal'); await acts.reopen(page); return }
      if (!one) wrong('words for a step that is not there were taken')
      Object.assign(one, { words: edited.narrative, ...(edited.duration !== before.duration && { time: edited.duration }) })
      const elsewhere = edited.duration !== one.time; edited.duration = one.time
      if (to !== k) {
        // behind the step it was put after (or the nearest before that which is still there), and behind that one's scenes this window does not know
        truth = truth.filter((each) => each !== one)
        const near = next.slice(0, to).map((step) => step.sid).findLast((name) => of(name))
        let at = near ? truth.findIndex((each) => each.sid === near) + 1 : 0
        while (near && truth[at] && !known.has(truth[at].sid) && truth[at].born && over.get(truth[at].sid) === over.get(near)) at += 1
        truth.splice(at, 0, one)
        if (!was && !elsewhere) is(truth.map((each) => ({ ...each, said: '' })), next.map((step) => ({ ...fact(step), said: '' })), 'the model')
      }
      const look = page.now.look && { ...page.now.look, ...heldLook({ viewpoints: page.now.look.deck?.steps ?? list, deck: page.now.look.deck, direction: page.now.look.direction }, next, null, { ...edited, at: to, ...(to !== k && { after }) }) }
      page.now = { viewpoints: next, look }; page.hook.render()
      await agree(`${page.name} wrote on ${sid}`)
    },
    async remove(page) {
      const list = page.has(), k = int(list.length), { sid } = list[k], known = new Set(list.map((step) => step.sid)), at = truth.findIndex((one) => one.sid === sid)
      if (truth.length < 4 || list.length < 4) return
      say(page.name, 'deletes', sid)
      const over = new Map(stepsOf(await stored()).map((step) => [step.sid, ['title', 'cover', 'finale'].includes(step.layout) ? step.sid : [...step.nodeIds].map(String).sort().join()]))
      const next = list.filter((_step, one) => one !== k), got = await page.save({ viewpoints: next, deletedViewpoint: { ...list[k], at: k } })
      if (got.refused) { await agree('after a refusal'); await acts.reopen(page); return }
      if (at >= 0) {
        let before = truth[at], stays = false
        truth.splice(at, 1)
        // a scene made of it that this window does not know goes with it, unless somebody worked on it, or on the step since
        while (truth[at] && !known.has(truth[at].sid) && truth[at].born && over.get(truth[at].sid) === over.get(sid)) { const one = truth[at]; if (one.said || before.words !== one.words || before.time !== one.time || J(second(before)) !== J(one.lift)) { stays = true; break } before = one; truth.splice(at, 1) }
        if (stays !== Boolean(got.sceneStays)) wrong('whether a scene stays is told wrongly')
      }
      page.now = { viewpoints: next, look: page.now.look && { ...page.now.look, ...heldLook({ viewpoints: page.now.look.deck?.steps ?? list, deck: page.now.look.deck, direction: page.now.look.direction }, next, { ...list[k], at: k }) } }; page.hook.render()
      await agree(`${page.name} deleted ${sid}`)
      if (got.sceneStays) await acts.reopen(page)
    },
    async reopen(page) { say(page.name, 'opens it again'); await page.read(); await page.quiet(); if (page.behind()) wrong('a window opened again is behind') },
    async speak(page) {
      const k = int(page.has().length), { sid } = page.has()[k], text = `say ${word()}`, was = of(sid)?.said ?? ''
      say(page.name, 'notes on', sid, text)
      const got = await agentDoes(presentationsSetNotes, { presentationId: 'p', notes: [{ step: k, sid, text, was }] })
      if (got && !of(sid)) wrong('speaker notes for a step that is not there were taken')
      if (!got && of(sid)) wrong('speaker notes were refused')
      if (got) of(sid).said = text
      await agree(`notes on ${sid}`)
    },
    async publish(page) {
      say(page.name, page.behind() ? '(behind)' : '', 'publishes')
      try { await meteor.call('presentations.publish', me, clone({ marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layout, viewpoints: page.has(), direction: page.now.look?.direction, style: page.now.look?.style })) } catch (error) { if (!error.error) throw error; wrong(`publishing was refused: ${error.error}`) }
      await agree('published'); await visited('published')
    },
    async agent() {
      const k = int(truth.length), { sid } = truth[k], input = pick([{ want: 'on', step: k }, { want: 'off', step: k }, { want: 'scene', step: k, set: { turn: int(300) - 150 } }, { want: 'scene', step: k, by: { turn: 15 } }, { want: 'add', step: k }, { want: 'auto', step: k }])
      const got = await agentDoes(presentationsLift, input); say('the agent', J(input), sid, got?.changed ? '' : 'nothing')
      if (!got?.changed) { await agree('the agent did nothing'); return }
      const now = facts(await stored())
      if (input.want === 'add') { const one = truth[k], made = { sid: got.back[0].sid, words: one.words, time: one.time, lift: second(one), said: '' }; truth.splice(k + 1, 0, { ...made, ...ofFrame(one), born: [made.words, made.time, made.lift] }) } else of(sid).lift = now.find((one) => one.sid === sid)?.lift ?? null
      await agree('the agent')
      if (often(0.3)) {
        await acts[pick(['scene', 'settings', 'add'])](pick(pages))
        const then = clone(truth.map(({ born: _born, ...one }) => one)), back = await agentDoes(presentationsLift, { want: 'undo', back: got.back }); say('the agent undoes', back?.changed ? '' : 'nothing')
        const after = facts(await stored())
        is(after.filter((one) => one.sid !== got.back[0].sid), then.filter((one) => one.sid !== got.back[0].sid), 'the agent undid: the other steps')
        if (!after.some((one) => one.sid === got.back[0].sid) && input.want !== 'add') wrong('an undo took a step off')
        truth = after.map((one) => ({ ...one, ...(of(one.sid)?.born && { born: of(one.sid).born }), ...(of(one.sid)?.frame && { frame: true }) }))
      }
    },
    async wear(page) {
      if (!page.now.look?.direction) return
      const id = pick(['voyage', 'neon', 'stage', 'calm']), current = clone(await slateNow()), over = layoutToWear(current, new Set()), { look } = page.now
      const { direction: whole, cut } = directionToWear(look.direction, over), direction = remixDirection(whole, over, { id }, { name: 'Plan' })
      const made = wearStyle(current, { id }, { direction, name: 'Plan', hidden: new Set(), presentation: { style: look.style ?? null, direction: look.direction ?? null, deck: look.deck ?? null } })
      const mine = { viewpoints: page.has(), deck: look.deck, direction: look.direction }, held = heldDeck(mine, made.deck, made.direction)
      if (leftOut(mine, cut, held.left).length) return
      say(page.name, page.behind() ? '(behind)' : '', 'wears', id)
      const got = await page.save({ style: { id }, deck: held.deck, direction: held.direction, original: made.original })
      if (got.refused) wrong(`a style was refused: ${got.refused}`)
      await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(made.slate.nodes), options: clone(made.slate.options) } }); slate = clone(await slateNow())
      await wearing(`${page.name} wears ${id}`); await acts.reopen(page)
    },
    async agentWears() { const id = pick(['voyage', 'neon', 'stage']), got = await agentDoes(presentationsSetStyle, { style: id }); if (!got) return; say('the agent wears', id); slate = clone(await slateNow()); await wearing(`the agent wears ${id}`) },
    async takeOff(page) {
      const current = clone(await slateNow())
      if (!hasStyleOriginal(current)) return
      const { slate: back, presentation } = revertToOriginal(current), { look } = page.now, was = revertedPresentation(back, presentation, page.kept?.viewpoints, page.has(), look?.deck?.steps)
      const held = heldDeck({ viewpoints: page.has(), deck: look?.deck, direction: look?.direction }, was.deck, was.direction || look?.direction || null)
      say(page.name, page.behind() ? '(behind)' : '', 'takes the style off')
      const got = await page.save({ revert: clone({ ...was, ...held }) })
      if (got.refused) wrong(`taking the style off was refused: ${got.refused}`)
      await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: clone(back.nodes), options: clone(back.options) } }); slate = clone(await slateNow())
      await wearing('the style is off'); await acts.reopen(page)
    },
  }
  const often_ = { scene: 6, flat: 2, ask: 4, add: 4, undo: 5, settings: 8, remove: 2, reopen: 2, speak: 4, publish: 2, agent: 5, ...(styled && { wear: 3, agentWears: 1, takeOff: 1 }) }
  const bag = Object.entries(often_).flatMap(([name, times]) => Array(times).fill(name))
  for (let k = 0; k < 60; k += 1) await acts[pick(bag)](pick(pages))
  return log.length
}

const PLAYS = Number(process.env.PLAYS || 12), FIRST = Number(process.env.FIRST || 1)
for (const kind of (process.env.KIND || 'plain,planned,styled').split(',')) test(`${kind}: ${PLAYS} random plays, and everybody has the same steps after each action`, async () => {
  const failed = []
  for (let seed = FIRST; seed < FIRST + PLAYS; seed += 1) try { await play(seed, kind) } catch (error) { failed.push(error); if (failed.length >= Number(process.env.SHOW || 1)) break }
  if (failed.length) throw failed[0]
})
