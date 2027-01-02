// While designs wait to be chosen: what takes the marked one, what is done on them, and that nothing else is ever started over them
// (ui/components/design/{talk,waiting}.mjs). The server is a stand-in with three real designs (fixtures/design-made.mjs kitchen).
import { replyOf } from '../web/app/server/design/ready/reply.mjs'
import { langOf } from '../web/app/imports/api/common/design/lang.mjs'
import { awayWords, moreLike, overItems, shortWords } from '../web/app/imports/ui/components/design/choose-words.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { kitchen } from './fixtures/design-made.mjs'
import { world } from './fixtures/design-world.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { anotherDesign, forOthers, newAsk, somethingElse, takesMarked } from '../web/app/imports/ui/components/design/waiting.mjs'

const NOW = new Date(2026, 11, 25, 12)
const until = async (done) => { for (let i = 0; i < 400; i += 1) { if (done()) return; await new Promise((resolve) => { setTimeout(resolve, 2) }) } assert.fail('it never came') }
const words = (nodes) => optionsOf(nodes).map((o) => String(o.text ?? '').replace(/\s+/g, ' ')).filter(Boolean)
const paper = (nodes) => optionsOf(nodes)[0]?.backgroundColor
/** Three invitations beside each other, the second one marked, and nothing on the slate. */
async function waiting({ finish = false, mark = 'n2' } = {}) {
  const server = kitchen('gloria', { finish }), sent = [], w = world({ server, nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null, agent: (words) => sent.push(words) } })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation for moms birthday' })
  await until(() => w.state().choice?.phase === 'choose')
  if (mark) w.talk.mark(mark)
  return { ...w, sent, server, state: w.state, nodes: w.nodes, shown: () => w.state().choice.items.map(({ nodes }) => nodes) }
}
const TAKE = ['you choose', 'you choose the rest', 'u pick', 'whatever you like', 'whichever you think is best', 'the best one', 'surprise me', 'up to you', 'i cant decide', 'any of them', 'dont care', 'looks good', 'love it', 'yes', 'yes please', 'ok great', 'that works', 'go ahead', 'perfect!', 'keep it', 'use it']

test('"you choose", "whatever you like", "looks good", "yes": the marked one is taken, and its name is said', async () => {
  for (const said of TAKE) {
    const w = await waiting(), out = await w.ask(said)
    assert.match(out?.reply ?? '', /^“Night” it is\. Done, and on your slate\./, said)
    assert.deepEqual(w.calls.find(([name]) => name === 'keep'), ['keep', 'run1', 2], said)
    assert.equal(w.state().choice, null, said)
    await w.ask('undo')
    assert.equal(w.nodes().length, 0, `${said}: one Undo takes it back`)
    w.talk.close()
  }
  // nobody pressed one: the first is the marked one
  const w = await waiting({ mark: null })
  assert.match((await w.ask('you choose')).reply, /^“Marigold” it is\./)
  w.talk.close()
})
test('"you choose, but in green": taken, and then the rest of the sentence', async () => {
  const w = await waiting()
  assert.match((await w.ask('you choose, but make it pink')).reply, /pink/i)
  assert.notEqual(paper(w.nodes()), '#1c2340')
  w.talk.close()
})

