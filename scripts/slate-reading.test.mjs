// The order a slate is read in, and what each note says (api/common/slate-reading.mjs). Pure, no browser.
import assert from 'node:assert/strict'
import test from 'node:test'
import { holdsNote } from '../web/app/imports/api/common/holds-note.mjs'
import { holdsNote as fromCourses } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { isDecoration } from '../web/app/imports/api/common/mermaid/export.mjs'
import { isStyling, readingOf } from '../web/app/imports/api/common/slate-reading.mjs'

const note = (id, text, x, y, more = {}) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80, ...more }, relationships: { associations: [] } })
/** lines: 'a>b', 'a>b:yes', 'a-b' (no arrowhead), 'a<b' (the arrowhead at a), 'a=b' (one at each end) */
function slate(nodes, lines = [], name = 'A slate') {
  const by = new Map(nodes.map((one) => [one.options.id, one]))
  lines.forEach((line, i) => {
    const [, from, kind, to, label = ''] = /^(\w+)([>\-<=])(\w+)(?::(.*))?$/.exec(line)
    const held = { id: `l${i}`, parentId: from, childId: to, label, showChildArrow: kind === '>' || kind === '=', showParentArrow: kind === '<' || kind === '=' }
    // a line is stored on both its notes
    for (const id of new Set([from, to])) by.get(id)?.relationships.associations.push({ ...held })
  })
  return { options: { name }, nodes }
}
const says = (...args) => readingOf(...args).items.map((item) => item.says)
const ids = (...args) => readingOf(...args).items.map((item) => item.id)

const PURCHASE = () => slate([
  note('archive', 'Archive', 900, 200), note('ask', 'Ask the manager', 600, 320), note('ok', 'Approve', 600, 80),
  note('limit', 'Under the limit?', 300, 200), note('in', 'Request arrives', 0, 200),
], ['in>limit', 'limit>ok:yes', 'limit>ask:no', 'ok>archive', 'ask>archive'])
const FRAMES = () => slate([
  note('b', 'Billing', 0, 0, { width: 400, height: 900 }), note('s', 'Support', 500, 0, { width: 400, height: 900 }),
  note('b1', 'Invoice', 40, 120), note('b2', 'Reminder', 40, 320), note('b3', 'Refund', 40, 520), note('b4', 'Closed', 40, 720),
  note('s1', 'Ticket', 540, 100), note('s2', 'Answer', 540, 300), note('s3', 'Solved', 540, 500),
])
const LOOP = () => slate([note('fix', 'Fix', 600, 0), note('send', 'Send', 0, 0), note('check', 'Check', 300, 0)], ['send>check', 'check>fix', 'fix>send'])
const STICKIES = () => slate([7, 3, 5, 1, 9, 2, 8, 4, 6].map((n) => note(`n${n}`, `Idea ${n}`, ((n - 1) % 3) * 200, Math.floor((n - 1) / 3) * 200)))

test('a purchase with one branch: the yes to its end, and the archive waits for both', () => {
  assert.deepEqual(says(PURCHASE()), [
    'Request arrives, leads to Under the limit?',
    'Under the limit?, leads to Approve (yes) and Ask the manager (no)',
    'Approve, leads to Archive',
    'Ask the manager, leads to Archive',
    'Archive',
  ])
})
test('where lines begin: a step nothing leads to comes before a loop it leads into, and several by where they stand', () => {
  assert.deepEqual(ids(slate([note('c', 'C', 0, 0), note('b', 'B', 300, 0), note('s', 'Start', 600, 0)], ['s>b', 'b>c', 'c>b'])), ['s', 'b', 'c'])
  assert.deepEqual(ids(slate([note('a', 'A', 0, 0), note('b', 'B', 0, 200), note('c', 'C', 0, 400), note('t', 'Together', 300, 200), note('u', 'Under', 300, 400)], ['a>t', 'c>t', 'c>u', 'b>u'])), ['a', 'b', 'c', 't', 'u'])
})
test('two frames side by side: all of one, then all of the other, each a heading', () => {
  const { items } = readingOf(FRAMES())
  assert.deepEqual(items.map(({ words, heading, depth }) => `${depth}${heading ? '#' : ' '}${words}`),
    ['0#Billing', '1 Invoice', '1 Reminder', '1 Refund', '1 Closed', '0#Support', '1 Ticket', '1 Answer', '1 Solved'])
})
test('a loop starts at its first note by position and says where it goes back to', () => {
  assert.deepEqual(says(LOOP()), ['Send, leads to Check', 'Check, leads to Fix', 'Fix, leads back to Send'])
})
test('nine loose sticky notes are read row by row', () => {
  assert.deepEqual(says(STICKIES()), [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `Idea ${n}`))
})
test('a note moved by 3 units changes no order in the four examples', () => {
  for (const make of [PURCHASE, FRAMES, LOOP, STICKIES]) {
    const before = ids(make())
    for (let i = 0; i < before.length; i += 1) for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
      const moved = make(), { options } = moved.nodes[i]
      options.xPos += dx; options.yPos += dy
      assert.deepEqual(ids(moved), before, `${options.text} by ${dx},${dy}`)
    }
  }
})

