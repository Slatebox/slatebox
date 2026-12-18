// What is seen at first glance: one main path from where the program starts to its data, few lines beside it, words large
// enough to read, a picture that is still legible in a feed, and shapes the canvas fills with words as the picture does.
import assert from 'node:assert/strict'
import test from 'node:test'
import { shapeTextBox } from 'slateboxjs/shapes'
import { planMap } from '../web/app/imports/api/common/repo-map/map.mjs'
import { LEGIBLE, SHAPES, cardOf, cutTo, layoutOf, unknot, widthOf } from '../web/app/imports/api/common/repo-map/layout.mjs'
import { colorsOf, engineRoomOf, mapShape } from '../web/app/imports/api/common/repo-map/shapes.mjs'
import { slateOperations } from '../web/app/imports/api/common/repo-map/slate.mjs'
import { mainPath, startLine } from '../web/app/imports/api/common/repo-map/story.mjs'
import { mapSvg } from '../web/app/imports/api/common/repo-map/svg.mjs'
import { ROLE_LOOKS } from '../web/app/imports/api/common/architecture/roles.mjs'
import { ROLE_WORDS } from '../web/app/imports/api/common/repo-map/part-role.mjs'
import { pictureSvg } from '../web/app/server/repo-map/picture.mjs'
import { loadFaces } from '../web/app/server/learn/course-og.mjs'

const use = (...paths) => `package x\n\nimport (\n${paths.map((p) => `\t"${p}"`).join('\n')}\n)\n`
// (enough files in each folder that the folder is the part)
const fill = (dir, n = 8) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${dir}/f${i}.go`, `package ${dir}\n`]))
const SHOP = {
  ...fill('api'), ...fill('orders'), ...fill('log'), ...fill('mail'), ...fill('tax'), ...fill('cmd/shop'), ...fill('till'), ...fill('desk'),
  'README.md': '# Shop\n\nA shop for small makers.\n',
  'go.mod': 'module x.test/shop\n\nrequire github.com/lib/pq v1\n',
  'cmd/shop/main.go': 'package main\n\nimport "x.test/shop/api"\n\nfunc main() { api.Run() }\n',
  'api/api.go': `// Package api answers what the shop's pages ask.\n${use('x.test/shop/orders', 'x.test/shop/log')}`,
  'api/more.go': use('x.test/shop/orders'),
  'orders/orders.go': `// Package orders keeps what was bought.\n${use('github.com/lib/pq', 'x.test/shop/log')}`,
  'log/log.go': 'package log\n', 'mail/mail.go': use('x.test/shop/log'), 'tax/tax.go': use('x.test/shop/log'),
}
const mapOf = (files) => {
  const all = new Map(Object.entries(files))
  return planMap({ repo: 'acme/shop', sha: 'a'.repeat(40), branch: 'main', paths: [...all.keys()] }).finish(all)
}

test('where a program starts, by language', () => {
  assert.equal(startLine('main.go', 'package main\n\nfunc main() {}\n'), 3)
  assert.equal(startLine('a/Shop.java', 'class Shop {\n public static void main(String[] a) {}\n}'), 2)
  assert.equal(startLine('init/main.c', '\nasmlinkage __visible void __init __no_sanitize start_kernel(void)\n'), 2)
  assert.equal(startLine('a.py', "x = 1\nif __name__ == '__main__':\n"), 2)
  assert.equal(startLine('a.rb', 'func main() {}'), 0)
})

test('the main path: from the start, through what it uses, to its data, each step a line with its proof', () => {
  const map = mapOf(SHOP)
  const name = new Map(map.boxes.map((b) => [b.id, b.name]))
  assert.deepEqual(map.way.map((id) => name.get(id)), ['shop', 'api', 'orders', 'PostgreSQL'])
  for (let i = 1; i < map.way.length; i++) {
    const line = map.lines.find((l) => l.from === map.way[i - 1] && l.to === map.way[i])
    assert.equal(line?.way, i)
    assert.ok(line.at.length)
  }
  const wide = layoutOf(map, 'wide')
  assert.deepEqual(map.way.map((id) => wide.boxes.find((b) => b.id === id).step), [1, 2, 3, 4])
  const svg = mapSvg(map, wide)
  assert.equal(svg.match(/class="rm-line rm-way"/g).length, 3)
  assert.ok(svg.lastIndexOf('rm-line rm-uses') < svg.indexOf('rm-line rm-way'), 'nothing lies over it')
  const path = slateOperations(map).operations.filter((o) => o.kind === 'connect_nodes' && o.style.lineWidth === 4)
  assert.equal(path.length, 3, 'and so on the slate')
})

test('nothing starts, nothing is used: no path is made up', () => {
  assert.deepEqual(mainPath([{ id: 'a', kind: 'part', role: 'library', files: 1 }, { id: 'b', kind: 'part', role: 'library', files: 1 }], [], new Map([['a', 3]])), [])
})

test('few lines: the path, then the strongest', () => {
  const dirs = Array.from({ length: 13 }, (_, i) => `p${i}`)
  const map = mapOf({ 'go.mod': 'module x.test/shop\n', ...Object.fromEntries(dirs.map((d) => [`${d}/${d}.go`, use(...dirs.filter((o) => o !== d).map((o) => `x.test/shop/${o}`))])) })
  assert.ok(map.boxes.length >= 13)
  assert.ok(map.lines.length <= Math.min(16, Math.round(map.boxes.length * 1.15)), String(map.lines.length))
})