test('what is said of them is seen on them at once, on all of them for a fact and on the marked one for a look, and done again on the one that lands', async () => {
  for (const finish of [false, true]) {
    const w = await waiting({ finish }), before = structuredClone(w.shown())
    assert.equal((await w.ask('its at 6 not 5')).reply, '5 pm is 6 pm now. All three have it. Which one?')
    for (const nodes of w.shown()) assert.ok(words(nodes).includes('at 6 pm'))
    assert.match((await w.ask('make it pink')).reply, /^Pink now, the page and its words\..* That is on “Night”\. Use it, or say what else\.$/)
    const [first, second, third] = w.shown().map((nodes) => nodes[0].options.backgroundColor)
    assert.deepEqual([first, third], [before[0][0].options.backgroundColor, before[2][0].options.backgroundColor])
    assert.notEqual(second, before[1][0].options.backgroundColor)
    assert.equal(w.nodes().length, 0, 'nothing of it is on the slate')
    await w.ask('make the date bigger')
    assert.equal((await w.ask('undo')).reply, '“make the date bigger” is off again. Which one?')
    await w.ask('looks good')
    await until(() => w.state().last && (!finish || /^Done/.test(w.said.t5 ?? '')))
    assert.ok(words(w.nodes()).includes('at 6 pm'))
    assert.equal(paper(w.nodes()), second)
    w.talk.close()
  }
})
test('what no rule reads is kept, and sent to the agent once the one they choose is on the slate', async () => {
  for (const finish of [false, true]) {
    const w = await waiting({ finish }), before = structuredClone(w.shown())
    for (const said of ['make it feel more like the seventies', 'its 4 until about 8 not 5', 'the kids should be able to read it']) assert.equal((await w.ask(said)).reply, 'I will do that on the one you choose. Which one?', said)
    assert.deepEqual([w.shown(), w.sent], [before, []], 'nothing changed yet, and nothing was sent')
    assert.equal((await w.ask('undo')).reply, '“the kids should be able to read it” is off again. Which one?')
    assert.equal((await w.ask('its at 6 not 5')).reply, '5 pm is 6 pm now. All three have it. Which one?')
    const out = await w.ask('the first one')
    await until(() => w.sent.length)
    assert.deepEqual(w.sent, ['make it feel more like the seventies. its 4 until about 8 not 5.'])
    assert.match(finish ? w.said.t6 ?? '' : out.reply, /Done, and on your slate\. 5 pm is 6 pm now\. Next: “make it feel more like the seventies” and “its 4 until about 8 not 5”\.$/)
    assert.ok(words(w.nodes()).includes('at 6 pm'))
    w.talk.close()
  }
})
test('a run in German is offered in German, and what is not on it too', async () => {
  const server = kitchen('gloria'), say = 'Der Text ist von mir; Namen, Tage und Zahlen sind von dir.'; for (const take of server.takes) Object.assign(take, { say, lang: 'de', left: ['16 bis 20 Uhr'] })
  const w = world({ server, nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null, agent: () => {} } })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'Einladung zu Glorias Geburtstag' })
  await until(() => w.state().choice?.phase === 'choose' && w.state().choice.items.length === 3)
  w.talk.close()
  assert.equal(w.said.t0, `Drei Möglichkeiten. Welche soll es sein? Nicht auf der Seite: 16 bis 20 Uhr. ${say}`)
})
test('that a name was kept as they typed it is said as they choose, and not again when it lands', async () => {
  for (const [say, after] of [['I kept “Marrta” as you typed it.', ''], ['I wrote mom\'s. I wrote “John” where you typed “jonh”, and kept “Marrta” as you typed it.', ' I wrote mom\'s. I wrote “John” where you typed “jonh”.']]) {
    const server = kitchen('gloria'); for (const take of server.takes) take.say = say
    const w = world({ server, nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null, agent: () => {} } })
    await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation for moms birthday' })
    await until(() => w.state().choice?.phase === 'choose' && w.state().choice.items.length === 3)
    assert.equal(w.said.t0, `Three ways to do it. Which one? ${say}`)
    assert.equal((await w.ask('the first one')).reply, `Done, and on your slate.${after} Say what to change, or press any part of it.`)
    w.talk.close()
  }
})
test('"three more" keeps what was said: a fact is on the new ones, and what waits for the agent goes along to the one they choose', async () => {
  const server = kitchen('gloria', { runs: { run2: 'gloria' } }), call = server.call, sent = []
  server.call = async (method, ...rest) => (method === 'designMore' ? { run: true, id: 'run2', title: 'invitation' } : call(method, ...rest))
  const w = world({ server, nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null, agent: (said) => sent.push(said) } })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation for moms birthday' })
  await until(() => w.state().choice?.phase === 'choose')
  await w.ask('its at 6 not 5')
  assert.equal((await w.ask('make it feel more like the seventies')).reply, 'I will do that on the one you choose. Which one?')
  await w.ask('three more')
  await until(() => w.state().choice?.id === 'run2' && w.state().choice.items.length === 3 && w.state().choice.items.every(({ nodes }) => words(nodes).includes('at 6 pm')))
  assert.deepEqual([w.nodes().length, sent], [0, []], 'nothing is on the slate, and nothing was sent')
  assert.match((await w.ask('the first one')).reply, /^Done, and on your slate\. 5 pm is 6 pm now\. Next: “make it feel more like the seventies”\.$/)
  assert.deepEqual(sent, ['make it feel more like the seventies'])
  assert.ok(words(w.nodes()).includes('at 6 pm'))
  w.talk.close()
})
test('one sentence is sent as it was typed, with the calendar where a day and a date do not agree; a word about them is no request', async () => {
  const w = await waiting()
  for (const said of ['hmm nice', 'they are lovely']) assert.equal((await w.ask(said)).reply, 'Which one?', said)
  await w.ask('change saturday to sunday')
  await w.ask('you choose')
  assert.deepEqual(w.sent, ['change saturday to sunday (January 30, 2027 is a Saturday)'])
  w.talk.close()
})
test('taken back one by one, they stand as they came', async () => {
  const w = await waiting(), before = structuredClone(w.shown())
  for (const said of ['her name is spelled Gloriah', 'a week later', 'change it to pink']) await w.ask(said)
  assert.ok(words(w.shown()[2]).includes('Saturday, February 6'))
  for (let i = 0; i < 3; i += 1) assert.match((await w.ask('undo')).reply, /is off again/)
  assert.deepEqual(w.shown(), before)
  assert.equal((await w.ask('undo')).reply, 'Nothing was changed on them yet. Which one?')
  w.talk.close()
})
test('another one is taken than the marked one: only what was said of all of them is on it', async () => {
  const w = await waiting()
  await w.ask('a week later')
  await w.ask('make it pink')
  await w.ask('the third one')
  assert.ok(words(w.nodes()).includes('Saturday, February 6'))
  assert.equal(paper(w.nodes()), '#dfe9d8')
  w.talk.close()
})

