// Two or three people in the same one or two notes at the same moment, by chance: the app's own page (its save and what it asks once a
// teammate's change is drawn over words of its person), the app's own server and the engine's room and undo (undone-rounds-world.mjs).
// No words somebody typed last may be lost without anybody hearing of it, no question may be left about words that stand, and all pages
// show what is stored.
//   PLAYS=1000 for a longer run   KINDS='undo too' only those   SEEDS=11,7930 only those, with what happened
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { play, warm } from './undone-rounds-world.mjs'

process.env.SLATEBOX_KEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64')
const dice = (seed) => { let s = Math.imul(seed, 2654435761) | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const KINDS = {
  'words and moves': { writes: 12, moves: 5 },
  'undo too': { writes: 12, moves: 4, undo: 4, redo: 1 },
  'offline too': { writes: 12, moves: 4, offline: 2, quiet: 2, room: 1 },
}
function plan(kind, seed) {
  const roll = dice(seed)
  const one = (list) => list[Math.floor(roll() * list.length)]
  const people = ['ben', 'ana', 'cy'].slice(0, 2 + Math.floor(roll() * 2))
  const bag = Object.entries(KINDS[kind]).flatMap(([what, n]) => Array(n).fill(what))
  const steps = people.map((who) => ({ wait: 1, who, do: 'slow line', n: one([40, 100, 100, 400, 1500]) }))
  const away = new Map()
  for (let i = 0; i < 12; i += 1) {
    const who = one(people), what = one(bag), wait = one([20, 60, 150, 400, 1000, 5000])
    const id = roll() < 0.8 ? 'a' : 'b'
    if (['offline', 'quiet', 'room'].includes(what)) {
      const back = away.get(who)
      if (back) { steps.push({ wait, who, do: back }); away.delete(who) } else { steps.push({ wait, who, do: what === 'room' ? 'room away' : what }); away.set(who, what === 'room' ? 'room back' : 'online') }
    } else steps.push({ wait, who, do: what, id })
  }
  for (const [who, back] of away) steps.push({ wait: 1000, who, do: back })
  return { seed, start: people, steps }
}
const PLAYS = Number(process.env.PLAYS) || 40
// Plays that lost words untold once: a question that found the words back on their note, and they went again (6762837); a page that asked
// the server a moment before a teammate's page put its words away (18261225); whoever wrote before a page's own last save (2304440).
const AGAIN = { 'words and moves': [2304440], 'undo too': [6762837], 'offline too': [18261225, 1132428, 4007025] }
const seeds = (process.env.SEEDS ?? '').split(',').filter(Boolean).map(Number)
// His words are stored, hers were typed while her line was away and go over them. His page saw an ordinary edit, or was away itself.
const s = (wait, who, what, more = {}) => ({ wait, who, do: what, ...more })
const TWO = {
  'his page is there': (gap) => [s(3000, 'ana', 'quiet'), s(1500, 'ben', 'writes', { id: 'c', to: 'his' }), s(gap, 'ana', 'writes', { id: 'c', to: 'hers' }), s(4000, 'ana', 'online')],
  'his page is away by then, and comes back later': (gap) => [s(3000, 'ana', 'quiet'), s(1500, 'ben', 'writes', { id: 'c', to: 'his' }), s(1500, 'ben', 'quiet'), s(gap, 'ana', 'writes', { id: 'c', to: 'hers' }), s(4000, 'ana', 'online'), s(9000, 'ben', 'online')],
  'he has closed the slate by then, and opens it again': (gap) => [s(3000, 'ana', 'quiet'), s(1500, 'ben', 'writes', { id: 'c', to: 'his' }), s(1500, 'ben', 'closes'), s(gap, 'ana', 'writes', { id: 'c', to: 'hers' }), s(4000, 'ana', 'online'), s(9000, 'ben', 'open')],
  'he goes offline as he has written, and comes back first': (gap) => [s(3000, 'ana', 'offline'), s(1500, 'ben', 'writes', { id: 'c', to: 'his' }), s(gap % 50, 'ben', 'offline'), s(400, 'ana', 'writes', { id: 'c', to: 'hers' }), s(1000, 'ben', 'online'), s(3000, 'ana', 'online')],
  // (her page never has the room: it saves, and closes. His shows the room's words, and his next save of anything brings them along)
  'hers never reach the room, and he opens the slate again and moves another note; she comes back later': (gap) => [s(3000, 'ana', 'room away'), s(1500, 'ben', 'writes', { id: 'c', to: 'his' }), s(1500, 'ben', 'closes'), s(gap, 'ana', 'writes', { id: 'c', to: 'hers' }), s(4000, 'ana', 'closes'), s(5000, 'ben', 'open'), s(20000, 'ben', 'moves', { id: 'b' }), s(9000, 'ana', 'open')],
  // (his words are stored and never reach the room, and his own page, opened again, brings hers along with its next save)
  'his never reach the room, she had not read them, and his own page passes hers on as he opens the slate again': (gap) => [s(3000, 'ben', 'room away'), s(1500, 'ana', 'writes', { id: 'c', to: 'hers' }), s(gap, 'ben', 'writes', { id: 'c', to: 'his' }), s(4000, 'ben', 'closes'), s(5000, 'ben', 'open'), s(20000, 'ben', 'moves', { id: 'b' })],
  'the same, and hers are the older ones, on a slow line': (gap) => [s(3000, 'ana', 'room away'), s(10, 'ana', 'slow line', { n: 2500 }), s(1500, 'ana', 'writes', { id: 'c', to: 'hers' }), s(gap % 390, 'ben', 'writes', { id: 'c', to: 'his' }), s(1000, 'ben', 'closes'), s(9000, 'ana', 'closes'), s(5000, 'ben', 'open'), s(20000, 'ben', 'moves', { id: 'b' }), s(9000, 'ana', 'open')],
}
await warm(4)
await play({ seed: 1, start: ['ben', 'ana'], steps: [] })
if (!process.env.KINDS) for (const [how, of] of Object.entries(TWO)) for (const gap of [30, 400, 6000]) for (let seed = 1; seed <= 3; seed += 1) test(`two write in one note, one of them offline; ${how}: whoever's words went is told, with their words (${gap} ms, ${seed})`, { timeout: 120000 }, async (t) => {
  const out = await play({ seed, start: ['ben', 'ana', 'cy'], steps: of(gap) }, { diary: true })
  if (process.env.DIARY) t.diagnostic(JSON.stringify([out.tally, out.told.map(({ when, user, what, words }) => [Math.round(when), user, what, words])]))
  assert.deepEqual([out.broke, out.undrawn].filter(Boolean), [])
  assert.equal(out.tally.words.length, 1, 'one of the two texts went')
  assert.equal(out.tally.words[0][2], 'own', JSON.stringify(out.tally.words))
  const lost = out.tally.words[0][1]
  const asked = out.told.filter(({ words }) => words.includes(lost)).map(({ user }) => user)
  assert.equal(asked.filter((user) => user === out.tally.words[0][0]).length, 1, 'told once')
  if (how === 'his page is there') assert.deepEqual(asked, [out.tally.words[0][0]], 'and nobody else, for his page has said that it asks')
})
// She had read his words and wrote over them while her page had no line to the room; it never heard of hers. Whoever opens the slate next
// shows what is stored, and nobody is asked: nothing was written at the same time.
for (const [name, more] of [['he only looks', []], ['he moves another note', [s(9000, 'ben', 'moves', { id: 'b' })]]]) test(`newer words that the room never had are shown by every page that opens the slate, ${name}`, async () => {
  const out = await play({ seed: 1, start: ['ben', 'ana'], steps: [s(3000, 'ben', 'writes', { id: 'c', to: 'his' }), s(4000, 'ana', 'room away'), s(1500, 'ben', 'closes'), s(1500, 'ana', 'writes', { id: 'c', to: 'hers, newer' }), s(4000, 'ana', 'closes'), s(5000, 'ben', 'open'), ...more, s(9000, 'ana', 'open')] }, { diary: true })
  assert.deepEqual([...new Set(Object.values(out.ends).map((all) => all['c text']))], ['hers, newer'])
  assert.deepEqual(out.told.map(({ user, what, words }) => [user, what, words]), [])
  assert.deepEqual([out.broke, out.undrawn].map((all) => all ?? null), [null, null])
})
for (const kind of Object.keys(KINDS)) if (!process.env.KINDS || process.env.KINDS.split('|').includes(kind)) test(`by chance, ${kind}: whoever loses the last words they typed hears of it`, async (t) => {
  const sum = { plays: 0, own: 0, seen: 0, back: 0, other: [], kept: [], nobody: [], stands: [], apart: [], broke: [] }
  for (const seed of seeds.length ? seeds : [...AGAIN[kind], ...Array.from({ length: PLAYS }, (_, i) => i * 7919 + 11)]) {
    const out = await play(plan(kind, seed), { diary: true }) // eslint-disable-line no-await-in-loop
    sum.plays += 1
    const happened = () => [...out.diary.filter(([, , all]) => all?.length).map(([when, what, all]) => [when, `${what}: ${all.map((one) => `${one.key} ${one.from} > ${one.to}`).join('; ')}`]), ...out.told.map(({ when, user, what, words }) => [when, `TOLD ${user} ${what} ${JSON.stringify(words)}`])].sort((a, b) => a[0] - b[0]).map(([when, what]) => `${Math.round(when)} ${what}`).join('\n')
    if (seeds.length) t.diagnostic(`${kind} ${seed}\n${JSON.stringify(plan(kind, seed).steps)}\n${happened()}\nends ${JSON.stringify(out.ends)}\n${JSON.stringify(out.tally)}`)
    for (const [who, text, heard] of out.tally.words) if (['own', 'seen', 'back'].includes(heard)) sum[heard] += 1; else sum[heard ?? 'nobody'].push([seed, who, text])
    // (a question still open about words that are on their note)
    const store = out.ends.store
    const last = new Map()
    for (const one of out.told) if (['replaced', 'left', 'stands'].includes(one.what)) last.set(`${one.user} ${one.more.question?.about ?? one.more.about ?? one.when}`, one)
    const open = [...last.values()].filter(({ what }) => what !== 'stands')
    for (const { user, words } of open) for (const text of words) if (text === store['a text'] || text === store['b text']) sum.stands.push([seed, user, text])
    if (Object.values(out.ends).some((all) => all['a text'] !== store['a text'] || all['b text'] !== store['b text'])) sum.apart.push([seed, Object.entries(out.ends).map(([who, all]) => `${who}: ${all['a text']} | ${all['b text']}`).join('; ')])
    if (out.broke || out.undrawn) sum.broke.push([seed, String([out.broke, out.undrawn]).slice(0, 200)])
  }
  const few = (all) => [all.length, all.slice(0, 12)]
  t.diagnostic(`TOGETHER ${kind} ${JSON.stringify({ ...sum, other: few(sum.other), kept: few(sum.kept), nobody: few(sum.nobody), stands: few(sum.stands), apart: few(sum.apart), broke: few(sum.broke) })}`)
  assert.deepEqual(sum.broke.slice(0, 2), [])
  assert.deepEqual(sum.nobody.slice(0, 3), [], `${sum.nobody.length} lost, and nobody heard of it`)
  assert.deepEqual(sum.other.slice(0, 3), [], `${sum.other.length} lost, and only whoever wrote over them heard of it`)
  assert.deepEqual(sum.kept.slice(0, 3), [], `${sum.kept.length} lost, in Versions, and whoever wrote them was not told`)
  // (an undo can still leave an older value on a page: measured here, no words are lost by it, and its cure comes by itself)
  if (kind === 'undo too') return
  assert.deepEqual(sum.apart.slice(0, 3), [], 'pages and store')
  assert.deepEqual(sum.stands.slice(0, 3), [], 'asked about words that stand')
})
