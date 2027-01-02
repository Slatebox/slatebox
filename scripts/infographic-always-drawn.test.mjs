// An infographic is always drawn: a number with no source stands on it with its mark, and what the person says next (use them as
// they are, take them out, go on) is done by the server from the page it made, with no program and no model. As Meteor runs it
// (scripts/meteor-stubs.mjs); the model is a stand-in that counts what it is asked.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

process.env.SLATEBOX_INFOGRAPHICS = '1'
process.chdir(join(fileURLToPath(new URL('..', import.meta.url)), 'web/app'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url) => { throw new Error(`no network in this test (${String(url).slice(0, 80)})`) }

const OWNER = 'yes please continue with the full infographic, we can vet the numbers after'
const fact = (id, text, value, unit, display) => ({ id, text, value, unit, display, source: 'none' })
const FACTS = [fact('f1', 'Warming since 1850', 1.2, '°C', '1.2°C'), fact('f2', 'CO2 in the air', 420, 'ppm', '420 ppm'), fact('f3', 'Share from energy', 73, '%', '73%'), fact('f4', 'Sea level rise', 20, 'cm', '20 cm')]
const TITLES = { en: 'Global warming', es: 'Calentamiento global', fr: 'Réchauffement climatique', de: 'Globale Erwärmung', pt: 'Aquecimento global' }
const pageIn = (lang) => ({ title: TITLES[lang], keyMessage: TITLES[lang], lang, sections: [
  { id: 'stats', kind: 'stat', heading: TITLES[lang], data: { items: [{ label: 'A', value: { fact: 'f1' } }, { label: 'B', value: { fact: 'f2' } }, { label: 'C', value: { fact: 'f3' } }, { label: 'D', value: { fact: 'f4' } }] } },
  { id: 'steps', kind: 'process', heading: 'What helps', data: { steps: [{ label: 'Cleaner power' }, { label: 'Warmer homes' }] } },
  { id: 'foot', kind: 'footer', data: { sources: true } },
] })
let asked = [], page = pageIn('en'), program = null, sourced = false, gate = null
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
meteor.mock('server/methods/ai/req', { default: async ({ feature, functions }) => {
  const name = functions?.[0]?.name
  // (a look at each drawn page is no question to the person, and no second try)
  if (name !== 'critique_infographic') asked.push(feature === 'canvas' ? 'program' : name)
  await gate?.(feature === 'canvas' ? 'program' : name)
  if (feature === 'canvas') return program ? { toolCall: { name: 'exec', arguments: { intent: 'Make it', code: program } } } : { abort: true, abortMessage: 'no program in this test' }
  if (name === 'record_facts') return { toolCall: { name, arguments: { facts: sourced ? [] : FACTS } } }
  return name === 'plan_infographic' ? { toolCall: { name, arguments: page } } : { abort: true, abortMessage: 'not in this test' }
} })
meteor.mock('server/methods/ai/ai-settings', {
  resolveRequestConnection: async () => ({ connection: { model: 'muse-ember-1.1' }, scope: 'server', provider: 'meta', own: false }),
  hosted: true, isServerAdmin: async () => false, setAISettingsAudit() {}, surfaceOffFor: async () => null, auxCredential: async () => null, aiSettings: { setRouteSource() {}, setKeySource() {} }, guardedFetch: async () => { throw new Error('no network in this test') },
})
await import('../web/app/server/main.js').catch(() => {})
await import('../web/app/server/methods/canvas-conversation.js')
const { db, Meteor } = meteor
globalThis.Meteor = Meteor
test.after(async () => { (await import('../web/app/server/actions/mount.js')).exec.pool.close(); delete globalThis.Meteor; globalThis.fetch = realFetch })

const tab = () => {
  const connection = { id: `c${Math.random()}`, clientAddress: '127.0.0.1', httpHeaders: {}, onClose() {} }
  return { connection, call: (name, ...args) => meteor.call(`canvasConversation.${name}`, { userId: 'ana', connection }, 'share1', ...args) }
}
/** One message as the page sends it: its answer, with the preview itself where the answer only says that it is there. */
async function say(at, message, { history = [], revise } = {}) {
  asked = []
  const answer = await at.call('preview', message, history, null, revise ? { revise } : null)
  const shown = answer.tellShown ? { ...answer, ...await at.call('shown', answer.id) } : answer
  return { ...shown, asked: [...asked] }
}
const texts = (shown) => (shown.canvas?.nodes ?? []).map(({ options }) => String(options.text ?? ''))
const MARKS = { en: /no source yet/i, es: /aún sin fuente/i, fr: /pas encore de source/i, de: /noch keine quelle/i, pt: /ainda sem fonte/i }
const ANY_MARK = new RegExp(Object.values(MARKS).map(({ source }) => source).join('|'), 'i')
const marks = (shown, lang) => texts(shown).filter((text) => (lang ? MARKS[lang] : ANY_MARK).test(text))
const slate = () => db.slates.findOne({ _id: 'd1' })
const marksOnSlate = async () => (await slate()).nodes.filter(({ options }) => ANY_MARK.test(options.text ?? '')).length
const recordOnSlate = async () => (await slate()).options.infographic.provenance.content
const plansWithBill = async () => (await db.meterHolds.find({}).toArray()).length

beforeEach(async () => {
  meteor.resetDb()
  page = pageIn('en'); program = null; sourced = false; gate = null
  meteor.methods.set('workshops.account', async () => ({ canGenerate: true }))
  await db.users.insertOne({ _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ana', orgId: null, revision: 0, nodes: [], options: { name: 'Untitled slate', isPrivate: true } })
})

const ASKS = {
  en: ['Make an infographic about global warming', /^It's drawn\. 4 numbers on it have no source yet/],
  es: ['Haz una infografía sobre el calentamiento global', /^Ya está dibujada\. 4 números aún no tienen fuente/],
  fr: ['Fais une infographie sur le réchauffement climatique', /^C'est dessiné\. 4 chiffres n'ont pas encore de source/],
  de: ['Erstelle eine Infografik über die globale Erwärmung', /^Die Infografik ist gezeichnet\. 4 Zahlen haben noch keine Quelle/],
  pt: ['Faça um infográfico sobre o aquecimento global', /^Está desenhado\. 4 números ainda não têm fonte/],
}
for (const [lang, [ask, told]] of Object.entries(ASKS)) test(`global warming (${lang}): drawn at once with its marks, by no program, and the reply says so in their language`, async () => {
  page = pageIn(lang)
  const made = await say(tab(), ask)
  assert.equal(made.reply, undefined)
  assert.match(made.tell, told)
  assert.ok(texts(made).some((text) => text.includes('1.2°C')))
  assert.ok(marks(made, lang).length >= 1, 'each number wears its mark, in the language of the page')
  assert.equal(marks(made).length, marks(made, lang).length, 'and in no other')
  assert.deepEqual(made.asked, ['record_facts', 'plan_infographic'], 'the facts once and the plan once')
  assert.ok(made.picker.content.facts.every(({ approved }) => approved !== true), 'nobody said yes yet')
})
test('the topic alone, as the start page sends it: told in the language of its page', async () => {
  page = pageIn('es')
  assert.match((await say(tab(), 'Make an infographic about calentamiento global')).tell, ASKS.es[1])
})

const USE = { en: 'use them as they are', es: 'úsalos como están', fr: 'utilise-les tels quels', de: 'verwende sie so', pt: 'use-os como estão' }
const OUT = { en: 'take them out', es: 'quítalos', fr: 'enlève-les', de: 'nimm sie raus', pt: 'tire-os' }
for (const lang of Object.keys(ASKS)) test(`what is said next (${lang}) is done to the page that waits, with no model`, async () => {
  page = pageIn(lang)
  const at = tab(), made = await say(at, ASKS[lang][0])
  const used = await say(at, USE[lang], { revise: made.id })
  assert.deepEqual(used.asked, [])
  assert.equal(marks(used).length, 0)
  assert.ok(texts(used).some((text) => text.includes('1.2°C')))
  assert.ok(used.picker.content.facts.every(({ approved }) => approved === true))
  assert.ok(used.labels.some((line) => /^Uses 4 numbers with no source: /.test(line)), 'what the yes was for is named before Keep')
  const out = await say(at, OUT[lang], { revise: (await say(at, ASKS[lang][0])).id })
  assert.deepEqual(out.asked, [])
  assert.ok(!texts(out).some((text) => /1[.,]2|420|73|20 cm/.test(text)), JSON.stringify(texts(out)))
  assert.ok(texts(out).some((text) => text.includes('Cleaner power')))
  await at.call('keep', out.id)
  assert.equal(await marksOnSlate(), 0)
})
test('the words of the day: said of a page that is drawn, nothing is approved, nothing is asked of a model, and nothing breaks', async () => {
  const at = tab(), made = await say(at, ASKS.en[0])
  const on = await say(at, OWNER, { revise: made.id, history: [{ message: ASKS.en[0], reply: made.tell }] })
  assert.match(on.reply, ASKS.en[1])
  assert.deepEqual(on.asked, [])
  await at.call('keep', made.id)
  assert.ok(await marksOnSlate() >= 1)
  assert.ok((await recordOnSlate()).facts.every(({ approved }) => approved !== true))
})
test('once it is on the slate, a yes takes the marks off and the foot says who approved them; taking them out leaves the rest', async () => {
  for (const [words, check] of [['yes', async () => assert.ok((await recordOnSlate()).facts.every(({ approved }) => approved === true))], ['take them out', async () => assert.equal((await recordOnSlate()).facts.length, 0)]]) {
    await db.slates.updateOne({ _id: 'd1' }, { $set: { nodes: [], options: { name: 'Untitled slate', isPrivate: true } } })
    const at = tab(), made = await say(at, ASKS.en[0])
    await at.call('keep', made.id)
    const history = [{ message: ASKS.en[0], reply: made.tell }], next = await say(at, words, { history })
    assert.deepEqual(next.asked, [], words)
    assert.ok(!next.reply, next.reply)
    await at.call('keep', next.id)
    assert.equal(await marksOnSlate(), 0, words)
    await check()
  }
})
const QUESTION = '8 numbers have no source: 1.2°C, 420 ppm and six more. Should I use them?'
for (const [words, approved, there] of [[OWNER, false, true], ['yes', true, true], ['use them', true, true], ['continue', false, true], ['take them out', false, false]]) test(`the old question still standing in a talk, answered "${words}": it is drawn from the words that asked`, async () => {
  const made = await say(tab(), words, { history: [{ message: ASKS.en[0], reply: QUESTION }] })
  assert.ok(!made.reply, made.reply)
  assert.deepEqual(made.asked, ['record_facts', 'plan_infographic'])
  assert.equal(texts(made).some((text) => text.includes('1.2°C')), there)
  assert.equal(marks(made).length > 0, there && !approved)
  assert.ok(made.picker.content.facts.every((one) => (one.approved === true) === approved))
})
test('a page whose plan is gone after half an hour is still there to answer about', async () => {
  const at = tab(), made = await say(at, ASKS.en[0])
  await db.infographicPlans.deleteMany({})
  const used = await say(at, 'yes, use them', { revise: made.id })
  assert.deepEqual(used.asked, [])
  assert.equal(marks(used).length, 0)
  await at.call('keep', used.id)
  assert.ok((await recordOnSlate()).facts.every(({ approved }) => approved === true))
})
test('with nothing but such numbers on it, taking them out leaves the page and says what would help', async () => {
  page = { ...pageIn('en'), sections: pageIn('en').sections.filter(({ kind }) => kind !== 'process') }
  const at = tab(), made = await say(at, ASKS.en[0]), out = await say(at, 'take them out', { revise: made.id })
  assert.match(out.reply, /nothing left on the page/)
  assert.deepEqual(out.asked, [])
})
test('a program that does not run twice never loses an infographic: the server asks for it itself', async () => {
  program = 'return await slatebox.infographics.create.nothing()'
  const made = await say(tab(), 'and now the same on sea level please', { history: [{ message: ASKS.en[0], reply: 'Done.' }] })
  const at = made.asked
  assert.deepEqual(at.filter((one) => one === 'program').length, 2)
  assert.ok(marks(made).length >= 1)
})
test('said of something else, or with more in it, it is not taken for an answer', async () => {
  for (const words of ['use them but make it blue', 'take out the second one', 'is 420 right?', 'use these: 1.1°C and 419 ppm']) {
    await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
    const at = tab(), made = await say(at, ASKS.en[0])
    await assert.rejects(say(at, words, { revise: made.id }))
    assert.deepEqual(asked.filter((one) => one === 'program').length, 1, `${words}: read by the agent`)
  }
  assert.equal(await plansWithBill(), 0)
})

test('a topic the planner cannot lay out is drawn another way on an empty slate, in the same request', async () => {
  page = { title: 'T', keyMessage: 'K', sections: [{ id: 's', kind: 'stat', data: { items: [{ label: 'X', value: { fact: 'zz' } }] } }] }; sourced = true
  program = `return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: (await slatebox.slates.get({ shareId: 'share1' })).revision, plan: { message: 'Draw it', operations: [{ kind: 'add_nodes', count: 1, ids: ['n1'], shape: 'rectangle', text: 'The sun warms the air', x: 0, y: 0, width: 260, height: 80 }] } })`
  const made = await say(tab(), ASKS.en[0])
  assert.ok(!made.reply, made.reply)
  assert.deepEqual(made.asked, ['record_facts', 'plan_infographic', 'plan_infographic', 'program'])
  assert.ok(texts(made).some((text) => text.includes('The sun warms the air')))
})
test('a plan with nothing to show, where there are numbers: a page of the numbers, each with its mark', async () => {
  page = { title: 'Why it gets warmer', keyMessage: 'K', sections: [{ id: 'h', kind: 'hero', data: { concept: 'x' } }] }
  const made = await say(tab(), ASKS.en[0])
  assert.ok(!made.reply, made.reply)
  assert.deepEqual(made.asked, ['record_facts', 'plan_infographic', 'plan_infographic'])
  assert.ok(marks(made).length >= 1)
  assert.match(made.tell, /4 numbers on it have no source yet/)
})
test('while it is made the page can ask what it is at, and nobody else', async () => {
  const at = tab(), seen = new Set(), running = say(at, ASKS.en[0])
  let over = false
  running.finally(() => { over = true })
  while (!over) { const now = await at.call('making'); if (now) seen.add(now.step); await new Promise((r) => { setTimeout(r, 1) }) }
  await running
  assert.ok(seen.size >= 1 && [...seen].every((step) => ['read', 'facts', 'plan', 'draw'].includes(step)), [...seen].join())
  assert.equal(await at.call('making'), null)
  assert.equal(await tab().call('making'), null)
})

/** Holds the model at each thing it is asked until let(name); reached(name) ends once it was asked for that. */
function held() {
  const one = {}, of = (name) => (one[name] ??= (() => { const d = {}; d.came = new Promise((r) => { d.come = r }); d.go = new Promise((r) => { d.let = r }); return d })())
  gate = async (name) => { if (!['record_facts', 'plan_infographic', 'program'].includes(name)) return; of(name).come(); await of(name).go }
  return { reached: (name) => of(name).came, let: (...names) => names.forEach((name) => of(name).let()) }
}
for (const [what, next, view] of [['a plain question', 'What does this slate say?', null], ['a change to a preview', 'make it blue', { revise: 'gone' }]])
  test(`stopped, and then ${what}: the page is never told the step of the run before, not when that one goes on either`, { timeout: 20_000 }, async () => {
    const at = tab(), model = held(), old = at.call('preview', ASKS.en[0], [], null, null).catch(() => {})
    await model.reached('record_facts')
    assert.deepEqual(await at.call('making'), { step: 'facts' })
    const newer = at.call('preview', next, [], null, view).catch(() => {})
    assert.equal(await at.call('making'), null)
    model.let('record_facts')
    await model.reached('plan_infographic')
    assert.equal(await at.call('making'), null, 'the old run came to its next step')
    model.let('plan_infographic', 'program')
    await Promise.all([old, newer])
    assert.equal(await at.call('making'), null)
  })
test('stopped before it had begun: the run before does not speak up later either', { timeout: 20_000 }, async () => {
  const at = tab(), model = held(), old = at.call('preview', ASKS.en[0], [], null, null).catch(() => {}), newer = at.call('preview', 'What does this slate say?', [], null, null).catch(() => {})
  await model.reached('record_facts')
  assert.equal(await at.call('making'), null)
  model.let('record_facts', 'plan_infographic', 'program')
  await Promise.all([old, newer])
})
test('an infographic asked for in Spanish tells its steps, one after the other, and none once it is there', { timeout: 20_000 }, async () => {
  const at = tab(), model = held(), old = at.call('preview', ASKS.es[0], [], null, null).catch(() => {})
  await model.reached('record_facts')
  assert.deepEqual(await at.call('making'), { step: 'facts' })
  model.let('record_facts')
  await model.reached('plan_infographic')
  assert.deepEqual(await at.call('making'), { step: 'plan' })
  model.let('plan_infographic', 'program')
  await old
  assert.equal(await at.call('making'), null)
})

test('a page with marks that the agent changes: the reply says what has no source still, and how the marks come off', async () => {
  const at = tab(), made = await say(at, ASKS.en[0])
  await at.call('keep', made.id)
  program = "return await slatebox.infographics.update({ shareId: 'share1', layout: 'grid' })"
  const next = await say(at, 'no, use the grid layout and make it lighter', { history: [{ message: ASKS.en[0], reply: made.tell }] })
  assert.deepEqual(next.asked, ['program'])
  assert.match(next.tell, /4 numbers on it have no source yet .*use them as they are/)
  assert.ok(marks(next).length >= 1 || next.relaid)
})
const NO = { en: 'ok no', es: 'No use los números', fr: "n'utilise pas les chiffres", de: 'verwende sie nicht', pt: 'não use os números' }
for (const lang of Object.keys(ASKS)) test(`a no (${lang}) is never a yes: every mark stays, nobody approved anything, and the reply says how they come off`, async () => {
  page = pageIn(lang)
  const at = tab(), made = await say(at, ASKS[lang][0])
  for (const words of [NO[lang], 'use the sources', 'ok']) {
    const said = await say(at, words, { revise: made.id, history: [{ message: ASKS[lang][0], reply: made.tell }] })
    assert.deepEqual(said.asked, [], words)
    assert.ok(said.reply && !said.canvas, words)
    if (words === NO[lang]) assert.match(said.reply, ASKS[lang][1])
  }
  await at.call('keep', made.id)
  const before = await marksOnSlate(), said = await say(at, NO[lang], { history: [{ message: ASKS[lang][0], reply: made.tell }] })
  assert.match(said.reply, ASKS[lang][1])
  assert.equal(await marksOnSlate(), before)
  assert.ok((await recordOnSlate()).facts.every(({ approved }) => approved !== true))
})
test('"ok" is a yes to the question whether to use them, and "no" to it draws them with their marks', async () => {
  for (const [words, approved] of [['ok', true], ['no', false]]) {
    const made = await say(tab(), words, { history: [{ message: ASKS.en[0], reply: QUESTION }] })
    assert.ok(!made.reply, made.reply)
    assert.equal(marks(made).length > 0, !approved, words)
    assert.ok(made.picker.content.facts.every((one) => (one.approved === true) === approved), words)
  }
})

// "I found nothing to change on this slate for that" was the answer to these on an empty slate.
const CHANGES_NOTHING = "await slatebox.slates.get({ shareId: 'share1' })\nreturn 'done'"
for (const words of ['global warming infographic', 'Infographic: global warming', 'global warming infographic please']) test(`"${words}" on an empty slate is drawn by the server, with no program`, async () => {
  program = CHANGES_NOTHING
  const made = await say(tab(), words)
  assert.ok(!made.reply, made.reply)
  assert.ok(!made.asked.includes('program'), made.asked.join(' '))
  assert.ok(marks(made).length >= 1)
})
test('"Make an infographic", then "global warming": drawn even where the agent\'s programs change nothing', async () => {
  program = CHANGES_NOTHING
  const made = await say(tab(), 'global warming', { history: [{ message: 'Make an infographic', reply: 'What is it about?' }] })
  assert.ok(!made.reply, made.reply)
  assert.ok(made.asked.includes('plan_infographic') && marks(made).length >= 1)
})
test('the same where the first answer was a drawing to fill in, which still waits', async () => {
  program = `return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: (await slatebox.slates.get({ shareId: 'share1' })).revision, plan: { message: 'Draw it', operations: [{ kind: 'add_nodes', count: 1, ids: ['n1'], shape: 'rectangle', text: 'The sun warms the air', x: 0, y: 0, width: 260, height: 80 }] } })`
  const at = tab(), blank = await say(at, 'a drawing to fill in')
  assert.ok(!blank.reply, blank.reply)
  program = CHANGES_NOTHING
  const made = await say(at, 'global warming', { revise: blank.id, history: [{ message: 'Make an infographic', reply: 'I drew this to fill in.' }] })
  assert.ok(!made.reply, made.reply)
  assert.ok(marks(made).length >= 1, made.asked.join(' '))
})
test('a drawing of another kind that changes nothing is not made an infographic', async () => {
  program = CHANGES_NOTHING
  await assert.rejects(say(tab(), 'draw our onboarding steps'), /nothing to change/)
  assert.ok(!asked.includes('plan_infographic'), asked.join(' '))
})

// Where the numbers come from, said in words: the next thing people say after a number is marked.
const EPA = 'https://www.epa.gov/watersense/fix-leak-week', NAME = 'EPA WaterSense, Fix a Leak Week'
const SAYS_SOURCE = { en: `The numbers come from ${NAME}: ${EPA}`, es: `Los números vienen de ${NAME}: ${EPA}`, fr: `Les chiffres viennent de ${NAME} : ${EPA}`, de: `Die Zahlen stammen von ${NAME}: ${EPA}`, pt: `Os números vêm de ${NAME}: ${EPA}` }
const GIVEN = { en: /^Here it is with the source you gave: EPA WaterSense/, es: /^Aquí está con la fuente que diste: EPA/, fr: /^La voici avec la source que vous avez donnée : EPA/, de: /^Hier ist sie mit der Quelle, die du genannt hast: EPA/, pt: /^Aqui está com a fonte que você deu: EPA/ }
const notes = (shown) => (shown.canvas?.nodes ?? []).map(({ options }) => options)
for (const lang of Object.keys(ASKS)) test(`a source given in words (${lang}): the marks go, and it stands once at the foot, its address the link and not printed`, async () => {
  page = pageIn(lang)
  const at = tab(), made = await say(at, ASKS[lang][0]), next = await say(at, SAYS_SOURCE[lang], { revise: made.id })
  assert.deepEqual(next.asked, [], 'no model')
  assert.ok(!next.reply, next.reply)
  assert.equal(marks(next).length, 0)
  assert.match(next.tell, GIVEN[lang])
  assert.doesNotMatch(next.tell, /check|verif|prüf|vérif|\d/i)
  const named = notes(next).filter(({ text }) => String(text).includes(NAME))
  assert.equal(named.length, 1, JSON.stringify(texts(next)))
  assert.ok(!texts(next).some((text) => /https?:|epa\.gov/.test(text)), 'the address is printed nowhere')
  assert.ok(JSON.stringify(named[0]).includes(EPA), 'it is the link of its name')
  assert.ok(next.picker.content.facts.every(({ status, approved }) => status === 'sourced' && approved !== true))
  await at.call('keep', next.id)
  assert.equal(await marksOnSlate(), 0)
  assert.deepEqual((await recordOnSlate()).facts.map(({ source }) => source), FACTS.map(() => ({ kind: 'url', ref: EPA, title: NAME })))
})
test('on the slate: one number gets its source, the others keep their marks, and the count goes down here and in the next answer', async () => {
  const at = tab(), made = await say(at, ASKS.en[0])
  await at.call('keep', made.id)
  const first = await say(at, 'the 420 ppm is from NOAA', { history: [{ message: ASKS.en[0], reply: made.tell }] })
  assert.deepEqual(first.asked, [])
  assert.match(first.tell, /^Here it is with the source you gave: NOAA\. 3 numbers still have no source and are marked\.$/)
  assert.ok(first.labels.some((line) => /Gives a number the source you named: NOAA/.test(line)), first.labels.join(' | '))
  await at.call('keep', first.id)
  assert.deepEqual((await recordOnSlate()).facts.map(({ status }) => status), ['unsourced', 'sourced', 'unsourced', 'unsourced'])
  const next = await say(at, 'They come from the IPCC', { history: [{ message: 'the 420 ppm is from NOAA', reply: first.tell }] })
  assert.match(next.tell, /^Here it is with the source you gave: IPCC\.$/)
  await at.call('keep', next.id)
  assert.deepEqual((await recordOnSlate()).facts.map(({ source }) => source.title), ['IPCC', 'NOAA', 'IPCC', 'IPCC'])
  assert.equal(await marksOnSlate(), 0)
})
const write = (text) => `const slate = await slatebox.slates.get({ shareId: 'share1' })
const mark = slate.nodes.find((n) => /no source yet/i.test(n.text ?? n.options?.text ?? ''))
return await slatebox.slates.applyOperations({ shareId: 'share1', expectedRevision: slate.revision, plan: { message: 'Name it', operations: [{ kind: 'update_nodes', target: { ids: [mark.id ?? mark.options.id] }, changes: { text: '${text}' } }] } })`
test('the agent cannot write a source into a mark, and has a call of its own for it, with only what the person said', async () => {
  const at = tab(), made = await say(at, ASKS.en[0])
  await at.call('keep', made.id)
  const history = [{ message: ASKS.en[0], reply: made.tell }], words = 'put NOAA, State of the Climate as where 420 ppm was taken from, the rest we look up later'
  program = write('NOAA, State of the Climate')
  await assert.rejects(say(at, words, { history }))
  await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  program = "return await slatebox.infographics.update({ shareId: 'share1', sources: [{ numbers: ['420 ppm'], name: 'NASA' }] })"
  await assert.rejects(say(at, words, { history }), 'a source nobody named')
  await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  program = "return await slatebox.infographics.update({ shareId: 'share1', sources: [{ name: '2020' }] })"
  await assert.rejects(say(at, 'the numbers are from 2020', { history }), 'a year is no source')
  assert.ok(asked.includes('program'), 'and our own code left it to the agent')
  assert.ok((await recordOnSlate()).facts.every(({ status }) => status === 'unsourced'))
  await db.users.updateOne({ _id: 'ana' }, { $unset: { workshopDraftAvailableAt: '', workshopDraftBurst: '' } })
  program = "return await slatebox.infographics.update({ shareId: 'share1', sources: [{ numbers: ['420 ppm'], name: 'NOAA, State of the Climate' }] })"
  const next = await say(at, words, { history })
  assert.deepEqual(next.asked, ['program'])
  await at.call('keep', next.id)
  assert.equal((await slate()).nodes.filter(({ options }) => String(options.text ?? '').includes('NOAA, State of the Climate')).length, 1)
  assert.deepEqual((await recordOnSlate()).facts.map(({ status }) => status), ['unsourced', 'sourced', 'unsourced', 'unsourced'])
})
test('while the page still waits the agent gives its number a source there, and the page is not made again', async () => {
  const at = tab(), made = await say(at, ASKS.en[0]), history = [{ message: ASKS.en[0], reply: made.tell }], plan = (await db.infographicPlans.find({}).toArray())[0]
  program = `return await slatebox.infographics.create({ shareId: 'share1', planId: '${plan._id}', variant: 'v1', sources: [{ numbers: ['420 ppm'], name: 'NOAA', url: 'https://noaa.gov/co2' }] })`
  const next = await say(at, 'I took 420 ppm out of a NOAA page, https://noaa.gov/co2, the rest we look up later', { revise: made.id, history })
  assert.deepEqual(next.asked, ['program'], 'no facts and no plan again')
  assert.deepEqual(next.picker.content.facts.map(({ status }) => status), ['unsourced', 'sourced', 'unsourced', 'unsourced'])
  assert.match(next.tell, /3 numbers on it have no source yet/)
  assert.ok(next.labels.some((line) => /Gives a number the source you named: NOAA/.test(line)), next.labels.join(' | '))
  await at.call('keep', next.id)
  assert.deepEqual((await recordOnSlate()).facts.map(({ status }) => status), ['unsourced', 'sourced', 'unsourced', 'unsourced'])
  assert.deepEqual((await recordOnSlate()).facts[1].source, { kind: 'url', ref: 'https://noaa.gov/co2', title: 'NOAA' })
})