test('what is on the slate is said first', () => {
  const { title, count } = readingOf({ ...FRAMES(), options: { name: '  Our\n teams ' } })
  assert.deepEqual([title, count], ['Our teams', '7 notes, 2 frames'])
  assert.equal(readingOf(FRAMES(), { boards: new Set(['GONE']) }).count, '7 notes, 2 frames')
  assert.equal(readingOf(slate([note('a', 'One', 0, 0)], [], '')).title, 'Untitled slate')
  assert.equal(readingOf(slate([])).count, 'No notes yet')
  assert.equal(readingOf(undefined).count, 'No notes yet')
  const ink = (id) => note(id, '', 0, 0, { ink: { tool: 'pen', points: [[0, 0], [5, 5]] } })
  const drawn = readingOf(slate([note('a', 'One', 0, 0), ink('p'), ink('q'), ink('r')]))
  assert.deepEqual([drawn.count, drawn.items.length], ['1 note, 3 pen strokes', 1])
})
test('a note says every kind of line at its own end', () => {
  const of = (...lines) => says(slate([note('a', 'A', 0, 0), note('b', 'B', 300, 0)], lines))
  assert.deepEqual(of('a>b'), ['A, leads to B', 'B'])
  assert.deepEqual(of('b<a'), ['A, leads to B', 'B'], 'an arrowhead at the start leads the other way')
  assert.deepEqual(of('a-b'), ['A, joined with B', 'B, joined with A'])
  assert.deepEqual(of('a=b:swap'), ['A, goes both ways with B (swap)', 'B, goes both ways with A (swap)'])
  assert.deepEqual(of('a>b:yes', 'a>b:maybe'), ['A, leads to B (yes, maybe)', 'B'])
  assert.deepEqual(of('a>b', 'a>b'), ['A, leads to B', 'B'])
  assert.deepEqual(of('a>a'), ['A, leads back to itself', 'B'])
})
test('only a loop leads back: a line to a note read earlier leads there', () => {
  const two = FRAMES(), line = { id: 'x', parentId: 's1', childId: 'b2' }
  two.nodes.find(({ options }) => options.id === 's1').relationships.associations.push(line)
  assert.equal(readingOf(two).items.find(({ id }) => id === 's1').says, 'Ticket, leads to Reminder')
})
test('notes in Arabic or Hebrew are read from the right', () => {
  assert.deepEqual(ids(slate([note('l', 'שלוש', 0, 0), note('m', 'שתיים', 300, 0), note('r', 'אחת', 600, 0)])), ['r', 'm', 'l'])
})
test('a line to an open end, or to a note that is not there, is not said', () => {
  const one = slate([note('a', 'A', 0, 0)])
  one.nodes[0].relationships.associations.push({ id: 'x', parentId: 'a', childId: '__free_1', targetPoint: { x: 1, y: 1 } }, { id: 'y', parentId: 'a', childId: 'gone' })
  assert.deepEqual(says(one), ['A'])
})
test('lines without an arrowhead still keep a map together, from its middle out', () => {
  assert.deepEqual(ids(slate([note('l', 'Left', 0, 0), note('mid', 'Middle', 300, 0), note('r', 'Right', 600, 0), note('rr', 'Far', 900, 0)], ['mid-l', 'mid-r', 'r-rr'])), ['mid', 'l', 'r', 'rr'])
})
test('words: the note’s own, on one line; else its photo’s, its name or its page’s; else that it has none', () => {
  const words = (text, more) => readingOf(slate([note('a', text, 0, 0, more)])).items[0].words
  assert.equal(words('  Two\n lines&nbsp;here '), 'Two lines here')
  assert.equal(words('Orders ›'), 'Orders', 'the mark that opens another slate is no word')
  assert.equal(words('', { image: 'x.jpg', photo: { url: 'x.jpg', alt: 'A red door' } }), 'A red door')
  assert.equal(words('', { image: 'y.jpg', photo: { url: 'x.jpg', alt: 'A red door' } }), 'Picture without words', 'an earlier picture’s words are not this one’s')
  assert.equal(words('', { image: 'x.jpg', name: 'Kitchen' }), 'Kitchen')
  assert.equal(words('', { image: 'x.jpg', name: 'a' }), 'Picture without words', 'a name that is only its id')
  assert.equal(words('', { pageName: 'Front' }), 'Front')
  assert.equal(words(''), 'Note without words')
  assert.equal(readingOf(slate([note('a', 'x', 0, 0)]), { names: new Map([['a', 'Refund, card in Doing']]) }).items[0].words, 'Refund, card in Doing', 'what a board calls its card')
})
test('the name of a note that is led to is kept short, and a note with many lines says how many more', () => {
  const long = 'word '.repeat(60)
  const [first] = says(slate([note('a', 'A', 0, 0), note('b', long, 300, 0)], ['a>b']))
  assert.ok(first.length < 90 && first.endsWith('…'), first)
  const many = Array.from({ length: 9 }, (_, i) => note(`k${i}`, `K${i}`, 300, i * 100))
  assert.equal(says(slate([note('a', 'A', 0, 0), ...many], many.map((_, i) => `a>k${i}`)))[0], 'A, leads to K0, K1, K2, K3, K4, and 4 more')
  assert.equal(says(slate([note('a', 'A', 0, 0), ...many.slice(0, 3)], ['a>k0', 'a>k1', 'a>k2']))[0], 'A, leads to K0, K1, and K2')
})