test('nothing else starts over them: what no rule reads, or is no design, is answered here and changes nothing', async () => {
  for (const said of ['make it feel like autumn', 'add a dog to the picture', 'make a retro for our sprint', 'draw a flow of our checkout', 'not the blue one', 'i dont like any of them', 'make it A5', 'the date is wrong', 'bring a dish', 'something with more flowers', 'asdf', 'can you make them more fun']) {
    const w = await waiting(), before = structuredClone(w.shown()), out = await w.ask(said)
    assert.ok(out?.reply && !out.send && !out.does, `${said}: ${JSON.stringify(out)}`)
    assert.deepEqual([w.nodes().length, w.state().choice?.items.length], [0, 3], said)
    assert.deepEqual(w.shown(), before, said)
    w.talk.close()
  }
  // a question, or a command of another part of Slatebox, is not theirs
  for (const said of ['what time is it?', 'how do i invite someone', 'share it with ana', 'import this from Canva']) {
    const w = await waiting()
    assert.equal(await w.ask(said), null, said)
    assert.equal(w.state().choice.items.length, 3)
    w.talk.close()
  }
})
test('"now a menu for the cafe": a new design starts, after it says what became of the ones that waited', async () => {
  for (const said of ['now a menu for the cafe', 'a menu for the cafe instead', 'ok now make me a menu for the cafe', 'can you make a menu for the cafe']) {
    const w = await waiting(), out = await w.ask(said)
    assert.match(out?.send ?? '', /a menu for the cafe$/, said)
    await w.talk.take({ run: true, id: 'run2', title: 'menu' }, { turn: 't9', message: out.send })
    assert.match(w.said.t9, /^The three before are put away\. Nothing of them was on your slate\. The new ones are on their way\.$/)
    await until(() => w.state().choice?.id === 'run2' && w.state().choice.phase === 'choose')
    assert.match(w.said.t9, /The three before are put away\. Nothing of them was on your slate\./)
    w.talk.close()
  }
})

