// Number 12 as whole rounds: an Undo takes back what its person did, and nothing somebody else has done since (own-words.mjs tookBack).
// Three people on one slate, the app's own page and server code, the engine's room and its undo (undone-rounds-world.mjs). At the end
// everybody has saved twice more, and every page, the store and a page opened then say the same; where something of the undo
// stayed out, he was told, once. The rules by themselves: undone-fields.test.mjs.
//   ONLY=e,j plays those   DIARY=1 says what happened
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { play, warm } from './undone-rounds-world.mjs'

const SEED = 1832
const s = (wait, who, what, more = {}) => ({ wait, who, do: what, ...more })
const moves = (wait, who, to, id = 'b') => s(wait, who, 'moves', { id, to })
const slow = (who, n) => s(1, who, 'slow line', { n })
const lines = (ben = 60, ana = 60, cy = 60) => [slow('ben', ben), slow('ana', ana), slow('cy', cy)]
const twice = (people = ['ben', 'ana', 'cy']) => [0, 1].flatMap(() => people.map((who, i) => moves(2500, who, 7000 + i, 'a')))
const calm = [s(6000, 'ben', 'slow line', { n: 60 }), slow('ana', 60), slow('cy', 60)]
const CASES = [
  ['a', 'his undo arrives after she has stored hers, and she moves it once more before he hears', { is: 350 }, [...lines(400), moves(3000, 'ben', 200), s(3000, 'ben', 'undo'), moves(200, 'ana', 300), moves(900, 'ana', 350), ...calm, ...twice()]],
  ['b', 'Cy shows her value as the undo comes, and saves after the refusal', { is: 300, told: 1 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ana', 300), s(300, 'ben', 'undo'), ...calm, moves(100, 'cy', 5000, 'c'), ...twice()]],
  ['c', 'his page closes right after its save is answered', { is: 300 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ana', 300), s(300, 'ben', 'undo'), s(2700, 'ben', 'closes'), slow('ana', 60), ...twice(['ana', 'cy'])]],
  ['c2', 'his page dies right after its save is stored', { is: 300 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ana', 300), s(300, 'ben', 'undo'), s(1300, 'ben', 'dies'), slow('ana', 60), ...twice(['ana', 'cy'])]],
  ['d', 'Cy draws the undo first and gets her older message after it', { is: 300, told: undefined }, [...lines(60, 900), moves(3000, 'ben', 200), moves(5000, 'ana', 300), s(200, 'ben', 'undo'), ...calm, ...twice()]],
  ['e', 'base 100, he moves it to 200 and 250 and undoes once, she has put it at 100 on purpose', { is: 100, told: 1 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ben', 250), moves(4000, 'ana', 100), s(300, 'ben', 'undo'), ...calm, ...twice()]],
  ['e2', 'the same, his saves are still out', { is: 100 }, [...lines(1500), moves(3000, 'ben', 200), moves(700, 'ben', 250), moves(4000, 'ana', 100), s(300, 'ben', 'undo'), ...calm, s(9000, 'cy', 'slow line', { n: 60 }), ...twice()]],
  ['f', "the undo's save fails, she stores hers meanwhile, he opens the slate again", { is: 300 }, [...lines(), moves(3000, 'ben', 200), s(4000, 'ben', 'undo'), s(300, 'ben', 'offline'), moves(3000, 'ana', 300), s(3000, 'ben', 'closes'), s(3000, 'ben', 'open'), s(1000, 'ben', 'online'), ...calm, ...twice()]],
  ['f2', 'the same, his page stays open', { is: 300, told: 1 }, [...lines(), moves(3000, 'ben', 200), s(4000, 'ben', 'undo'), s(300, 'ben', 'offline'), moves(3000, 'ana', 300), s(9000, 'ben', 'online'), ...calm, ...twice()]],
  ['f4', 'undone while already offline, she stores hers meanwhile, he opens the slate again', { is: 300, told: 1 }, [...lines(), moves(3000, 'ben', 200), s(4000, 'ben', 'offline'), s(500, 'ben', 'undo'), moves(3000, 'ana', 300), s(3000, 'ben', 'closes'), s(3000, 'ben', 'open'), s(1000, 'ben', 'online'), ...calm, ...twice()]],
  ['f5', 'the same, and his page stays open', { is: 300, told: 1 }, [...lines(), moves(3000, 'ben', 200), s(4000, 'ben', 'offline'), s(500, 'ben', 'undo'), moves(3000, 'ana', 300), s(9000, 'ben', 'online'), ...calm, ...twice()]],
  ['f6', 'the same, he opens it with a connection', { is: 300, told: 1 }, [...lines(), moves(3000, 'ben', 200), s(4000, 'ben', 'offline'), s(500, 'ben', 'undo'), moves(3000, 'ana', 300), s(3000, 'ben', 'closes'), s(1000, 'ben', 'online'), ...calm, s(1, 'ben', 'open'), ...twice()]],
  ['f3', 'the same, nobody changed it: his undo goes in', { is: 100, told: 0 }, [...lines(), moves(3000, 'ben', 200), s(4000, 'ben', 'undo'), s(300, 'ben', 'offline'), moves(3000, 'ana', 300, 'c'), s(3000, 'ben', 'closes'), s(3000, 'ben', 'open'), s(1000, 'ben', 'online'), ...calm, ...twice()]],
  // (h, i: her move is on its way as he presses. What a plain move of his to 200 at that moment ends with is what his undo ends with)
  ...[-300, -100, 100].flatMap((gap) => [['h', true, 3000], ['i', false, 3000]].flatMap(([name, unsent]) => [true].map((undo) => {
    const his = undo ? [moves(3000, 'ben', 200), ...(unsent ? [] : [s(700, 'ben', 'saves after', { n: 3000 })]), moves(700, 'ben', 250), s(700, 'ben', 'undo')] : [moves(3000, 'ben', 250), ...(unsent ? [] : [s(700, 'ben', 'saves after', { n: 3000 })]), s(700, 'ben', 'wakes'), moves(700, 'ben', 200)]
    const before = his.at(-1)
    const steps = gap < 0 ? [...his.slice(0, -1), moves(before.wait + gap, 'ana', 300), { ...before, wait: -gap }] : [...his, moves(gap, 'ana', 300)]
    return [`${name}${undo ? '' : ' plain'}${gap}`, 'two moves, one Undo, hers on its way', {}, [...lines(400), ...(unsent ? [s(1, 'ben', 'saves after', { n: 3000 })] : [s(1, 'ben', 'slow line', { n: 900 })]), ...steps, ...calm, ...twice()]]
  }))),
  ['j', 'as e, and his page closes before the answer: Cy and a page opened later say 100', { is: 100 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ben', 250), moves(4000, 'ana', 100), s(300, 'ben', 'undo'), s(700, 'ben', 'dies'), ...twice(['ana', 'cy'])]],
  ['j2', 'the same, a page opened before the answer', { is: 100 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ben', 250), moves(4000, 'ana', 100), s(300, 'ben', 'undo'), s(700, 'ben', 'dies'), s(100, 'dee', 'open'), ...twice(['ana', 'cy'])]],
  ['y', 'she moves it only down: the place is one', { is: '200,50', told: 1 }, [...lines(600), moves(3000, 'ben', 200), s(4000, 'ana', 'moves', { id: 'b', to: 200, y: 50 }), s(300, 'ben', 'undo'), ...calm, ...twice()]],
  ['plain', 'nobody else changes it: it goes back everywhere, nothing is said', { is: 100, told: 0 }, [...lines(400), moves(3000, 'ben', 200), moves(4000, 'ana', 5000, 'c'), s(300, 'ben', 'undo'), ...calm, ...twice()]],
  ['two', 'two undos before a save, she stores hers between: hers stays', { is: 300, told: 1 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ben', 250), moves(4000, 'ana', 300), s(300, 'ben', 'undo'), s(200, 'ben', 'undo'), ...calm, ...twice()]],
  ['heard', 'he has heard hers: the engine leaves it, as today', { is: 300 }, [...lines(), moves(3000, 'ben', 200), moves(4000, 'ana', 300), s(3000, 'ben', 'undo'), ...calm, ...twice()]],
  // (nobody is there to put hers right: her page is gone, her room is away, his is, or an agent did it)
  ...[['stays', []], ['goes', [s(150, 'ana', 'closes')]]].flatMap(([her, then]) => [['b', 'cy too', ['ben', 'ana', 'cy']], ['b', 'only them', ['ben', 'ana']]].map(([, who, start]) => [`k ${her} ${who}`, 'she moves it, he undoes before hearing it', { is: 300, told: 1 }, [slow('ben', 600), slow('ana', 60), ...(start.includes('cy') ? [slow('cy', 60)] : []), moves(3000, 'ben', 200), moves(4000, 'ana', 300), ...then, s(200, 'ben', 'undo'), s(6000, 'ben', 'slow line', { n: 60 }), ...twice(start.filter((one) => her === 'stays' || one !== 'ana'))], 'number 12', start])),
  ...['ana', 'ben'].flatMap((away) => [true, false].map((goes) => [`m ${away} ${goes ? 'goes' : 'back'}`, 'one of them is away from the room, not from the server', { is: 300, told: 1 }, [...lines(), moves(3000, 'ben', 200), s(3000, away, 'room away'), moves(1000, 'ana', 300), ...(goes ? [s(1500, 'ana', 'closes')] : [s(1500, 'cy', 'wakes')]), s(1000, 'ben', 'undo'), s(4000, away, 'room back'), ...calm, ...twice(goes ? ['ben', 'cy'] : undefined)]])),
  ...[[-300, 60], [-100, 600], [200, 600]].flatMap(([gap, lag]) => [['ben', 'ana', 'cy'], ['ben']].map((start) => { const his = s(gap < 0 ? -gap : 4000, 'ben', 'undo'); const its = s(gap < 0 ? 4000 : gap, 'ben', 'agent', { n: 1, change: 'move' }); return [`agent ${gap} ${start.length}`, 'an agent moves it around his undo', { agent: true }, [slow('ben', lag), moves(3000, 'ben', 200), ...(gap < 0 ? [its, his] : [his, its]), s(6000, 'ben', 'slow line', { n: 60 }), ...twice(start)], 'number 12', start] })),
  // (offline-reviewer's: her room is away, so his page never hears of hers, and his own save was answered long before he presses)
  ...[1000, 15000, 40000].map((ms) => [`long after ${ms}`, 'her room is away, he undoes long after his save was answered: hers stays, he is told', { is: 300, told: 1 }, [...lines(), moves(3000, 'ben', 200), s(3000, 'ana', 'room away'), moves(1000, 'ana', 300), s(3000 + ms, 'ben', 'undo'), s(6000, 'ana', 'room back'), ...calm, ...twice()]]),
  ['g', 'he takes away the note he added, she has written in it: it stays', { of: (all) => Object.entries(all).some(([key, value]) => /^n\d+ text$/.test(key) && value === 'hers'), agree: true }, [...lines(600), s(3000, 'ben', 'adds'), s(4000, 'ana', 'writes', { n: -1, to: 'hers' }), s(300, 'ben', 'undo'), ...calm, ...twice()]],
  ['lines', 'he undoes his line, she has drawn one from the same note: hers stays', { of: (all) => String(all['b lines'] ?? '').split(',').filter(Boolean).length === 1, agree: true }, [...lines(600), s(3000, 'ben', 'line', { id: 'b' }), s(4000, 'ana', 'line', { id: 'b' }), s(300, 'ben', 'undo'), ...calm, ...twice()]],
  ['line and move', 'he undoes a move, she has drawn a line from that note: it goes back, the line stays', { is: 100, told: 0, of: (all) => String(all['b lines'] ?? '').split(',').filter(Boolean).length === 1, agree: true }, [...lines(600), moves(3000, 'ben', 200), s(4000, 'ana', 'line', { id: 'b' }), s(300, 'ben', 'undo'), ...calm, ...twice()]],
  ['again', 'he moves it twice and undoes once: it goes back everywhere, his later move does not keep it', { is: 200, told: 0 }, [...lines(60, 900), moves(3000, 'ben', 200), moves(1500, 'ben', 250), s(1500, 'ben', 'undo'), ...calm, ...twice()]],
  // (random round 1259: she hears his words only within the whole slate of his other undo, where nobody named them)
  ['unnamed', 'she was offline as he wrote, and hears it with his next undo: his undo of it is drawn on her page', { told: 0, agree: true, of: (all) => all['c text'] === 'hers' }, [...lines(), s(3000, 'ana', 'writes', { id: 'c', to: 'hers' }), s(1800, 'ana', 'offline'), s(1100, 'ben', 'writes', { id: 'c', to: 'his' }), s(1900, 'ben', 'writes', { id: 'a', to: 'his too' }), s(200, 'ben', 'undo'), s(1600, 'ana', 'online'), s(50000, 'ben', 'undo'), ...calm, ...twice()]],
  // (round 1266: she changes it while her line is silent; he changes the same and undoes it, and hears of hers only after that. His page has
  // to show hers in the end: what he does there next would go over it, unseen. Which of the two the room gives him hangs on the pages'
  // numbers in it, so each is played with several seeds)
  ...['quiet', 'offline', 'room away'].flatMap((away) => [210, 3000].flatMap((waits) => [
    ['words', 'writes', 'c', 'hers', 'his', { told: 0, agree: true, seeds: 8, of: (all) => all['c text'] === 'hers' }],
    ['place', 'moves', 'b', 300, 200, { is: 300, told: 0, agree: true, seeds: 8 }],
  ].map(([what, does, id, hers, his, want]) => [`late ${what} ${away} ${waits}`, 'she was away as she changed it, he changed the same and undid it: hers stands, on his page too', want, [...lines(),
    s(3000, 'ana', away), s(1500, 'ana', does, { id, to: hers }), s(1000, 'ben', does, { id, to: his }), s(waits, 'ben', 'undo'), s(5700, 'ana', away === 'room away' ? 'room back' : 'online'), ...calm, ...twice()]]))),
  // (the same, and he goes on before hers can reach him: her words stay, or she is offered them)
  ...[['types', s(0, 'ben', 'writes', { id: 'c', to: 'his next' })], ['deletes', s(0, 'ben', 'deletes', { id: 'c' })], ['undoes', s(0, 'ben', 'undo')]].flatMap(([what, step]) => [-1500, 60, 200, 350].map((gap) => {
    const back = s(5700, 'ana', 'online')
    const then = gap < 0 ? [{ ...step, wait: 5700 + gap }, { ...back, wait: -gap }] : [back, { ...step, wait: gap }]
    return [`late then ${what} ${gap}`, 'she was away as she wrote, he undid his and goes on before he can have read hers', { told: undefined, agree: true, seeds: 8, words: ['ana', 'hers'] }, [...lines(),
      s(2000, 'ben', 'writes', { id: 'a', to: 'before' }), s(3000, 'ana', 'quiet'), s(1500, 'ana', 'writes', { id: 'c', to: 'hers' }), s(1000, 'ben', 'writes', { id: 'c', to: 'his' }), s(210, 'ben', 'undo'), ...then, ...calm, ...twice()]]
  })),
  // (he goes over words of hers that never reached his page: her page is gone, so he is told, and can have them back)
  ...[['types', 'writes', { to: 'his' }], ['deletes', 'deletes', {}]].flatMap(([what, does, more]) => [[false, 'closes'], [true, 'stays']].flatMap(([open, how]) => [false, true].map((takes) => [
    `unseen, he ${what}, her page ${how}${takes ? ', he takes hers' : ''}`, 'his room is away as she writes', { told: undefined, agree: true, offered: ['ben', 'hers'], ...(takes && { text: 'hers' }), quiet: 'cy' }, [...lines(),
      s(2000, 'ben', 'room away'), s(1500, 'ana', 'writes', { id: 'c', to: 'hers' }), ...(open ? [] : [s(1500, 'ana', 'closes')]), s(4000, 'ben', does, { id: 'c', ...more }), s(6000, 'ben', 'look'), ...(takes ? [s(1, 'ben', 'takes it')] : []), s(3000, 'ben', 'room back'), s(6000, 'ben', 'look'), ...twice(['ben'])]]))),
  ['taken away', 'he deletes the note before her words in it reach anybody: she is offered them, and the note comes back where it was', { told: undefined, agree: true, offered: ['ana', 'hers'], text: 'hers', place: 200 }, [...lines(),
    s(2000, 'ana', 'quiet'), s(1500, 'ana', 'writes', { id: 'c', to: 'hers' }), s(1000, 'ben', 'deletes', { id: 'c' }), s(4000, 'ana', 'online'), s(6000, 'ana', 'takes it'), s(6000, 'ben', 'look'), ...twice()]],
  ['seen', 'she writes, he reads it and writes over it: nobody is told', { told: 0, agree: true, notOffered: true, text: 'his' }, [...lines(), s(2000, 'ana', 'writes', { id: 'c', to: 'hers' }), s(5000, 'ben', 'writes', { id: 'c', to: 'his' }), s(6000, 'ben', 'look'), ...twice()]],
  ['redo', 'undone and redone, she stores hers between', { is: 300 }, [...lines(600), moves(3000, 'ben', 200), moves(4000, 'ana', 300), s(200, 'ben', 'undo'), s(300, 'ben', 'redo'), ...calm, ...twice()]],
]
const only = (process.env.ONLY ?? '').split(',').filter(Boolean)
await warm(4)
await play({ seed: 1, start: ['ben', 'ana'], steps: [] })
for (const [name, says, want, steps, , start = ['ben', 'ana', 'cy']] of CASES) {
  if (only.length && !only.includes(name)) continue
  for (let seed = SEED; seed < SEED + (want.seeds ?? 1); seed += 1) test(`${name}. ${says}${want.seeds ? ` (${seed})` : ''}`, { timeout: 120000 }, async (t) => {
    const out = await play({ seed, start, steps }, { diary: true })
    const places = Object.fromEntries(Object.entries(out.ends).map(([who, all]) => [who, all['b place']]))
    if (process.env.DIARY) t.diagnostic(out.diary.map(([when, what, all]) => `${Math.round(when)} ${what}: ${all.map((one) => `${one.key} ${one.from} > ${one.to}`).join('; ')}`).join('\n'))
    assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [], 'nothing broke')
    assert.ok(Object.keys(places).length >= 3, 'the store, a page and one opened at the end')
    assert.deepEqual(places, Object.fromEntries(Object.keys(places).map((who) => [who, want.is ?? places.store])), 'everybody sees the same')
    if (want.agent) assert.ok(Number(places.store) > 8000, "the agent's place stands")
    if (want.of) for (const [who, all] of Object.entries(out.ends)) assert.ok(want.of(all), `${who}: ${JSON.stringify(all)}`)
    if (want.words) { const [who, text] = want.words; assert.ok(out.ends.store['c text'] === text || out.said.some((one) => one.user === who && one.words.includes(text)), `${text} is gone (${out.ends.store['c text']}) and ${who} was not told`) }
    if (want.offered) assert.ok(out.said.some((one) => one.user === want.offered[0] && one.words.includes(want.offered[1])), `${want.offered[0]} is offered ${want.offered[1]}: ${JSON.stringify(out.said)}`)
    if (want.notOffered) assert.deepEqual(out.said, [])
    if ('text' in want) assert.equal(out.ends.store['c text'], want.text)
    if (want.place) assert.equal(out.ends.store['c place'], want.place)
    if (want.quiet) assert.deepEqual(out.diary.filter(([, what]) => what === `saved for ${want.quiet}`), [], 'a page that only looks on saves nothing')
    if (want.agree) for (const all of Object.values(out.ends)) assert.deepEqual(all, out.ends.store)
    const told = out.left.filter((one) => one.page === 'ben').length + out.said.filter((one) => one.user === 'ben' && one.what === 'undoLeft').length
    if (want.told === undefined) assert.ok(told <= 2, `told ${told} times`); else assert.equal(told, want.told, 'told')
    assert.deepEqual(out.left.filter((one) => one.page !== 'ben'), [], 'nobody else is told')
  })
}

// A drawing he keeps in Ask Slatebox is stored by the server and drawn on his page as an edit of its own: his step all the same. His Undo
// takes all of it away, notes and line, and nobody is told that somebody else changed it. What she really changed stays, and he is told.
const drawn = (all) => Object.entries(all).filter(([key, value]) => /^n\d+ (text|lines)$/.test(key) && value).map(([, value]) => value)
const keeps = (wait = 3000) => s(wait, 'ben', 'keeps')
const undoes = (wait = 4000) => s(wait, 'ben', 'undo')
for (const [name, told, left, steps] of [
  ['alone on the slate', 0, 0, [keeps(), undoes()]],
  ['pressed at once', 0, 0, [keeps(), undoes(900)]],
  ['long after', 0, 0, [keeps(), undoes(40000)]],
  ['two of them, both taken back', 0, 0, [keeps(), keeps(), undoes(), undoes()]],
  ['two of them, one taken back', 0, 3, [keeps(), keeps(), undoes()]],
  ['after a move of his own', 0, 0, [moves(3000, 'ben', 200), keeps(), undoes()]],
  ['she has saved something else just before it', 0, 0, [moves(3000, 'ana', 300, 'c'), keeps(2500), undoes()]],
  ['she has saved something else since', 0, 0, [keeps(), moves(2500, 'ana', 300, 'c'), undoes()]],
  ['an agent has changed another note since', 0, 0, [keeps(), s(2500, 'ana', 'agent', { n: 0, change: 'text' }), undoes()]],
  ['taken back, brought back and taken back', 0, 0, [keeps(), undoes(), s(4000, 'ben', 'redo'), undoes()]],
  ['taken back and brought back', 0, 3, [keeps(), undoes(), s(4000, 'ben', 'redo')]],
  ['taken back, and brought back at once', 0, 3, [keeps(), undoes(), s(300, 'ben', 'redo')]],
]) for (const start of [['ben'], ['ben', 'ana', 'cy']]) {
  if (start.length === 1 && steps.some(({ who }) => who === 'ana')) continue
  test(`a drawing kept in Ask Slatebox, ${name}${start.length > 1 ? ', with two looking on' : ''}: his Undo takes all of it back`, { timeout: 60000, skip: only.length > 0 }, async () => {
    const out = await play({ seed: SEED, start, steps: [...lines(), ...steps, ...calm, ...twice(start)] })
    assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
    for (const [who, all] of Object.entries(out.ends)) assert.equal(drawn(all).length, left, `${who}: ${JSON.stringify(drawn(all))}`)
    assert.equal(out.left.length + out.said.filter((one) => one.what === 'undoLeft').length, told)
  })
}
// The same on a slate he has just made: nobody told his page how far it had read that, so his own drawing came back half a second after
// his Undo, as somebody else's (2026-12-31). His first save is the slate's first revision; what comes after it from others is theirs.
const slowFirst = (n) => [s(0, 'ben', 'slow line', { n })]
for (const [name, told, left, start, steps] of [
  ['a drawing', 0, 0, ['ben'], [keeps(), undoes()]],
  ['a drawing, pressed at once', 0, 0, ['ben'], [keeps(), undoes(900)]],
  ['two drawings, both taken back', 0, 0, ['ben'], [keeps(), keeps(), undoes(), undoes()]],
  ['two drawings, one taken back', 0, 3, ['ben'], [keeps(), keeps(), undoes()]],
  ['a drawing, brought back again', 0, 3, ['ben'], [keeps(), undoes(), s(4000, 'ben', 'redo')]],
  ['a drawing, and she has opened it before that', 0, 0, ['ben'], [s(100, 'ana', 'open'), keeps(), undoes()]],
  ['a drawing, and she moves another note', 0, 0, ['ben'], [s(100, 'ana', 'open'), keeps(), moves(2500, 'ana', 300, 'c'), undoes()]],
  ["another agent's comes first: his own goes, that stays", 0, 3, ['ben'], [s(500, 'ben', 'agent draws'), keeps(), undoes()]],
]) test(`a slate made here, ${name}: his Undo takes back what is his`, { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start, steps: [...slowFirst(60), ...steps, ...calm, ...twice(start)] }, { made: true })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) assert.equal(drawn(all).length, left, `${who}: ${JSON.stringify(drawn(all))}`)
  assert.equal(out.left.length + out.said.filter((one) => one.what === 'undoLeft').length, told)
})
// (between his first save and its answer: his page has not read that, so nothing it does may go over it)
for (const lag of [60, 900, 2500]) test(`a slate made here, and an agent writes in it before he has the answer to his first save (line ${lag}): what it wrote stays`, { timeout: 60000, skip: only.length > 0 }, async () => {
  const early = Array.from({ length: 12 }, () => s(lag / 6 + 30, 'ana', 'agent', { n: 2, change: 'text' }))
  const out = await play({ seed: SEED, start: [], steps: [s(1, 'ben', 'open'), s(1, 'ben', 'slow line', { n: lag }), ...early, moves(400, 'ben', 200), s(700, 'ben', 'undo'), ...calm, ...twice(['ben'])] }, { made: true })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) assert.match(all['c text'], /^agent/, `${who}: ${JSON.stringify(all)}`)
  assert.equal(new Set(Object.values(out.ends).map((all) => all['c text'])).size, 1)
})
// ... and what somebody else really did stays, whether his page had heard of it (then the engine says so itself) or not.
for (const [name, told, stays, his, steps] of [
  ['she has written in one of its notes, and he has heard', 0, ['hers'], 100, [keeps(), s(2500, 'ana', 'writes', { id: 'n1', to: 'hers' }), undoes()]],
  ['she has written in one of its notes, and it is on its way', 1, ['hers'], 100, [slow('ben', 900), slow('ana', 900), keeps(), s(4000, 'ana', 'writes', { id: 'n1', to: 'hers' }), undoes(200)]],
  ['she has written in both of its notes', 0, ['hers', 'hers too'], 100, [keeps(), s(2500, 'ana', 'writes', { id: 'n1', to: 'hers' }), s(500, 'ana', 'writes', { id: 'n2', to: 'hers too' }), undoes()]],
  ['it is another agent\'s: his own move before it goes back, the drawing stays whole', 0, ['drawn 0', 'drawn 1', 'n2-n3'], 100, [moves(3000, 'ben', 200), s(2500, 'ben', 'agent draws'), undoes()]],
]) test(`a drawing, and ${name}`, { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start: ['ben', 'ana', 'cy'], steps: [...lines(), ...steps, ...calm, ...twice()] })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) {
    for (const one of stays) assert.ok(drawn(all).includes(one), `${who}: ${one} of ${JSON.stringify(drawn(all))}`)
    assert.equal(Number(String(all['b place']).split(',')[0]), his, who)
  }
  assert.equal(out.left.length + out.said.filter((one) => one.what === 'undoLeft').length, told)
})
// (his page may not show it yet: it is asked about first, or comes while the Undo is drawn)
for (const [lag, after, gap] of [[60, 60, 20], [60, 3000, 100], [600, 700, 700], [600, 3000, 1500], [1500, 3000, 1500]]) test(`an agent changes the words he has just written, ${gap} ms before his Undo (line ${lag}, ${after} ms after them): the agent's stand, and he is told`, { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start: ['ben', 'ana', 'cy'], steps: [...lines(lag), s(3000, 'ben', 'writes', { id: 'c', to: 'his' }), s(after, 'ana', 'agent', { n: 2, change: 'text' }), s(gap, 'ben', 'undo'), ...calm, ...twice()] })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) assert.match(all['c text'], /^agent/, `${who}: ${JSON.stringify(all)}`)
  assert.equal(out.left.length + out.said.length, 1, 'told')
})
for (const after of [700, 3000]) test(`an agent writes in the note he added, just before his Undo of it (${after}): the note stays`, { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start: ['ben', 'ana', 'cy'], steps: [...lines(), s(3000, 'ben', 'adds'), s(after, 'ana', 'agent', { n: 3, change: 'text' }), s(20, 'ben', 'undo'), ...calm, ...twice()] })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) assert.ok(Object.values(all).some((value) => /^agent/.test(value)), `${who}: ${JSON.stringify(all)}`)
})
// (a third page hears of his Undo before it hears of a write on a slow line, and its save may be the first to say that the note is gone)
for (const [lag, cy, gap] of [[60, 600, 100], [60, 900, 600], [150, 900, 300], [60, 1500, 1000], [300, 1500, 1000]]) test(`Ana and Cy each write in a note of his drawing, and he takes it back (lines ${lag} and ${cy}, ${gap} ms after): both notes stay, stored too`, { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start: ['ben', 'ana', 'cy'], steps: [...lines(lag, lag, cy), keeps(), s(12000, 'cy', 'slow line', { n: cy }), s(100, 'ana', 'writes', { id: 'n1', to: 'hers' }), s(100, 'cy', 'writes', { id: 'n2', to: 'cys' }), s(gap, 'ben', 'undo'), ...calm, ...twice()] })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) assert.deepEqual([all['n1 text'], all['n2 text'], all['n1 lines']], ['hers', 'cys', ''], `${who}: ${JSON.stringify(all)}`)
})
test('a note that his Redo brought back goes when somebody deletes it, whoever saves that first', { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start: ['ben', 'ana', 'cy'], steps: [...lines(), keeps(), undoes(), s(3000, 'ben', 'redo'), s(100, 'cy', 'writes', { id: 'n2', to: 'cys' }), s(4000, 'cy', 'slow line', { n: 1500 }), s(1, 'cy', 'deletes', { id: 'n2' }), s(1700, 'ana', 'writes', { id: 'n1', to: 'hers' }), ...calm, ...twice()] })
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  for (const [who, all] of Object.entries(out.ends)) assert.deepEqual([all['n1 text'], all['n2 text']], ['hers', undefined], `${who}: ${JSON.stringify(all)}`)
})
test('a change of a note\'s words he keeps in Ask Slatebox goes back with his Undo', { timeout: 60000, skip: only.length > 0 }, async () => {
  const out = await play({ seed: SEED, start: ['ben', 'ana', 'cy'], steps: [...lines(), s(3000, 'ben', 'agent', { n: 2, change: 'text', own: true }), undoes(), ...calm, ...twice()] })
  for (const [who, all] of Object.entries(out.ends)) assert.ok(!Object.values(all).some((value) => /^agent/.test(value)), `${who}: ${JSON.stringify(all)}`)
  assert.deepEqual([out.broke, out.undrawn, out.left.length || null].filter(Boolean), [])
})