test('a frame in a frame is one deeper, and a line that leaves its frame moves nothing', () => {
  const nodes = [note('out', 'Team', 0, 0, { width: 1000, height: 600 }), note('in', 'Today', 40, 100, { width: 500, height: 400 }), note('a', 'A', 80, 200), note('b', 'B', 700, 200), note('c', 'C', 1200, 0)]
  const shown = (lines) => readingOf(slate(structuredClone(nodes), lines)).items.map(({ id, depth }) => `${depth}${id}`)
  assert.deepEqual(shown([]), ['0out', '1in', '2a', '1b', '0c'])
  assert.deepEqual(shown(['c>a', 'b>a']), ['0out', '1in', '2a', '1b', '0c'])
  assert.deepEqual(shown(['c>out']), ['0c', '0out', '1in', '2a', '1b'], 'a line to the frame itself does')
})
test('an icon on its note is part of it; an empty note in a frame is a note', () => {
  const held = (more) => readingOf(slate([note('a', 'Server', 0, 0, { groupId: 'g' }), note('i', '', 10, 10, { width: 20, height: 20, ...more })])).items.map(({ id, heading }) => id + (heading ? '#' : ''))
  assert.deepEqual(held({ groupId: 'g', svgContent: '<svg/>' }), ['a'])
  assert.deepEqual(held({}), ['a#', 'i'])
  assert.deepEqual(held({ groupId: 'a' }), ['a'], 'grouped with it by its id')
  const on = (more, lines) => ids(slate([note('a', 'Server', 0, 0), note('i', '', 10, 10, { width: 60, height: 40, groupId: 'a' }), ...more, note('z', 'Z', 400, 0)], lines))
  assert.deepEqual(on([], ['i>z']), ['a', 'i', 'z'], 'a line starts at it')
  assert.deepEqual(on([note('w', 'Words on it', 12, 12, { width: 20, height: 10 })], []), ['a', 'w', 'z'], 'something is on it')
  const bar = readingOf(slate([note('a', '', 0, 0), note('i', '', 5, 5, { width: 20, height: 20, groupId: 'a' }), note('t', 'Title', 40, 10, { width: 90, height: 40 })])).items
  assert.deepEqual(bar.map(({ id, depth }) => `${depth}${id}`), ['0t'], 'on a note that has no words itself, too')
})
test('a box without words around one note is how that note looks; around several it is a frame, named by what is in it', () => {
  const box = (id, x, more) => note(id, '', x, 0, { width: 300, height: 400, ...more }), small = (id, text, x, y) => note(id, text, x, y, { width: 100, height: 40 })
  const shown = (nodes, lines) => readingOf(slate(nodes, lines)).items.map(({ depth, heading, says: said }) => `${depth}${heading ? '#' : ' '}${said}`)
  assert.deepEqual(shown([box('f', 0), small('a', 'Alone', 20, 20)]), ['0 Alone'])
  assert.deepEqual(shown([box('f', 0), small('a', 'First', 20, 20), small('b', 'Second', 20, 120)]), ['0#Frame with First and 1 more', '1 First', '1 Second'])
  // the lines of a box around one note are that note's, and order it
  const two = () => [box('f', 400), small('a', 'Alone', 420, 20), box('g', 0), small('b', 'Other', 20, 20)]
  assert.deepEqual(shown(two(), ['f>g:then']), ['0 Alone, leads to Other (then)', '0 Other'])
  assert.deepEqual(shown(two(), ['f>g', 'a>f']), ['0 Alone, leads to Other', '0 Other'], 'and one from the note to its own box is none')
  assert.deepEqual(shown([...two(), small('c', 'And', 420, 120)], ['f>g']), ['0#Frame with Alone and 1 more, leads to Other', '1 Alone', '1 And', '0 Other'])
  // boxes in boxes: the words in the innermost; none at all
  assert.deepEqual(shown([box('f', 0), note('in', '', 10, 10, { width: 200, height: 200 }), small('a', 'A', 20, 20), small('b', 'B', 20, 100), small('c', 'C', 20, 300)]), ['0#Frame with A and 1 more', '1#Frame with A and 1 more', '2 A', '2 B', '1 C'])
  assert.deepEqual(shown([box('f', 0), small('a', '', 20, 20), small('b', '', 20, 120)]), ['0#Frame without words', '1 Note without words', '1 Note without words'])
  assert.equal(shown([box('f', 0), small('a', '', 20, 20), small('b', '', 20, 120), small('c', 'Beside it', 20, 600)])[0], '0#Frame without words', 'words below it are not in it')
  assert.equal(readingOf(slate([box('f', 0), small('a', 'A', 20, 20), small('b', 'B', 20, 120)]), { unseen: new Set(['a']) }).items.map(({ says: said }) => said).join(), 'B', 'nothing says that a second one is there')
})
test('a card or a backdrop of an infographic without words is no heading, and what it holds stays together', () => {
  const card = (id, x) => note(id, '', x, 0, { width: 300, height: 400, sbRole: 'card' })
  const { items, count } = readingOf(slate([
    note('back', '', -50, -50, { width: 900, height: 600, sbRole: 'backdrop' }), card('c1', 0), card('c2', 400),
    note('t2', 'Two', 420, 20), note('t1', 'One', 20, 30), note('w1', 'One says', 20, 200), note('w2', 'Two says', 420, 190),
  ]))
  assert.deepEqual(items.map(({ id, depth }) => `${depth}${id}`), ['0t1', '0w1', '0t2', '0w2'])
  assert.equal(count, '4 notes')
  // a line between notes of two such cards orders the cards: nothing says that there are any
  assert.deepEqual(ids(slate([card('c1', 0), card('c2', 400), note('t1', 'One', 20, 30), note('t2', 'Two', 420, 20)], ['t2>t1'])), ['t2', 't1'])
  // cards that a line joins are there to be led to
  const two = [card('c1', 0), card('c2', 400), note('t1', 'One', 20, 30), note('w1', 'One says', 20, 200), note('t2', 'Two', 420, 20), note('w2', 'Two says', 420, 190)]
  assert.deepEqual(says(slate(two, ['c1>c2'])), ['Frame with One and 1 more, leads to Frame with Two and 1 more', 'One', 'One says', 'Frame with Two and 1 more', 'Two', 'Two says'])
})
test('the notes of a page of a design are on it, and none of them frames another', () => {
  const { items } = readingOf(slate([
    note('p', '', 0, 0, { width: 600, height: 800, sbRole: 'background', pageName: 'Front' }), note('box', 'Open day', 20, 20, { width: 500, height: 300, pageId: 'p' }),
    note('t', 'Saturday', 60, 60, { pageId: 'p' }), note('over', 'Hangs over the edge', 500, 700, { pageId: 'p' }),
  ]))
  assert.deepEqual(items.map(({ id, depth }) => `${depth}${id}`), ['0p', '1box', '1t', '1over'])
  const bare = readingOf(slate([note('p', '', 0, 0, { width: 600, height: 800, sbRole: 'background' }), note('t', 'Saturday', 60, 60, { pageId: 'p' })]))
  assert.deepEqual([bare.count, bare.items[0].words, bare.items[0].heading], ['1 note, 1 page', 'Page without a name', true])
  assert.deepEqual(ids(slate([note('a', 'A', 0, 0, { pageId: 'b' }), note('b', 'B', 0, 200, { pageId: 'a' })])), ['b', 'a'], 'two that name each other as their page')
  assert.deepEqual(ids(slate([note('p', 'Page', 20, 20), note('n', 'Around it', 0, 0, { width: 400, height: 400, pageId: 'p' })])), ['n', 'p'], 'a page inside a note that is on it')
})
test('what a style added, comments and a hidden note are left out; a legend is read', () => {
  const { items } = readingOf(slate([note('a', 'A', 0, 0), note('t', 'A title', 0, -200, { styleRole: 'title' }), note('sb-stage-1-title', 'Stage', 0, -400), note('d', 'Art', 300, 0, { decoration: true }),
    note('c', 'A comment', 0, 300, { isComment: true }), note('l', 'Green is done', 0, 500, { sbRole: 'legend' })]))
  assert.deepEqual(items.map(({ id }) => id), ['a', 'l'])
  // the same rule the Mermaid export has, but for the legend
  for (const options of [{}, { styleRole: 'x' }, { styleRole: '' }, { decoration: true }, { decoration: 'yes' }, { id: 'sb-stage-2-art' }, { id: 'my-sb-stage-' }, { sbRole: 'card' }]) assert.equal(isStyling(options), isDecoration(options), JSON.stringify(options))
})
test('a note this person does not see, and a line that ends on it, never comes out, nor is it counted', () => {
  const secret = PURCHASE(), { items, count } = readingOf(secret, { unseen: new Set(['ok']) })
  assert.ok(!JSON.stringify(items).includes('Approve') && !JSON.stringify(items).includes('yes'))
  assert.equal(items.find(({ id }) => id === 'limit').says, 'Under the limit?, leads to Ask the manager (no)')
  assert.equal(count, '4 notes')
  const many = Array.from({ length: 9 }, (_, i) => note(`k${i}`, `K${i}`, 300, i * 100))
  assert.equal(says(slate([note('a', 'A', 0, 0), ...many], many.map((_, i) => `a>k${i}`)), { unseen: new Set(['k7', 'k8']) })[0], 'A, leads to K0, K1, K2, K3, K4, and 2 more')
  // a frame that is not seen gives its notes up to where it stands, without a word of itself
  assert.deepEqual(readingOf(FRAMES(), { unseen: new Set(['b']) }).items.map(({ id, depth }) => `${depth}${id}`).slice(0, 4), ['0b1', '0b2', '0b3', '0b4'])
})
test('a note others do not see yet says so to whoever may edit', () => {
  assert.equal(says(PURCHASE(), { waiting: new Set(['ok']) })[2], 'Approve, leads to Archive, hidden until its board is answered')
})
test('a board\'s lane is a heading, also without a card, and is counted as a lane', () => {
  const { count, items } = readingOf(slate([note('l', 'Must', 0, 0, { width: 200, height: 400 }), note('c', 'Sign-in', 10, 100), note('m', 'Could', 300, 0, { width: 200, height: 400 })]), { lanes: new Set(['l', 'm']), names: new Map([['m', 'Could, 0 cards']]) })
  assert.deepEqual([count, ...items.map(({ depth, heading, words }) => `${depth}${heading ? '#' : ' '}${words}`)], ['1 note, 2 lanes', '0#Must', '1 Sign-in', '0#Could, 0 cards'])
})
test('what a board puts under a card is read under it, wherever it stands; the card stays a card', () => {
  const three = (under) => { const { count, items } = readingOf(slate([note('b', 'Board', 0, 0, { width: 900, height: 900 }), note('a', 'Growth', 400, 100), note('c', 'Setup', 10, 300), note('d', 'Trust', 600, 300), note('x', 'Free', 0, 2000)]), { under: new Map(under), boards: new Set(['b']) }); return [count, ...items.map(({ depth, heading, words }) => `${depth}${heading ? '#' : ' '}${words}`)] }
  assert.deepEqual(three([['c', 'a'], ['d', 'a']]), ['4 notes, 1 board', '0#Board', '1 Growth', '2 Setup', '2 Trust', '0 Free'])
  // one that is not here changes nothing, and a ring loses nobody
  assert.deepEqual(three([['c', 'gone'], ['gone', 'a']]), ['4 notes, 1 board', '0#Board', '1 Growth', '1 Setup', '1 Trust', '0 Free'])
  assert.deepEqual([three([['a', 'c'], ['c', 'd'], ['d', 'a']]), three([['a', 'a'], ['b', 'a']])].map((all) => all.length), [6, 6])
  const hidden = readingOf(slate([note('a', 'Secret', 0, 0), note('c', 'Setup', 0, 300)]), { under: new Map([['c', 'a']]), unseen: new Set(['a']) })
  assert.ok(!JSON.stringify(hidden).includes('Secret'))
  assert.deepEqual(hidden.items.map(({ depth, words }) => `${depth}${words}`), ['0Setup'])
})
test('the slate itself is left as it is', () => {
  const given = PURCHASE(), before = JSON.stringify(given)
  readingOf(given)
  assert.equal(JSON.stringify(given), before)
})
test('the rule for a frame is one rule', () => assert.equal(fromCourses, holdsNote))