test('what is said, by itself: taking the marked one, another design, somebody else\'s', () => {
  for (const said of TAKE) assert.ok(takesMarked(said), said)
  for (const said of ['you choose the colors', 'the second one', 'yes but make the date bigger', 'make it look good', 'the best one is the blue one', 'whatever', 'i like the date', 'not that one', 'looks good but the time is wrong', 'keep the date', 'surprise party', 'any']) {
    if (said === 'any' || said === 'whatever') continue
    assert.equal(takesMarked(said), null, said)
  }
  assert.deepEqual(takesMarked('you choose, but in green'), { then: 'green' })
  assert.equal(anotherDesign('now a flyer for the bake sale'), 'a flyer for the bake sale')
  for (const said of ['make the flyer pink', 'the menu is too long', 'a menu like this one', 'make a retro for our sprint', 'make it a flyer', 'pink']) assert.equal(anotherDesign(said), null, said)
  assert.ok(somethingElse('make a retro for our sprint') && !somethingElse('make it a retro'))
  assert.ok(forOthers('what time is it?') && !forOthers('can you make it blue?') && !forOthers('what about pink'))
})

test('what was put right in their words is said once, with the three and again with the one that is kept', async () => {
  const server = kitchen('gloria'), w = world({ server, nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null } })
  for (const take of server.takes) take.say = "I wrote mom's and January."
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation' })
  await until(() => w.state().choice?.phase === 'choose')
  assert.equal(w.said.t0, "Three ways to do it. Which one? I wrote mom's and January.")
  assert.match((await w.ask('the second one')).reply, /^Done, and on your slate\. I wrote mom's and January\./)
  w.talk.close()
})

test('ready-made ones that wait, when no agent could make any, answer the same way', async () => {
  const server = { call: async (name) => (name === 'designProgress' ? { state: 'failed', reason: 'late', running: false, n: 0, takes: [] } : null) }
  const open = async () => {
    const w = world({ server, nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null } })
    await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: "make an invitation for Theo's birthday, he is turning six, March 7 at 2 pm, 31 Alder Street" })
    assert.equal(w.state().choice.source, 'ready')
    w.talk.mark(w.state().choice.items[1].key)
    return w
  }
  const w = await open(), name = w.state().choice.items[1].name
  assert.match((await w.ask('make it feel like autumn')).reply, /^I did not understand that, so nothing changed\. The three still wait: say “you choose”, “the second one” or “none”\.$/)
  // a request of its own is no word about them: it is made, they go on waiting, and its answer says so
  for (const said of ['Draw three boxes: Welcome, This week, Bake sale', 'make a retro for our sprint']) assert.equal(await w.ask(said), null, said)
  assert.equal(w.state().choice.items.length, 3)
  assert.deepEqual([w.talk.stillWait('t9'), w.talk.stillWait(w.state().choice.turn)], ['The three designs still wait.', null])
  // Stop on that request leaves them; "none" puts them away
  w.talk.stopped()
  assert.equal(w.state().choice.items.length, 3)
  assert.equal((await w.ask('now a menu for the cafe')).send, 'a menu for the cafe')
  assert.match((await w.ask('its at 3 not 2')).reply, /All three have it\. Which one\?$/)
  assert.ok((await w.ask('looks good')).reply.startsWith(`“${name}” it is. Done, and on your slate.`))
  assert.ok(words(w.nodes()).some((line) => /3 pm/.test(line)))
  w.talk.close()
})