// She types over words of his that never reached her page, and closes it in the same moment: no answer finds her any more. Whatever
// lay between: his words and hers are each on the slate, offered to one of them, or in the versions kept for whoever wrote them.
const back = (gap = 0) => s(5700 - gap, 'ben', 'online')
const BETWEEN = {
  'just after his line is back': (seed) => [[back()], (seed * 37) % 400],
  'just before his line is back': (seed) => [[], 5400 - ((seed * 37) % 400), [back(5460 - ((seed * 37) % 400))]],
  'he closes soon after': (seed) => [[back(), s((seed * 130) % 1000, 'ben', 'closes')], 6000],
  'he is cut off soon after': (seed) => [[back(), s((seed * 130) % 1000, 'ben', 'offline')], 6000],
  'he closes at once, she goes on': (seed) => [[back(), s((seed * 130) % 1000, 'ben', 'closes')], 300],
  'her line is silent': () => [[s(5200, 'ana', 'quiet'), s(500, 'ben', 'online')], 3000, [s(3000, 'ana', 'online')]],
  'her room is away': () => [[s(5200, 'ana', 'room away'), s(500, 'ben', 'online')], 3000, [s(3000, 'ana', 'room back')]],
  'she reloads': (seed) => [[s(5500, 'ana', 'closes'), s(200, 'ben', 'online'), s((seed * 130) % 900, 'ana', 'open')], 3000],
  'long after': () => [[back()], 20000],
}
const fates = new Set()
let plays = 0
for (const [between, of] of Object.entries(BETWEEN)) for (let seed = 1; seed <= (Number(process.env.SEEDS) || 4) && !only.length; seed += 1) {
  test(`types and closes at once, ${between}: no words of either are gone unsaid (${seed})`, { timeout: 120000 }, async () => {
    const [before, first, after = []] = of(seed)
    const steps = [...lines(), s(3000, 'ben', 'quiet'), s(1500, 'ben', 'writes', { id: 'c', to: 'his' }), s(1000, 'ana', 'writes', { id: 'c', to: 'first' }), s(210, 'ana', 'undo'), ...before, s(first, 'ana', 'writes', { id: 'c', to: 'hers' }), s(60, 'ana', 'closes'), ...after]
    const out = await play({ seed, start: ['ben', 'ana', 'cy'], steps }, { diary: true })
    assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
    // (she had read his before she typed)
    const read = out.diary.some(([, what, all]) => what === 'ana writes' && all.some((one) => one.from === 'his' && one.to === 'hers'))
    // (her page may still be drawing his as she wants to type, and is closed before she can)
    const typed = out.diary.some(([, what, all]) => what === 'ana writes' && all.some((one) => one.to === 'hers'))
    if (typed) plays += 1
    for (const [who, text] of [['ben', 'his'], ...(typed ? [['ana', 'hers']] : [])]) {
      const fate = out.ends.store['c text'] === text ? 'on the slate' : out.said.some((one) => one.words.includes(text)) ? 'offered' : out.kept.some((one) => one.user === who && one.texts.includes(text)) ? 'kept' : who === 'ben' && read ? 'read' : null // eslint-disable-line no-nested-ternary
      fates.add(`${who} ${fate}`)
      assert.ok(fate, `${text} is gone (${out.ends.store['c text']}), and nobody was told: ${JSON.stringify([out.said, out.kept])}`)
    }
  })
}
test('... and each of the ways out was one of them', { skip: only.length > 0 }, () => { assert.ok(plays > 30, `she typed in ${plays} of 36`); for (const one of ['ben offered', 'ben kept', 'ana offered', 'ana on the slate']) assert.ok(fates.has(one), `${one}: ${[...fates]}`) })