test('what a part is goes on its box only where it can be read there, else it is left to the card', () => {
  const said = layoutOf(mapOf(SHOP), 'wide')
  const api = said.boxes.find((b) => b.title.lines[0] === 'api')
  assert.equal(api.under.said, true)
  assert.match(api.under.lines.join(' '), /^Answers what the shop's pages/)
  assert.ok(api.under.font * said.scale >= LEGIBLE)
  assert.ok(layoutOf(mapOf(SHOP), 'tall').boxes.every((b) => !b.under.said), 'a phone has no room for it')
  for (const b of said.boxes) for (const [w, strong] of [[b.title, true], [b.under, false]]) for (const l of w.lines) assert.ok(w.x + widthOf(l, w.font, strong) <= b.x + b.width + 1, l)
  assert.ok(cutTo('a long line of words that does not fit', 14, 80).endsWith('…'))
})

test('on a map of many parts the words that stay are still read without zooming', () => {
  const said = '// Package x keeps the long ledger of every sale and refund the shop made this year.\npackage x\n'
  const part = (dir, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${dir}/f${i}.go`, i ? 'package x\n' : said]))
  const map = mapOf({ 'go.mod': 'module x.test/shop\n', ...Object.assign({}, ...['a', 'b', 'c'].flatMap((t) => Array.from({ length: 9 }, (_, i) => part(`${t}side/${t}part${i}`, 12)))), ...part('cmd', 5), ...part('tax', 20) })
  const wide = layoutOf(map, 'wide')
  assert.ok(map.boxes.length >= 16)
  for (const b of wide.boxes) if (b.under.said) assert.ok(b.under.font * wide.scale >= 10.4, String(b.under.font * wide.scale))
})

test('two boxes side by side on a phone are joined straight across', () => {
  assert.deepEqual(unknot([[218, 156], [235, 156], [235, 166], [231, 166], [231, 156], [248, 156]]), [[218, 156], [248, 156]])
  const round = [[248, 270], [231, 270], [231, 478], [248, 478]]
  assert.deepEqual(unknot(round), round)
  for (const l of layoutOf(mapOf(SHOP), 'tall').lines) assert.ok(l.points.length < 5 || Math.abs(l.points[0][1] - l.points.at(-1)[1]) >= 1 || Math.abs(l.points[0][0] - l.points.at(-1)[0]) > 40, JSON.stringify(l.points))
})

test('plain libraries are quiet, so the parts that say something stand out', () => {
  assert.equal(colorsOf('library').backgroundColor, '#f8fafc')
  assert.notEqual(colorsOf('library').borderColor, ROLE_LOOKS.library.colors.borderColor)
  assert.equal(colorsOf('storage'), ROLE_LOOKS.storage.colors)
})

test('on a slate the words stop before the mark of the note\'s link, and one frame has one link', () => {
  const map = mapOf({ ...SHOP, 'orders/orders.go': `${SHOP['orders/orders.go']}`, ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`paymentgateway/f${i}.go`, 'package x\n'])) })
  const layout = layoutOf(map, 'wide')
  const { operations } = slateOperations(map, { layout })
  const drawn = new Map(operations.filter((o) => o.kind === 'add_nodes').map((o) => [o.ids[0], o]))
  for (const p of layout.boxes) {
    const note = [...drawn.values()].find((o) => o.x === p.x && o.y === p.y && o.text === p.title.lines.join('\n'))
    for (const l of p.title.lines) assert.ok(p.title.x + widthOf(l, note.style.fontSize, true) * 1.06 <= p.x + p.width - 43 || note.style.fontSize <= p.title.font * 0.81, l)
  }
  const linked = new Set(operations.filter((o) => o.kind === 'update_nodes').flatMap((o) => o.target.ids))
  for (const s of layout.strips.filter((x) => x.inFrame)) assert.ok(![...drawn].some(([id, o]) => o.y === s.y && o.x === s.x - 5 && linked.has(id)))
})

test('the share picture: six boxes whose words can be read where a feed shows it 600 wide', () => {
  const map = mapOf(SHOP)
  const card = cardOf(map)
  assert.equal(card.boxes.length, 6)
  assert.equal(card.left, map.boxes.length - 6)
  assert.ok(card.width <= SHAPES.card.width + 1 && card.height <= SHAPES.card.height + 60, `${card.width}x${card.height}`)
  for (const b of card.boxes) assert.ok(b.title.font / 2 >= 11 && b.under.font / 2 >= 10, `${b.title.font} ${b.under.font}`)
  const svg = pictureSvg({ map, layouts: { card } }, loadFaces())
  assert.match(svg, /^<svg[^>]+width="1200" height="630"/)
  // the drawing is put in at its own size: no scaling down
  const [, w, h] = svg.match(/<svg x="0"[^>]*viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/)
  const [, height] = svg.match(/<svg x="0"[^>]* height="(\d+)"/)
  assert.ok(Math.min(1200 / w, height / h) > 0.97, `${w} ${h} ${height}`)
})

test('words start on a note where the picture has them: each shape\'s room is the engine\'s own', () => {
  for (const role of Object.keys(ROLE_WORDS)) {
    const shape = mapShape(role)
    if (typeof shape !== 'object') continue
    const room = shapeTextBox(shape.d)
    const ours = engineRoomOf(role, { x: 0, y: 0, width: 1, height: 1 })
    for (const [a, b] of [[ours.x, room.x], [ours.y, room.y]]) assert.ok(Math.abs(a - b) < 0.002, `${role} ${a} ${b}`)
  }
})
