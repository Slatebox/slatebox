// A diagram carried in a link (/draw): what the page reads from a fragment anyone can write, and the slate it draws.
// web/app/imports/api/common/draw-link/{read,diagram,look,slate,marks}.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { test } from 'node:test'
import { checkDraw, DRAW_LIMITS, DrawLinkError, readDrawLink } from '../web/app/imports/api/common/draw-link/read.mjs'
import { readDiagram } from '../web/app/imports/api/common/draw-link/diagram.mjs'
import { drawKey, slateOfDraw } from '../web/app/imports/api/common/draw-link/slate.mjs'
import { markNamed } from '../web/app/imports/api/common/draw-link/look.mjs'
import { MARKS } from '../web/app/imports/api/common/draw-link/marks.mjs'
import { ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { marksSource } from './draw-link-marks.mjs'

const pack = (value, version = 1) => `#d=${version}.${deflateRawSync(Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))).toString('base64url')}`
const refused = async (hash, code, words) => {
  await assert.rejects(readDrawLink(hash), (error) => {
    assert.ok(error instanceof DrawLinkError, `${error?.stack}`)
    assert.equal(error.code, code)
    if (words) assert.match(error.message, words)
    return true
  })
}
const FLOW = 'flowchart LR\n  a[One] --> b[Two]'
const text = (slate) => slate.nodes.map((n) => n.options.text).filter(Boolean)
const note = (slate, words) => slate.nodes.find((n) => `${n.options.text}`.startsWith(words))?.options
const draws = (mermaid, title = '') => slateOfDraw({ mermaid, title })

test('a packed link and a hand-written one both give the diagram', async () => {
  assert.deepEqual(await readDrawLink(pack({ mermaid: FLOW, title: 'Two steps' })), { mermaid: FLOW, title: 'Two steps' })
  assert.deepEqual(await readDrawLink(pack({ mermaid: FLOW })), { mermaid: FLOW, title: '' })
  assert.deepEqual(await readDrawLink(`#mermaid=${encodeURIComponent('flowchart LR\n a[1 + 1] --> b[é 漢字]')}`), { mermaid: 'flowchart LR\n a[1 + 1] --> b[é 漢字]', title: '' })
})

test('an empty, cut, changed or made-up fragment is refused in plain words', async () => {
  await refused('', 'empty')
  await refused('#', 'empty')
  await refused(pack({ mermaid: '  \n ' }), 'empty')
  await refused('#top', 'broken')
  await refused('#d=1.', 'broken')
  await refused('#d=1.!!!', 'broken', /incomplete or was changed/)
  await refused('#mermaid=%E0%A4%A', 'broken')
  const whole = pack({ mermaid: FLOW, title: 'Two steps' })
  for (let cut = 8; cut < whole.length; cut += 1) await refused(whole.slice(0, cut), 'broken')
  await refused(pack('{"mermaid":'), 'broken')
  await refused(`#d=1.${deflateRawSync(Buffer.from([0x22, 0xff, 0xfe, 0x22])).toString('base64url')}`, 'broken')
  await refused(pack({ mermaid: FLOW }, 2), 'version', /newer Slatebox/)
})

test('only the two fields, and only text in them', async () => {
  for (const value of [[], null, 'x', 7, { title: 'x' }, { mermaid: 7 }, { mermaid: [FLOW] }, { mermaid: FLOW, title: {} }, { mermaid: FLOW, nodes: [] }, { mermaid: FLOW, origin: 'https://evil.example' }]) {
    await refused(pack(JSON.stringify(value)), 'broken')
  }
  await refused(pack(`{"mermaid":${JSON.stringify(FLOW)},"__proto__":{"admin":true}}`), 'broken')
  assert.equal({}.admin, undefined)
  // a null byte, a right-to-left override and a zero-width space hide what a label says
  for (const hidden of ['\u0000', '\u202e', '\u200b', '\u0007']) {
    await refused(pack({ mermaid: `flowchart LR\n a[x${hidden}y]` }), 'broken')
    await refused(pack({ mermaid: FLOW, title: `x${hidden}` }), 'broken')
  }
})

test('size is bounded before it is read, and while it unpacks', async () => {
  await refused(`#d=1.${'A'.repeat(DRAW_LIMITS.fragment)}`, 'too-big')
  await refused(`#mermaid=${'a'.repeat(DRAW_LIMITS.fragment)}`, 'too-big')
  // a 40 MB diagram packed into under 60,000 characters: stopped while unpacking, so it costs no more than the limit
  const bomb = pack(`{"mermaid":"${' '.repeat(40_000_000)}"}`)
  assert.ok(bomb.length < DRAW_LIMITS.fragment, `${bomb.length}`)
  let unpacked = 0
  const real = globalThis.DecompressionStream
  globalThis.DecompressionStream = class {
    constructor(format) {
      const inner = new real(format)
      this.writable = inner.writable
      this.readable = inner.readable.pipeThrough(new TransformStream({ transform(chunk, to) { unpacked += chunk.length; to.enqueue(chunk) } }))
    }
  }
  try { await refused(bomb, 'too-big') } finally { globalThis.DecompressionStream = real }
  assert.ok(unpacked < DRAW_LIMITS.bytes * 3, `unpacked ${unpacked} bytes of a bomb`)
  assert.throws(() => checkDraw({ mermaid: 'x'.repeat(DRAW_LIMITS.text + 1) }), { code: 'too-big' })
  assert.throws(() => checkDraw({ mermaid: FLOW, title: 'x'.repeat(DRAW_LIMITS.title + 1) }), { code: 'too-big' })
})

test('a diagram that would draw too much is refused quickly, and a full one draws in time', () => {
  const many = (n, rest = '') => `flowchart LR\n${Array.from({ length: n }, (_, i) => `n${i}[Part ${i}]:::api`).join('\n')}\n${rest}`
  assert.throws(() => draws(many(DRAW_LIMITS.notes + 1)), { code: 'too-big' })
  const every = (name) => Array.from({ length: 2000 }, (_, i) => name + i).join(' & ')
  const began = performance.now()
  assert.throws(() => draws(`flowchart LR\n${every('a')} --> ${every('b')}`), DrawLinkError)
  const full = draws(many(DRAW_LIMITS.notes, Array.from({ length: DRAW_LIMITS.lines }, (_, i) => `n${(i * 7) % 300} --> n${(i * 13 + 1) % 300}`).join('\n')))
  assert.equal(full.nodes.length, DRAW_LIMITS.notes * 2, 'each note and its icon')
  assert.ok(performance.now() - began < 5000)
})

test('no link, script or markup comes through: words stay words', () => {
  const slate = draws(`flowchart LR
  a["<img src=x onerror=alert(1)>"]:::api --> b["<script>alert(1)</script>"]
  click a "https://evil.example" _blank
  click b "javascript:alert(1)"`)
  const stored = JSON.stringify(slate)
  assert.doesNotMatch(stored, /evil\.example|javascript:/)
  for (const { options } of slate.nodes) {
    assert.ok(!options.link?.show && !options.link?.data, 'no note carries a link')
    if (options.image) assert.match(options.image, /^\/sbimages\/icons\//)
  }
  assert.doesNotMatch(JSON.stringify(draws('C4Context\n  Person(a, "Ann", "x", $link="https://evil.example")')), /evil\.example/)
})

test('a role picks the shape, the colors and the icon; the diagram\'s own classDef wins', () => {
  const slate = draws('flowchart LR\n  u[Shoppers]:::actor --> api[Orders API]:::api --> db[(Orders)]')
  assert.equal(note(slate, 'Shoppers').borderColor, ROLE_LOOKS.actor.colors.borderColor)
  assert.equal(note(slate, 'Orders API').backgroundColor, ROLE_LOOKS.api.colors.backgroundColor)
  assert.equal(note(slate, 'Orders').backgroundColor, ROLE_LOOKS.api.colors.backgroundColor)
  const icons = slate.nodes.filter((n) => n.options.id.endsWith('-icon'))
  assert.equal(icons.length, 3, 'a cylinder is a database with no role named')
  for (const icon of icons) {
    const on = slate.nodes.find((n) => n.options.id === icon.options.groupId).options
    assert.equal(on.groupId, icon.options.groupId, 'the two move as one')
    assert.ok(icon.options.xPos >= on.xPos && icon.options.xPos + icon.options.width <= on.xPos + on.width, 'inside its note')
    assert.ok(icon.options.yPos >= on.yPos && icon.options.yPos + icon.options.height <= on.yPos + on.height)
  }
  const own = draws('flowchart LR\n  classDef database fill:#ff0000\n  a[Mine]:::database')
  assert.equal(note(own, 'Mine').backgroundColor, '#ff0000')
  assert.equal(own.nodes.length, 1, 'a class the diagram defines is its own, not a role')
})

test('a box that names a product or a cloud service shows its mark; other words do not', () => {
  assert.equal(markNamed('Stripe webhooks'), 'stripe')
  assert.equal(markNamed('GitHub Actions'), 'githubactions')
  assert.equal(markNamed('Pinstripe'), null)
  assert.equal(markNamed('constructor'), null)
  const slate = draws('flowchart LR\n  a[Stripe] --> b[Amazon S3] --> c{Is Stripe up?}')
  assert.equal(slate.nodes.find((n) => n.options.backgroundColor === MARKS.stripe.color)?.options.groupId, note(slate, 'Stripe').id)
  assert.ok(slate.nodes.some((n) => /^\/sbimages\/icons\/aws-icons\//.test(n.options.image ?? '')))
  assert.ok(text(slate).some((words) => words.startsWith('Icon credits')), 'the AWS icons ask for their credit')
  assert.equal(slate.nodes.filter((n) => n.options.id.endsWith('-icon')).length, 2, 'a question stays a question')
  assert.equal(readFileSync(new URL('../web/app/imports/api/common/draw-link/marks.mjs', import.meta.url), 'utf8'), marksSource(), 'run node scripts/draw-link-marks.mjs')
})

test('no diagram is left as plain boxes: steps, questions, ends and ideas are told apart', () => {
  const flow = draws('flowchart TD\n  a([Start]) --> b{Ready?} --> c[Go] --> d([End])')
  const fills = flow.nodes.map((n) => n.options.backgroundColor)
  assert.equal(new Set(fills).size, 4)
  const mind = draws('mindmap\n  root((Plan))\n    One\n      Deep\n    Two')
  assert.equal(new Set(mind.nodes.map((n) => n.options.backgroundColor)).size, 4)
  assert.equal(mind.options.name, 'Plan')
})

test('every kind a link draws, and a plain no to the ones it does not', () => {
  for (const mermaid of [
    FLOW, 'mindmap\n  a\n    b', 'gantt\n  dateFormat YYYY-MM-DD\n  section S\n  A :a, 2026-01-01, 3d', 'classDiagram\n  A <|-- B',
    'stateDiagram-v2\n  [*] --> A', 'erDiagram\n  A ||--o{ B : has', 'C4Context\n  Person(a, "Ann")', 'architecture-beta\n  service a(database)[A]',
  ]) assert.ok(draws(mermaid).nodes.length > 0, mermaid)
  for (const mermaid of ['kanban\n  Todo\n    [x]', 'quadrantChart\n  A: [0.3, 0.6]']) assert.throws(() => draws(mermaid), { code: 'kind' })
  assert.throws(() => draws('sequenceDiagram\n  A->>B: hi'), { code: 'diagram', message: /sequence/ })
  assert.throws(() => draws('flowchart LR\n  a[['), { code: 'diagram', message: /Line 2/ })
})

test('the same link is the same slate: one drawing, one short name', () => {
  const draw = { mermaid: FLOW, title: 'T' }
  assert.deepEqual(slateOfDraw(draw), slateOfDraw(draw))
  assert.equal(drawKey(draw), drawKey({ title: 'T', mermaid: FLOW }))
  assert.notEqual(drawKey(draw), drawKey({ ...draw, title: 'U' }))
  assert.match(drawKey(draw), /^[0-9a-f]{24}$/)
  assert.equal(readDiagram({ mermaid: FLOW, title: '  A \n B ' }).name, 'A B')
})

test('the page sends nothing until the diagram is kept, and the server takes only its text', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/DrawLink.jsx', import.meta.url), 'utf8')
  assert.equal(page.match(/callAsync\(/g).length, 1)
  assert.match(page, /callAsync\(CONSTANTS\.methods\.drawLink\.keep, read\.draw\)/)
  const method = readFileSync(new URL('../web/app/server/methods/draw-link.js', import.meta.url), 'utf8')
  assert.match(method, /check\(draw, \{ mermaid: text\(DRAW_LIMITS\.text\), title: text\(DRAW_LIMITS\.title\) \}\)/)
  assert.match(method, /slateOfDraw\(draw\)/)
  assert.equal(method.match(/DDPRateLimiter\.addRule/g).length, 3)
})

const box = (slate, words) => { const o = note(slate, words); return { x: +o.xPos, y: +o.yPos, width: +o.width, height: +o.height } }

test('a system is laid out close together in layers, its groups around their own parts', () => {
  const shop = draws(`flowchart LR
  shopper[Shoppers]:::actor --> web[Storefront]:::web-app
  subgraph backend[Backend]
    api[Orders API]:::api
    queue[Order queue]:::queue
    worker[Invoice worker]:::worker
    cache[(Cache<br/>Redis)]:::cache
  end
  web --> api
  api --> cache
  api -->|order placed| queue --> worker
  api -->|charge| pay[Stripe]:::external
  api --> db[(Postgres)]:::database
  worker --> db
  web -.-> logs[Datadog]:::observability
  api -.-> logs
  worker -.-> logs`)
  const at = ['Shoppers', 'Storefront', 'Orders API', 'Order queue', 'Invoice worker'].map((name) => box(shop, name))
  for (let i = 1; i < at.length; i += 1) assert.ok(at[i].x > at[i - 1].x + at[i - 1].width, 'each step starts right of the one before it')
  const all = shop.nodes.map((n) => n.options).filter((o) => o.id !== 'vendor-icon-credits')
  const span = (at, size) => Math.max(...all.map((o) => +o[at] + +o[size])) - Math.min(...all.map((o) => +o[at]))
  assert.ok(span('xPos', 'width') * span('yPos', 'height') < 2400 * 800, `${span('xPos', 'width')} by ${span('yPos', 'height')}: too spread out to read`)
  const lines = shop.nodes.flatMap((n) => n.relationships.associations)
  assert.ok(lines.length >= 10 && lines.every((line) => line.lineType === 'orthogonal'), 'square lines, which go around the boxes')
  const frame = box(shop, 'Backend')
  const inside = (b) => b.x >= frame.x && b.y >= frame.y && b.x + b.width <= frame.x + frame.width && b.y + b.height <= frame.y + frame.height
  for (const name of ['Orders API', 'Order queue', 'Invoice worker', 'Cache']) assert.ok(inside(box(shop, name)), `${name} is in its group`)
  for (const name of ['Shoppers', 'Storefront', 'Stripe', 'Postgres', 'Datadog']) assert.ok(!inside(box(shop, name)), `${name} is not`)
})

test('an icon sits under the lid of a drum or a window, and no shape rules a line through the words', () => {
  const slate = draws('flowchart LR\n  a[(Orders)]:::database --> b[App server]:::server\n  b --> c[Card payments]:::billing\n  c --> d[Dashboard]:::web-app')
  const db = note(slate, 'Orders')
  const icon = slate.nodes.find((n) => n.options.id === `${db.id}-icon`).options
  assert.ok(+icon.yPos > +db.yPos + 0.25 * +db.height, 'below the lid')
  assert.ok(+db.height >= 160, `${db.height} tall: room for the lid, the icon and the words`)
  for (const words of ['App server', 'Card payments']) assert.equal(note(slate, words).vectorPath, 'roundedrectangle', words)
})

test('a table is a blue card with its name in bold, not a plain box', () => {
  const book = note(draws('erDiagram\n  BOOK {\n    int id PK\n  }\n  BOOK ||--o{ COPY : has'), 'BOOK')
  assert.equal(book.backgroundColor, '#eef4fe')
  assert.equal(book.textLines[0].weight, 'bold')
})

test('a line back and a line on never share a stretch: the one back goes round a side', async () => {
  const { arrange } = await import('../web/app/imports/api/common/draw-link/arrange.mjs')
  const at = (name) => ({ name, text: name, width: 160, height: 80, style: {} })
  const go = (from, to, label) => ({ from, to, style: label ? { label } : {} })
  const drawing = { direction: 'TB', frames: [], notes: ['a', 'b', 'c', 'd', 'e'].map(at), lines: [go('a', 'b'), go('b', 'c', 'yes'), go('c', 'd', 'yes'), go('d', 'e'), go('b', 'e', 'no'), go('d', 'a', 'no, again')] }
  const placed = arrange(drawing)
  assert.deepEqual([...placed.sides], [[5, ['right', 'left']]])
  // what it cannot lay out well is left to the importer's own layout
  assert.equal(arrange({ ...drawing, direction: 'RL' }), null)
  assert.equal(arrange({ ...drawing, notes: Array.from({ length: 41 }, (_, i) => at(`n${i}`)), lines: [] }), null)
})