// Two pages that write in the same note at the same moment each save, and one of them saves once more what every page shows. It ends there.
for (const older of [null, 'ana', 'ben']) for (const gap of [0, 30, 150, 400]) for (const lag of [60, 600]) for (let seed = 1; seed <= 3 && !only.length; seed += 1) {
  test(`two write in one note ${gap} ms apart, ${lag} ms from the server${older ? `, ${older}'s page an older one` : ''}: a few saves, and all the same (${seed})`, { timeout: 120000 }, async () => {
    const steps = [...lines(lag, lag), s(3000, 'ben', 'writes', { id: 'c', to: 'his' }), s(gap, 'ana', 'writes', { id: 'c', to: 'hers' }), s(9000, 'cy', 'look'), s(60000, 'cy', 'look')]
    const out = await play({ seed, start: ['ben', 'ana', 'cy'], steps }, { diary: true, older })
    // (an older page leaves a message it does not know)
    assert.deepEqual([...out.broke ?? [], ...(out.undrawn ?? []).filter((one) => !older || !/unknown type:? onUndoneStays$/i.test(one))], [])
    for (const [who, all] of Object.entries(out.ends)) assert.equal(all['c text'], out.ends.store['c text'], who)
    const saves = out.diary.filter(([, what]) => /^saved for/.test(what))
    const typed = Math.max(...out.diary.filter(([, what]) => / writes$/.test(what)).map(([when]) => when))
    assert.ok(saves.length >= 2 && saves.length <= 5, `${saves.length} saves`)
    assert.deepEqual(saves.filter(([when]) => when > typed + 9000), [], 'nothing is saved after that')
    assert.ok(out.said.length <= 1, 'one question at most')
  })
}
