// "It's X, not Y" (api/common/design/not-that.mjs): exactly X is printed, whatever was said before it ("omg", "mom says", "the ticket is"),
// and where X begins is not certain, the agent gets the whole sentence. The same while three designs wait to be chosen. And short answers:
// "yes" to a question, "number two" of three.
import test from 'node:test'
import assert from 'node:assert/strict'
import { kitchen, made } from './fixtures/design-made.mjs'
import { NOT_THAT } from './fixtures/design-not-that.mjs'
import { effectOf } from './fixtures/design-typed.mjs'
import { world } from './fixtures/design-world.mjs'
import { optionsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { answersIt, wantsMore, whichOne } from '../web/app/imports/ui/components/design/waiting.mjs'

const NOW = new Date(2026, 11, 25, 12)
const opened = (which) => world({ nodes: made(which), host: { pageInView: () => 'design-page', now: () => NOW, made: () => null } })
const words = (nodes) => optionsOf(nodes).map((o) => String(o.text ?? '').replace(/\s+/g, ' ')).filter(Boolean)
const until = async (done) => { for (let i = 0; i < 400; i += 1) { if (done()) return; await new Promise((resolve) => { setTimeout(resolve, 2) }) } assert.fail('it never came') }
async function waiting() {
  const w = world({ server: kitchen('gloria'), nodes: [], host: { pageInView: () => null, now: () => NOW, made: () => null } })
  await w.talk.take({ run: true, id: 'run1', title: 'invitation' }, { turn: 't0', message: 'an invitation for moms birthday' })
  await until(() => w.state().choice?.phase === 'choose')
  w.talk.mark('n2')
  return { ...w, shown: () => w.state().choice.items.map(({ nodes }) => words(nodes)) }
}
// what people say before it is never on a page
const TALK = /(?<!\p{L})(?:omg|ugh|lol|oops|crap|eek|yikes|sorry|sry|btw|hey|bruh|dude|nah|fam|lowkey|apparently|actually|supposed|swear|think|thinks|says?|said|told|telling|agreed|changed|manager|boss|caterer|it['’]?s|spells|plays|play|meet|meets|costs?|charge|not)(?!\p{L})/iu

for (const [which, rows] of Object.entries(NOT_THAT)) {
  test(`${which}: ${rows.length} ways to say “X, not Y” print X alone, or go to the agent`, async () => {
    const wrong = []
    for (const [said, reply, effect] of rows) {
      const w = opened(which), was = structuredClone(w.nodes()), before = words(was), out = await w.ask(said, ['design-page']), got = [out?.reply ?? null, effectOf(was, w.nodes())]
      if (got[0] !== reply || got[1] !== effect) wrong.push(`“${said}”: ${JSON.stringify(got)}, not ${JSON.stringify([reply, effect])}`)
      for (const line of words(w.nodes())) if (!before.includes(line) && TALK.test(line)) wrong.push(`“${said}” prints “${line}”`)
      if (!effect) { assert.deepEqual(w.nodes(), was, said); continue }
      await w.talk.undo()
      assert.deepEqual(w.nodes(), was, `${said}: Undo`)
    }
    assert.deepEqual(wrong, [])
  })
}
// what a rule does by itself, it does whole: a part of X is worse than no answer
test('every word of X is on the page when a rule changed it', () => {
  const small = new Set('at on in for the a an of to from is be will said actually really just now like and o p m am pm oclock sharp has my her st nd rd th til supposed gonna gotta spelled called night'.split(' ')), missing = []
  const tokens = (text) => text.toLowerCase().replace(/[’']/g, '').match(/[\p{L}]+|\d+/gu) ?? []
  for (const rows of Object.values(NOT_THAT)) for (const [said, , effect] of rows) {
    const first = said.split(/,? (?:and |but )?(?:not|instead of|rather than) /i)[0], x = /.*(?<!\p{L})(?:it['’]?s|that['’]?s|is|are)\s+(.+)$/iu.exec(first)?.[1]
    if (!effect || !x || / not .* not /i.test(said) || /half|quarter|noon/i.test(x)) continue
    const page = tokens(effect)
    for (const word of tokens(x)) if (!small.has(word) && !page.some((on) => on === word || on === `${word}s` || (word.length >= 3 && on.startsWith(word)) || on.startsWith(word.slice(0, 5)) && word.length > 5)) missing.push(`${said}: ${word} (${effect})`)
  }
  assert.deepEqual(missing, [])
})
test('the same while three designs wait: all three say X alone', async () => {
  for (const [said, line] of [['omg its 7 not 5', 'at 7 pm'], ['oh no its 7 not 5', 'at 7 pm'], ['mom says its glenda not gloria', 'Her name is Glenda. No gifts, please.'], ['ugh its larch road not larch street', 'Our house 418 Larch Road'], ['i was wrong its feb 6 not jan 30', 'Saturday, February 6']]) {
    const w = await waiting(), out = await w.ask(said)
    assert.match(out.reply, /All three have it\. Which one\?$/, said)
    for (const lines of w.shown()) assert.ok(lines.includes(line), `${said}: ${lines.join(' / ')}`)
    assert.match((await w.ask('undo')).reply, /is off again/)
    w.talk.close()
  }
})

test('a question is answered with yes, no, or the one of two they mean', async () => {
  for (const [which, asked, said, effect] of [
    ['gloria', 'sold out', 'yes', '+ Sold out'], ['gloria', 'sold out', 'add it', '+ Sold out'], ['gloria', 'gifts welcome', 'yes please', '+ Gifts welcome'], ['pottery', 'adults only', 'ok', '+ Adults only'], ['pottery', 'no kids', 'sure', '+ No kids'],
    ['gloria', 'sold out', 'no', ''], ['gloria', 'gifts welcome', 'nah', ''], ['gloria', 'a month later', 'yes', 'Saturday, January 30 → Saturday, February 27'],
    ['gloria', 'move it up an hour', 'earlier', 'at 5 pm → at 4 pm'], ['gloria', 'move it up an hour', 'later', 'at 5 pm → at 6 pm'], ['gloria', 'move it up an hour', 'the second one', 'at 5 pm → at 6 pm'], ['gloria', 'move it up an hour', 'yes', ''],
    ['pottery', 'its 2 not 1', 'when it starts', '1 to 3 pm → 2 to 3 pm'], ['nora', 'jazz evening not piano', 'just the word', 'An evening of piano → An evening of jazz evening; w2 size place'], ['chess', 'starts jan 5', 'add it', '+ Starting Tuesday, January 5'],
  ]) {
    const w = opened(which), was = structuredClone(w.nodes())
    assert.match((await w.ask(asked, ['design-page'])).reply, /You can say: /, asked)
    const out = await w.ask(said, ['design-page'])
    assert.equal(effectOf(was, w.nodes()), effect, `${asked} → ${said}: ${out?.reply}`)
    assert.ok(out?.reply, `${asked} → ${said}`)
    if (/^(?:no|nah)$/.test(said)) assert.equal(out.reply, 'All right. Nothing changed.')
  }
  // it is asked once: after anything else a yes is no answer to it
  const w = opened('gloria')
  await w.ask('sold out', ['design-page'])
  await w.ask('its at 6', ['design-page'])
  assert.equal(await w.ask('yes', ['design-page']), null)
  // a yes to one of two is asked which
  assert.deepEqual(answersIt('yes', { ask: 'Earlier or later?', choices: ['a', 'b'] }), { which: true })
  assert.equal(answersIt('make it pink', { ask: 'Earlier or later?', choices: ['a', 'b'] }), null)
})
test('and so is one asked while three wait', async () => {
  const w = await waiting()
  await w.ask('gifts welcome')
  assert.match((await w.ask('yes')).reply, /^Added “Gifts welcome”\. All three have it\./)
  for (const lines of w.shown()) assert.ok(lines.includes('Gifts welcome'))
  w.talk.close()
})

test('the one they mean is taken by its number, its place or how dark it is; when that is not plain, they are asked', async () => {
  for (const [said, n] of [['number two', 2], ['yes the first', 1], ['no the first one', 1], ['no, the first one', 1], ['ok number 3', 3], ['#3', 3], ['the last one', 3], ['the one on the left', 1], ['the one in the middle', 2], ['i think the third', 3], ['whatever, you pick', 2], ['the dark one', 2]]) {
    const w = await waiting(), out = await w.ask(said)
    assert.match(out.reply, /Done, and on your slate\./, said)
    assert.deepEqual(w.calls.find(([name]) => name === 'keep'), ['keep', 'run1', n], said)
    w.talk.close()
  }
  for (const said of ['the light one', 'the blue one']) { const w = await waiting(); assert.match((await w.ask(said)).reply, /^Which one do you mean\?/, said); assert.equal(w.nodes().length, 0); w.talk.close() }
  const w = await waiting()
  assert.match((await w.ask('the second one, but its glenda not gloria')).reply, /^Done, and on your slate\. “Gloria” is “Glenda” now\./)
  assert.ok(words(w.nodes()).includes('Her name is Glenda. No gifts, please.'))
  w.talk.close()
  for (const said of ['can i see more', 'show me more', 'more options', 'can you show me other ones?']) assert.ok(wantsMore(said), said)
  for (const said of ['more flowers', 'can i see it bigger', 'more red']) assert.ok(!wantsMore(said), said)
  assert.equal(whichOne('number two', [1, 2, 3], () => null), 1)
  assert.equal(whichOne('the dark one', [1, 2, 3], () => null), -1)
  assert.equal(whichOne('the date is wrong', [1, 2, 3], () => null), null)
})
test('what is taken out or put on while three wait is so on all three', async () => {
  const w = await waiting()
  assert.match((await w.ask('take out the address')).reply, /All three have it/)
  for (const lines of w.shown()) assert.ok(!lines.some((line) => /Larch/.test(line)))
  w.talk.close()
})

test('where a line goes is not printed, a new address takes the place of the old one, and half a line is not the line', async () => {
  for (const [which, said, effect] of [
    ['gloria', 'put rsvp by jan 15 under the date', /\+ RSVP by Jan 15$/], ['nora', 'put call 555-0142 under the date', /\+ Call 555-0142$/], ['gloria', 'add rsvp to dan 555-0100 above the address', /^\+ RSVP to dan 555-0100$/],
    ['gloria', 'new address 22 oak lane', /^Our house 418 Larch Street → Our house 22 Oak Lane/], ['gloria', 'the address is 22 oak lane', /^Our house 418 Larch Street → Our house 22 Oak Lane/],
    ['gloria', 'make it 20', /^$/], ['gloria', 'its 20', /^$/],
  ]) {
    const w = opened(which), was = structuredClone(w.nodes())
    await w.ask(said, ['design-page'])
    assert.match(effectOf(was, w.nodes()), effect, said)
  }
})
