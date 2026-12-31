// A whole resume pasted into a business card, with no agent: whose card it is, and never a school, a heading or somebody else's phone.
import test from 'node:test'
import assert from 'node:assert/strict'
import { startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { designSlateContent } from '../web/app/server/first-slate-design.mjs'
import { nameSaid } from '../web/app/imports/api/common/make/resume-card.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import * as draft from '../web/app/server/exec/design-draft.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { world } from './fixtures/design-world.mjs'
import { NO_RESUME, PASTED } from './fixtures/pasted-resumes.mjs'

const now = () => new Date(2026, 11, 25, 12)
const asked = async (text) => { const w = world({ nodes: [], host: { pageInView: () => null, now, made: () => null } }); await w.talk.refused({ error: 'ai-unavailable' }, text, { turn: 't0' }); return { w, items: w.state().choice?.items ?? [] } }
const wordsOf = ({ worded }) => worded.starter.pages.map(({ notes }) => notes.map(({ text }) => String(text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))
const NOBODY = PASTED.find(([, who, what]) => !who && what === 'Cashier')[0]
const WHOLE = PASTED[0][0]

test(`${PASTED.length} resumes: the name on top of every design offered, or a place for it, the newest job, and how to reach them letter for letter`, async () => {
  for (const [text, who, what, reach, never] of PASTED) {
    const { items } = await asked(text)
    assert.ok(items.length, `a card for ${text.slice(0, 60)}`)
    for (const item of items) {
      const pages = wordsOf(item), all = pages.flat().join(' | '), lines = item.worded.starter.pages.flatMap(({ notes }) => notes.flatMap(({ text: said }) => String(said ?? '').split('\n'))), about = `${text.slice(0, 60)}… on ${item.name}: ${all}`
      // (a front may be the drawing alone: then it is the first line of the back)
      assert.equal(pages.flat()[0].toLowerCase(), (who ?? 'Your name').toLowerCase(), about)
      if (what) assert.ok(all.toLowerCase().includes(what.toLowerCase()), about)
      for (const one of reach) assert.ok(lines.includes(one), `${one}: ${about}`)
      for (const one of never) assert.ok(!all.includes(one), `${one}: ${about}`)
      assert.doesNotMatch(all, /school|college|universit|academy|education|experience|\bresume|curriculum|lebenslauf|from this/i, about)
    }
  }
})
test('whoever stands under "References" is not on the card, nor how to reach them', async () => {
  const rows = PASTED.filter(([text]) => /references/i.test(text))
  assert.ok(rows.length >= 2)
  for (const [text] of rows) for (const item of (await asked(text)).items) assert.doesNotMatch(wordsOf(item).flat().join(' '), /555-0999|555-0177|555-0178|Juan Perez|Tom Reed|Dina Cole|tom\.reed/)
})
test('the reply says what is on it and that the rest is left off, and the card under it says so before it is chosen', async () => {
  const { w, items } = await asked(WHOLE)
  assert.equal(items[0].short, 'Not on this one: the rest of the resume.')
  const { reply } = await w.talk.pick(items[0].key)
  assert.match(reply, /the name, the job and how to reach them are on it\. Everything else in the resume is left off, like the experience, education and skills\./)
  assert.doesNotMatch(reply, /everything you|All the details/i)
})
test('a home address is not printed: the town is, and the reply names the address as left off', async () => {
  const [text] = PASTED.find(([words]) => /Willow Bend/.test(words)), { w, items } = await asked(text)
  for (const item of items) { assert.doesNotMatch(wordsOf(item).flat().join(' '), /2210|Willow/); assert.match(wordsOf(item).flat().join(' '), /Austin/) }
  assert.match((await w.talk.pick(items[0].key)).reply, /like the home address/)
})
test('with nobody sure whose it is a place is held for the name, the reply asks for it once, and the name they say goes there', async () => {
  for (const said of ['the name is Emily Washington', 'add the name Emily Washington', 'Emily Washington', 'her name is emily washington']) {
    const { w, items } = await asked(NOBODY)
    const { reply } = await w.talk.pick(items[0].key)
    assert.match(reply, /I could not tell for sure whose resume it is, so “Your name” holds the place\. What name goes on the card\?$/)
    assert.equal(reply.split('?').length, 2)
    const front = w.nodes().map(({ options }) => options.id).find((id) => /us_front_page$/.test(id)), out = await w.ask(said, [front])
    assert.equal(out.reply.split('.')[0], '“Emily Washington” is on it now', said)
    const page = optionsOf(w.nodes()).filter(({ id }) => /us_front/.test(id)).map(({ text }) => String(text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
    assert.ok(page.includes('Emily Washington') && page.includes('Cashier') && !page.includes('Your name'), `${said}: ${page}`)
  }
})
test('the name said before one is chosen is on it, and the question is not asked again', async () => {
  const { w } = await asked(NOBODY)
  await w.ask('the name is Emily Washington')
  const { reply } = await w.talk.pick(w.state().choice.items[0].key), all = optionsOf(w.nodes()).map(({ text }) => String(text ?? '')).join(' ').replace(/\s+/g, ' ')
  assert.doesNotMatch(reply, /What name|Your name/)
  assert.match(all, /Emily Washington/)
  assert.doesNotMatch(all, /Your name/)
})
test('only words given as a name are taken for one', () => {
  for (const [said, name] of [['the name is Emily', 'Emily'], ['Emily', 'Emily'], ["it's Li Na", 'Li Na'], ['my name is sean oneill', 'Sean Oneill'], ['name: Prof. Amir Haddad', 'Prof. Amir Haddad']]) assert.equal(nameSaid(said), name, said)
  for (const said of ['it is perfect', 'add Free Estimates', 'the name is too small', 'the name needs to be bigger', 'the name is wrong', 'make it warmer', 'Corner Books', 'Store Manager', 'for Europe', 'the name of the shop']) assert.equal(nameSaid(said), null, said)
})
test('a resume is not kept in the slate the card stands on', async () => {
  const { items } = await asked(WHOLE)
  assert.equal(items[0].worded.made.text.includes('Lincoln High'), false)
  const slate = await designSlateContent({ make: 'business-card', starter: items[0].key, text: WHOLE, now: now() })
  assert.doesNotMatch(JSON.stringify(slate), /Lincoln High|Portland State|Corner Books/)
  assert.match(slate.options.made.told, /Everything else in the resume is left off/)
})
test('a business card is asked for in any words around a resume, however long it is; other requests are read as before', () => {
  const resume = WHOLE.split('\n').slice(1).join('\n'), long = `${resume}\n${'Clerk, a shop, 2001 to 2002\nKept the till and the books.\n'.repeat(60)}`
  for (const line of ['turn this into a business card', 'can you make a business card out of this cv', 'here is my resume, make a business card']) for (const text of [`${line}\n${resume}`, `${line}\n${long}`, `${long}\n${line}`]) assert.equal(startAsk(text)?.id, 'business-card', line)
  for (const line of ['how long should a business card be', 'make me a resume', 'compare my business card with this']) assert.notEqual(startAsk(`${line}\n${resume}`)?.id, 'business-card', line)
})
test('a business card that only sounds like a resume keeps every line', async () => {
  for (const text of NO_RESUME) for (const item of (await asked(text)).items) assert.equal(item.worded.resume, null, text)
})

// ---- with the agent: it reads the same picking (server/exec/design-draft.mjs cardRequest) ------------------------------------

const CARD = designOf(['business card'])
test('the agent that draws the card is given the same facts, and no school, year or street of the resume', () => {
  for (const [text, who, what, reach, never] of PASTED) {
    const { message, says } = draft.cardRequest(CARD, text), facts = message.split('\n').slice(1).join('\n'), about = `${text.slice(0, 60)}…`
    for (const one of [who ?? 'Your name', what, ...reach].filter(Boolean)) assert.ok(facts.toLowerCase().includes(one.toLowerCase()), `${one}: ${about}`)
    for (const one of never) assert.ok(!facts.includes(one), `${one}: ${about}`)
    assert.doesNotMatch(facts, /school|college|universit|academy|education|experience/i, about)
    assert.match(says, who ? /left off/ : /What name goes on the card\?/, about)
  }
  for (const text of NO_RESUME) assert.equal(draft.cardRequest(CARD, text), null, text)
  // a flyer, or a card and a flyer, out of the same words is not a card's business
  for (const labels of [['flyer'], ['business card', 'flyer']]) assert.equal(draft.cardRequest(designOf(labels), WHOLE), null, labels.join())
})
test('what they ask of the card beside the resume is asked of the agent in their own words', () => {
  const resume = WHOLE.split('\n').slice(1).join('\n'), given = (text) => draft.cardRequest(CARD, text).message.split('\n')
  assert.equal(given(`business card from this, in navy blue:\n${resume}`)[0], 'business card from this, in navy blue:')
  for (const wish of ['make it green please', 'in navy please', 'no photo']) for (const text of [`${wish}\nbusiness card from this:\n${resume}`, `${resume}\nmake a business card from this\n${wish}`, `Draw a business card: business card from this:\n${resume}\nThen: ${wish}`]) assert.ok(given(text).includes(wish), `${wish}: ${given(text)}`)
  // the request ends where the resume begins, and what else they ask is still heard
  assert.equal(given(`business card for Maya Delgado from her resume, in navy:\n${resume}`)[0], 'business card for Maya Delgado from her resume, in navy:')
  assert.ok(given(`make me a modern business card, use our logo and a dark background\n${resume}`)[0].endsWith('use our logo and a dark background'))
  // work they did is no request
  assert.ok(!given(`business card from this:\n${resume.replace(/\n(?=[^\n]*\n[^\n]*$)/, '\nDesigned business cards for forty clients\nKept the books\n')}`).join('\n').includes('forty clients'))
})
test('no line of the resume goes along as a wish or a request, wherever it stands', () => {
  const resume = WHOLE.split('\n').slice(1).join('\n'), NEVER = /lincoln|portland state|elm street|till|forty|high school|degree|detail/i, given = (text) => draft.cardRequest(CARD, text)
  const lines = ['With a degree from Portland State University', 'With an eye for detail since Lincoln High', 'Use the till and the books every day', 'In Portland State University', 'Designed business cards at Lincoln High', 'Sold business cards and flyers, Lincoln High', 'Printed the business cards of 12 Elm Street', 'Business cards for Lincoln High', 'Make a business card at Lincoln High', 'No photo of Lincoln High', 'With light and color at Lincoln High', 'Skills: photos, business cards, Lincoln High']
  for (const line of lines) for (const text of [`business card from this:\n${resume}\n${line}`, `business card from this:\n${line}\n${resume}`, `${resume}\n${line}\nmake a business card from this, in navy`, `${line}\n${resume}\nmake a business card from this`]) {
    const { message } = given(text)
    assert.doesNotMatch(message, NEVER, `${line}: ${message}`)
    if (text.endsWith('in navy')) assert.match(message, /business card from this, in navy/)
  }
})
test('all of it in one line: the request ends where the resume begins, and whose card it is is found', async () => {
  const one = 'Jordan Blake, Store Manager, 12 Elm Street, Portland, OR, 555-0117, jordan@example.com, EXPERIENCE, Store Manager, Green Leaf Market, 2021 to present, Shift Lead, Corner Books, 2017 to 2021, EDUCATION, Portland State University, 2017, Lincoln High School, 2013'
  for (const [front, asks] of [['make a business card from this resume ', 'make a business card from this resume'], ['make a business card from this resume: ', 'make a business card from this resume:'], ['business card - ', 'business card'], ['business card ', 'business card'], ['Business card for ', 'Business card for Jordan Blake'], ['please make me a navy business card, no photo, from my cv ', 'please make me a navy business card, no photo, from my cv']]) {
    const { message } = draft.cardRequest(CARD, front + one), [first, name, job] = message.split('\n')
    assert.deepEqual([first, name, job], [asks, 'Jordan Blake', 'Store Manager'], front)
    assert.doesNotMatch(message, /elm street|lincoln|university|green leaf|corner books/i, front)
    for (const item of (await asked(front + one)).items) { const all = wordsOf(item).flat().join(' | '); assert.match(all, /jordan blake/i, front); assert.doesNotMatch(all, /elm street|lincoln|your name/i, front) }
  }
})
test('what was left off is told over Keep', async (t) => {
  const execs = makeExecWorld(), tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(execs.exec.manifest).exec)
  t.after(() => execs.close())
  const { message, says } = draft.cardRequest(CARD, WHOLE), note = (id, text, y, height) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x: text ? 20 : 0, y, width: text ? 296 : 336, height, style: { backgroundColor: text ? 'transparent' : '#ffffff', borderWidth: 0, ...(text && { fontSize: 14, foregroundColor: '#111111' }) } })
  const operations = [note('design-page', '', 0, 192), ...message.split('\n').slice(1).map((line, i) => note(`l${i}`, line, 6 + i * 34, 34))]
  const conversation = createCanvasConversation({ registry: execs.registry, gate: execs.exec.gate, service: execs.exec.service, manifest: execs.exec.manifest, tool })
  const model = async () => ({ toolCall: { name: 'exec', arguments: { intent: 'Draw', design: ['business card'], code: `return await slatebox.slates.applyOperations({shareId:"demo", expectedRevision:0, plan:${JSON.stringify({ message: 'Drew it', operations })}})` } }, rejected: () => {} })
  const ask = (more) => conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(execs.slate('demo')), message, id: 'B'.repeat(17), useAI: true, model, ...more })
  const over = ({ warnings }) => warnings.filter(({ rule }) => rule === 'design_check').map(({ words }) => words)
  assert.deepEqual([over(await ask({ told: says })), over(await ask({}))], [[says], []])
})