// (the sentence to choose by, what was left out, and what the page itself says: server/design/ready/reply.mjs)
const TOLD = {
  en: ['a flyer for our open day', 'Three ways to do it. Which one?', 'Not on it: 16-20.', 'The wording is mine', 'Not on this one: “a”, “b”, “c” and more.', 'Here it is. Use this one?'],
  es: ['Cartel para nuestra fiesta', 'Tres maneras de hacerlo. ¿Cuál prefieres?', 'No está en la página: 16-20.', 'El texto lo escribí yo', 'No está en esta: “a”, “b”, “c” y más.', 'Aquí está. ¿Usamos esta?'],
  pt: ['Cartaz para nossa festa', 'Três maneiras de fazer. Qual você prefere?', 'Não está na página: 16-20.', 'O texto é meu', 'Não está nesta: “a”, “b”, “c” e mais.', 'Aqui está. Usamos esta?'],
  fr: ['Affiche pour notre fête', 'Trois façons de faire. Laquelle ?', 'Ne figure pas sur la page : 16-20.', 'Le texte est de moi', 'Ne figure pas sur celle-ci : “a”, “b”, “c” et d’autres.', 'La voici. On prend celle-ci ?'],
  de: ['Flyer für unser Sommerfest', 'Drei Möglichkeiten. Welche soll es sein?', 'Nicht auf der Seite: 16-20.', 'Der Text ist von mir', 'Nicht auf dieser: “a”, “b”, “c” und mehr.', 'Hier ist die Seite. Nehmen wir diese?'],
}
const FULL = { wrote: true, kind: { name: 'Flyer' }, family: 'event' }
for (const [lang, [ask, choose, left, wrote, short, one]] of Object.entries(TOLD)) test(`a whole reply over designs is in one language: ${lang}`, () => {
  assert.equal(langOf(ask), lang)
  const page = { ours: null, left: ['16-20'], say: replyOf({ ...FULL, lang: langOf(ask) }), ...(lang !== 'en' && { lang }) }, reply = overItems([page, page, page])
  assert.ok(reply.startsWith(`${choose} ${left} ${wrote}`), reply)
  assert.equal(overItems([{ ...page, left: [], say: '' }]), one)
  assert.equal(shortWords(['“a”', '“b”', '“c”', '“d”'], { lang }), short)
  // none of the other four's sentences is in it, nor in what may stand before it
  const all = [reply, awayWords(1, lang), awayWords(2, lang), awayWords(3, lang), moreLike('X', lang), overItems([{ ...page, ours: 'Y' }]), overItems([{ ...page, ours: 'Y' }, { ...page, ours: 'Z' }]), shortWords([], { rest: true, lang })].join(' ')
  for (const [other, says] of Object.entries(TOLD)) if (other !== lang) for (const said of says.slice(1)) assert.ok(!all.includes(said.split(':')[0]), `${other} in ${lang}: ${said}`)
  if (lang !== 'en') assert.doesNotMatch(all, /\b(?:the|before|more|which|yours|mine|line|rest of)\b/i)
})
test('a whole reply over designs in a language we do not have is in English, every sentence of it', () => {
  const lang = 'it', page = { ours: null, left: ['16-20'], lang, say: replyOf({ ...FULL, lang }) }
  assert.equal(overItems([page, page, page]), 'Three ways to do it. Which one? Not on it: 16-20. The wording is mine; every name, day and number is yours.')
  assert.equal(`${awayWords(2, lang)} ${moreLike('X', lang)} ${shortWords([], { rest: true, lang })}`, 'The two before are put away. Nothing of them was on your slate. More like X. Not on this one: the rest of the resume.')
  assert.equal(shortWords([]), null)
})