/** Numbers that are the same in every run. */
function chance(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function random(seed, size) {
  const r = chance(seed), upTo = (n) => Math.floor(r() * n), nodes = []
  const fill = (x, y, width, height, deep) => {
    for (let i = 0, many = 1 + upTo(5); i < many && nodes.length < size; i += 1) {
      const id = `n${nodes.length}`, frame = deep < 3 && r() < 0.3, w = frame ? width * 0.6 : 40 + upTo(80), h = frame ? height * 0.6 : 30 + upTo(50)
      const at = [x + 5 + upTo(Math.max(1, width - w - 10)), y + 5 + upTo(Math.max(1, height - h - 10))]
      nodes.push(note(id, r() < 0.1 ? '' : `Note ${id}`, ...at, { width: w, height: h }))
      if (frame) fill(...at, w, h, deep + 1)
    }
  }
  while (nodes.length < size) fill(upTo(3000), upTo(3000), 900, 700, 0)
  // (a box without words around others has rules of its own, above)
  const boxOf = ({ options: o }) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height }), boxes = nodes.map(boxOf)
  nodes.forEach((one, i) => { if (!one.options.text && boxes.some((box) => holdsNote(boxes[i], box))) one.options.text = 'Holds others' })
  const lines = Array.from({ length: upTo(size * 1.5) }, () => `n${upTo(size)}${'>>>><-='[upTo(7)]}n${upTo(size)}`)
  return { nodes, lines }
}
/** Which notes can be got to from which, along the arrows and the lines without any, between notes that stand side by side in the same frame. */
function reach(next, from) { const seen = new Set(), go = [from]; while (go.length) for (const to of next.get(go.pop()) ?? []) if (!seen.has(to)) { seen.add(to); go.push(to) } return seen }

test('200 random slates: every note once, a frame just before what it holds, and no step before what leads to it', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const { nodes, lines } = random(seed, 5 + (seed % 40)), { items } = readingOf(slate(nodes, lines))
    assert.deepEqual(items.map(({ id }) => id).sort(), nodes.map(({ options }) => options.id).sort(), `slate ${seed}`)
    const at = new Map(items.map(({ id }, i) => [id, i])), holder = new Map(), open = []
    for (const { id, depth } of items) { open.length = depth; holder.set(id, open.at(-1) ?? null); open.push(id) }
    const box = new Map(nodes.map(({ options: o }) => [o.id, { x: o.xPos, y: o.yPos, width: o.width, height: o.height }]))
    for (const [id, frame] of holder) {
      const holds = [...box].filter(([, one]) => holdsNote(one, box.get(id))).sort(([, a], [, b]) => a.width * a.height - b.width * b.height)
      assert.equal(frame, holds[0]?.[0] ?? null, `slate ${seed}: the smallest frame around ${id}`)
    }
    const next = new Map()
    const beside = lines.map((line) => /^(n\d+)(.)(n\d+)$/.exec(line)).filter(([, a, , b]) => a !== b && holder.get(a) === holder.get(b)).map(([, a, kind, b]) => (kind === '<' ? [b, a, '>'] : [a, b, kind]))
    for (const [a, b] of beside) next.set(a, [...(next.get(a) ?? []), b])
    for (const [a, b, kind] of beside) if (kind === '>' && !reach(next, b).has(a)) assert.ok(at.get(a) < at.get(b), `slate ${seed}: ${a} leads to ${b}`)
  }
})
test('200 random slates with boxes and cards without words: every note with words once, nothing twice', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const { nodes, lines } = random(seed, 5 + (seed % 40)), r = chance(seed + 1000)
    for (const { options } of nodes) { if (r() < 0.4) options.text = ''; if (r() < 0.2) options.sbRole = 'card'; if (r() < 0.2) options.groupId = `n${Math.floor(r() * nodes.length)}` }
    const all = ids(slate(nodes, lines)), worded = nodes.filter(({ options }) => options.text).map(({ options }) => options.id)
    assert.equal(new Set(all).size, all.length, `slate ${seed}`)
    assert.deepEqual(worded.filter((id) => !all.includes(id)), [], `slate ${seed}`)
  }
})
test('a card without words above larger ones, as a board may put them: a line to it is read', () => {
  const made = slate([note('s', 'Start', 0, 400), note('small', '', 0, 0, { width: 60, height: 40 }), note('mid', '', 200, 0, { width: 100, height: 60 }), note('a', 'One', 400, 0, { width: 300, height: 200 }), note('b', 'Two', 800, 0, { width: 300, height: 200 })], ['s>small'])
  assert.deepEqual(says(made, { under: new Map([['mid', 'small'], ['a', 'mid'], ['b', 'mid']]) }).sort(), ['Note without words', 'One', 'Start, leads to Note without words', 'Two'])
})
test('300 random slates: with notes this person does not see, the list is to the letter that of a slate that never had them', () => {
  let held = 0
  for (let seed = 1; seed <= 300; seed += 1) {
    const size = 5 + (seed % 40), { nodes, lines } = random(seed, size), r = chance(seed + 2000), some = (p) => new Set(nodes.filter(() => r() < p).map(({ options }) => options.id)), any = () => `n${Math.floor(r() * size)}`
    for (const { options } of nodes) {
      if (r() < 0.2) options.text = ''
      if (r() < 0.1) options.sbRole = 'card'
      if (r() < 0.2) options.groupId = any()
      if (r() < 0.1) options.pageId = any()
      if (r() < 0.1) options.ink = { tool: 'pen', points: [[0, 0], [5, 5]] }
    }
    const unseen = some(0.3), names = new Map([...some(0.2)].map((id) => [id, `The board's ${id}`])), how = { names, lanes: some(0.1), boards: some(0.05), waiting: some(0.1), under: new Map([...some(0.3)].map((id) => [id, any()])) }
    const all = slate(nodes, lines), left = { ...all, nodes: all.nodes.filter(({ options }) => !unseen.has(options.id))
      .map((one) => ({ ...one, relationships: { associations: one.relationships.associations.filter((line) => ![line.parentId, line.childId].some((id) => unseen.has(id))) } })) }
    const without = new Map([...how.under].filter((pair) => !pair.some((id) => unseen.has(id))))
    assert.deepEqual(readingOf(all, { ...how, unseen }), readingOf(left, { ...how, under: without }), `slate ${seed}`)
    held += unseen.size
  }
  assert.ok(held > 1000, `${held} notes were hidden`)
})
test('a long chain and 1,000 notes are read in good time', () => {
  const chain = Array.from({ length: 5000 }, (_, i) => note(`n${i}`, `Step ${i}`, (i % 50) * 200, Math.floor(i / 50) * 120))
  assert.equal(readingOf(slate(chain, chain.slice(1).map((_, i) => `n${i}>n${i + 1}`))).items.length, 5000)
  const { nodes, lines } = random(7, 1000), given = slate(nodes, lines), began = performance.now()
  readingOf(given)
  const took = performance.now() - began
  console.log(`1,000 notes: ${took.toFixed(0)} ms`)
  assert.ok(took < 1500, `${took} ms`)
})