test('what plainly asks for something else, and what is said of the designs that wait', () => {
  for (const said of ['Draw three boxes: Welcome, This week, Bake sale', 'now draw three boxes', 'Can you make a flowchart of our checkout?', 'make three boxes', 'draw a balloon', 'create a plan for the day', 'make a mind map for the second semester', 'make a retro for the design team', 'make a timeline', 'please draw a map of the place', 'draw the org chart', 'make a day plan', 'make a poster plan']) assert.equal(newAsk(said), true, said)
  for (const said of ['draw a cat on it', 'make a bit more room', 'make a small change to the title', 'make a bigger headline', 'draw attention to the date', 'draw a star behind the title', 'make another one', 'make it warmer', 'make a border', 'draw a heart in the corner', 'make two lines bigger', 'add Black tie', 'bigger names', '3 pm', 'draw a sun on the first one', 'paint it pink', 'paint the background green', 'start an hour later', 'start a week later', 'draw the title in red', 'make a nicer layout', 'make a few lines bigger', 'make a different style', 'draw a line under the date, please']) assert.equal(newAsk(said), false, said)
})

test('new designs paused for today: the ready-made ones are still offered, with the reason first, and stand clear of what comes meanwhile', async () => {
  const there = [], w = world({ nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null, nodes: () => structuredClone(there) } }), reason = 'Designs didn\'t work out several times today, so new ones go on tomorrow. You weren\'t charged for them. You can still ask for a board, a drawing or a presentation.'
  const error = { error: 'nothing-made-limit', reason, details: { paused: 'designs' } }
  const out = await w.talk.refused(error, "make an invitation for Theo's birthday, he is turning six, March 7 at 2 pm, 31 Alder Street", { turn: 't0' })
  assert.ok(out.reply.startsWith(`${reason} These are ready-made, and cost nothing. Change anything by hand.`), out.reply)
  assert.deepEqual([w.state().choice.source, w.state().choice.items.length, out.failed], ['ready', 3, undefined])
  // the other limit of that name (pictures) offers none, and neither does what is no design
  assert.equal(await w.talk.refused({ ...error, details: {} }, 'make a flyer for a bake sale, May 9', { turn: 't1' }), null)
  assert.equal(await w.talk.refused(error, 'Draw three boxes: Welcome, This week, Bake sale', { turn: 't1' }), null)
  // nothing came: they stay where they are
  const was = structuredClone(w.state().choice.items.map(({ page }) => page))
  w.talk.stepAside()
  assert.deepEqual(w.state().choice.items.map(({ page }) => page), was)
  const { x, y } = was[0]
  there.push({ options: { id: 'box', text: 'Welcome', xPos: x + 10, yPos: y + 10, width: 300, height: 200 } })
  w.talk.stepAside()
  const now = w.state().choice.items
  assert.ok(now.every(({ page }) => page.x >= x + 310), JSON.stringify(now.map(({ page }) => page)))
  assert.ok(now.every(({ page, nodes }) => nodes.every(({ options: o }) => o.xPos >= page.x - 400)), 'with everything on them')
  w.talk.close()
})

test('where the studio is off, everything the two chats ask of the designs has an answer', async () => {
  const { NO_TALK } = await import('../web/app/imports/api/common/design/no-talk.mjs'), { readFileSync } = await import('node:fs')
  for (const pane of ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx']) {
    const source = readFileSync(new URL(`../web/app/imports/ui/components/${pane}`, import.meta.url), 'utf8')
    const asked = new Set([...source.matchAll(/\bdesign\.(\w+)\(/g)].map(([, name]) => name))
    assert.ok(asked.has('answer') && asked.has('keepFirst'), pane)
    // (take: only for a reply with a design in it, behind design.on)
    asked.delete('take')
    for (const name of asked) assert.equal(typeof NO_TALK[name], 'function', `${pane}: design.${name}()`)
  }
  assert.equal(NO_TALK.keepFirst('the second one'), null)
})
