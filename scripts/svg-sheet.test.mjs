// A drawing's sheets written onto its shapes (svg-sheet.mjs), as a deck's drawing is stored and shown, and as a slate is saved.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { selectorSteps, sheetsOntoShapes } from '../web/app/imports/api/common/svg-sheet.mjs'
import { plainDeck, plainDeckDrawing, plainDeckInTurns, plainSetInTurns, plainStoredSet } from '../web/app/server/common/plain-stored.mjs'
import { inTurns, oneAtATime, turns } from '../web/app/server/common/turns.mjs'

const read = (svg) => sanitizeExportSvg(svg, { pictures: 'linked' }).svg.replace(/^[^\n]*\n/, '').replace(/^<svg[^>]*>|<\/svg>$/g, '')
const drawn = (css, shapes) => read(`<svg><style><![CDATA[${css}]]></style>${shapes}</svg>`)
const paths = (n, more = '') => `<path${more}/>`.repeat(n)
const nest = (n, inside, more = '') => `<g${more}>`.repeat(n) + inside + '</g>'.repeat(n)

test('a selector is a tag, a class, an id or several together, in up to four steps down', () => {
  for (const [one, steps] of [['path', [['path']]], ['.st0', [['.st0']]], ['#a', [['#a']]], ['rect.a.b#c', [['rect', '.a', '.b', '#c']]], [' g  .k\npath ', [['g'], ['.k'], ['path']]], ['a b c d', [['a'], ['b'], ['c'], ['d']]], ['.日本', [['.日本']]]]) assert.deepEqual(selectorSteps(one), steps, one)
  for (const one of ['', ' ', '*', '.a>.b', '.a > .b', '.a+.b', '.a~.b', '.a:hover', ':nth-child(2)', '[fill]', '.a:not(.b)', '.1a', '.a.', '#', '..a', '&', '|a', '.a\\:b', 'a b c d e', '.a '.repeat(400)]) assert.equal(selectorSteps(one), null, one.slice(0, 40))
})

test('what the rules say is written onto the shapes, the stronger last, and no sheet is kept', () => {
  const p = '<path class="a b" id="p"/>'
  for (const [css, style, shapes = p] of [
    ['.a{fill:red}', 'fill:red;'], ['.a{fill:red;stroke:#000;}', 'fill:red;stroke:#000;'], ['.b{fill:blue}.a{fill:red}', 'fill:blue;fill:red;'], ['#p{fill:red}.a{fill:blue}path{fill:green}', 'fill:green;fill:blue;fill:red;'],
    ['.a.b{fill:red}.b{fill:blue}', 'fill:blue;fill:red;'], ['.a, .c, #p{fill:red}', 'fill:red;fill:red;'], ['.a:hover, .a{fill:red}', 'fill:red;'], ['.a{fill:red!important}', 'fill:red!important;'], ['.a{fill:red;fill:red;fill:red}', 'fill:red;'],
    ['/* a */.a/**/.b{/* b */fill/**/:/* c */red/**/}', 'fill:red;'], ['.a{fill:red;.b{fill:blue}stroke:blue}', 'fill:red;stroke:blue;'], ['.a{fill:red', 'fill:red;'], ['@media print{.a{fill:blue}}.a{fill:red}', 'fill:red;'], ['@charset "x";.a{fill:red}', 'fill:red;'],
    ['.a{font-family:"A B",serif;fill:url(#g)}', 'font-family:&quot;A B&quot;,serif;fill:url(#g);'], ['.a{fill:red}', 'fill:red;fill:blue', '<path class="a" style="fill:blue"/>'],
    ['.x .y path{fill:red}', null, '<g class="y"><g class="x"><path/></g></g>'], ['.A{fill:red}', null], ['.a:not(.x, path, .y){fill:red}', null], ['.a{position:fixed;inset:0;z-index:9;--x:1;width:9px}', null], ['.a{fill:"x}', null], ['.a{fill:red)}', null],
    // (no drawing's value holds two slashes, or a colon outside quotes)
    ['.a{mask-image://example.com/a;fill:red}', 'fill:red;'], ['.a{fill:a:b;stroke:red}', 'stroke:red;'], ['.a{font-family:"A: B";fill:red}', 'font-family:&quot;A: B&quot;;fill:red;'], ['.a{font-family:"A // B";fill:red}', 'fill:red;'],
  ]) {
    const out = drawn(css, shapes)
    assert.ok(!out.includes('<style'), css)
    assert.equal(/<path[^>]*? style="([^"]*)"/.exec(out)?.[1] ?? null, style, css)
  }
  assert.equal(drawn('.x .y path{fill:red}', '<g class="x"><g class="y"><g class="y"><path/></g></g></g>'), '<g class="x"><g class="y"><g class="y"><path style="fill:red;"/></g></g></g>')
  assert.equal(read('<svg><path class="a" stroke="blue"/><style media="print">.a{fill:blue}</style><style>.a{fill:red}</style></svg>'), '<path class="a" stroke="blue" style="fill:red;"/>', 'a sheet after the shapes, and one for print')
  for (const name of ['__proto__', 'constructor', 'toString', 'get', 'size']) {
    assert.match(drawn(`.${name}{fill:red}`, `<path class="${name}"/>`), /style="fill:red;"/, name)
    assert.doesNotMatch(drawn('.a{fill:red}', `<path class="${name}" id="${name}"/>`), /style=/, name)
  }
})

const D = 'data:font/woff2;base64,d09GMgABAAAAAA=='
test('only fonts written into the file stay in a sheet, written again from their parts', () => {
  const kept = `<style>@font-face{font-family:"A B";src:url("${D}") format("woff2");font-weight:100 900;font-style:italic;unicode-range:U+0-FF,U+131}</style><text/>`
  const face = (more = '', src = `url(${D})format("woff2")`) => `@font-face{font-family:'A B';src:${src};font-weight:100 900;font-style:italic;unicode-range:U+0-FF,U+131${more}}`
  assert.equal(drawn(face().replace(')format', ') format'), '<text/>'), kept)
  assert.equal(drawn(face(';font-display:swap;size-adjust:900%;fill:red', `url("${D}") format('woff2')`) + face('', `url(${D}) format("woff2")`), '<text/>'), kept, 'once, with only the known fields')
  assert.equal(read(`<svg>${kept}</svg>`), kept)
  for (const bad of ['url(https://example.com/a.woff2)', `url(${D}),url(/a.woff2)`, 'local("Arial")', 'url/**/(//example.com/a)', 'url("data:text/html;base64,AAAA")', `url(${D}#x)`, `url(${D}) url(//example.com)`, 'url("data:font/woff2,abc")']) assert.equal(drawn(`@font-face{font-family:q;src:${bad}}`, '<text/>'), '<text/>', bad)
  for (const family of ['"a;b"', '"a}b"', '"a\\"b"', 'url(#a)', '"<a>"', '""']) assert.equal(drawn(`@font-face{font-family:${family};src:url(${D})}`, '<text/>'), '<text/>', family)
  assert.equal((drawn(Array.from({ length: 900 }, (_, i) => `@font-face{font-family:f${i};src:url(${D})}`).join(''), '<text/>').match(/@font-face/g) ?? []).length, 200)
})

// Words a sheet is made of, joined at random. The address may come out only where no browser takes it for one.
const WORDS = ['.a', '#p', 'path', ' ', ',', '{', '}', ';', ':', '(', ')', '[', ']', '"', "'", '/*', '*/', '/**/', '\\', '\n', '@', '@media all', '@font-face', '@import', 'url', 'url(', 'URL(', 'src', 'src(', 'image-set(', 'fill', 'mask-image', 'font-family', 'cursor', '--x', 'var(--x)', '//example.com/x', 'https://example.com/x', 'data:', '#g', 'red', '!important', '.a{fill:', '.a{mask-image:', '&amp;', '&#40;', '&quot;', '<!-- -->', '<![CDATA[', ']]>', '</style><style>', `url(${D})`, '@font-face{font-family:q;src:']
test('random sheets: no address comes out, and what comes out is read again as it is', () => {
  let seed = 20261221
  const next = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n }
  let written = 0
  for (let i = 0; i < 40000; i += 1) {
    const css = Array.from({ length: 2 + next(16) }, () => WORDS[next(WORDS.length)]).join('')
    let out
    try { out = read(`<svg><style>.a{fill:red}${css}</style><path id="p" class="a"${next(3) ? '' : ' style="mask-image:url"'}/></svg>`) } catch { continue }
    written += / style="fill:red/.test(out)
    assert.doesNotMatch(out, /example\.com|@import|@media|\\|\/\*/, css)
    assert.doesNotMatch(out.replace(/<style>(?:@font-face\{[^{}]*\})+<\/style>/, ''), /<style|data:/, css)
    assert.equal(read(`<svg>${out}</svg>`), out, css)
  }
  assert.ok(written > 10000, `${written} drawings kept their color`)
})

// Each about 200,000 characters.
const HEAVY = {
  'many rules, many shapes': ['.a{fill:red}'.repeat(8000), paths(7000, ' class="a"')], 'one long rule': [`.a{${Array.from({ length: 7000 }, (_, i) => `fill:#${i};`).join('')}}`, paths(5700, ' class="a"')], 'one long value': [`.a{font-family:"${'x'.repeat(99000)}"}`, paths(5700, ' class="a"')],
  'many selectors': [`${'.a,'.repeat(30000)}.a{fill:red}`, paths(5700, ' class="a"')], 'many names of a class': ['.a{fill:red}'.repeat(8000), `<path class="${'a '.repeat(48000)}"/>`], 'many classes': ['.a{fill:red}'.repeat(3000), `<path class="${Array.from({ length: 30000 }, (_, i) => `c${i}`).join(' ')}"/>`],
  'deep, no match': ['.b .a .a path{fill:red}'.repeat(400), nest(450, paths(20000), ' class="a"')], 'very deep': ['.b .a path{fill:red}'.repeat(20), nest(12000, paths(1), ' class="a"')], 'one long name': [`${'.a'.repeat(90000)}{fill:red}`, paths(100, ' class="a"')], 'no match': [Array.from({ length: 11000 }, (_, i) => `.q${i}{fill:red}`).join(''), paths(3000)],
  'open comments': ['/*'.repeat(95000), ''], 'comments': ['/**/'.repeat(48000), ''], 'braces': ['a{'.repeat(95000), ''], 'brackets': ['a('.repeat(95000), ''], 'quotes': ['"\n'.repeat(95000), ''], 'spaces': [`g${' '.repeat(190000)}.a{fill:red}`, ''], 'at signs': ['@media '.repeat(27000), ''], 'marks': [`.a{${';:'.repeat(95000)}}`, ''], 'commas': [','.repeat(190000), ''], 'marks after comments': [`${'/**/'.repeat(38000)}${';'.repeat(38000)}`, ''], 'ends after comments': [`@media (prefers-reduced-motion:no-preference){${'/**/ '.repeat(32000)}${'}'.repeat(32000)}`, ''], 'fonts': [`@font-face{font-family:q;src:url(${D})}`.repeat(2500), ''], 'sources': [`@font-face{font-family:q;src:${`url(${D}),`.repeat(3000)}url(${D})}`, ''], 'ranges': [`@font-face{font-family:q;src:url(${D});unicode-range:${'U+0-FF,'.repeat(20000)}}`, ''],
  'siblings': ['[d]+*+*+*~*~*~*{fill:red}', paths(28000)], 'by place': [':nth-last-child(3n+1){fill:red}', paths(28000)], 'by value': [`${'[d*="ab"]'.repeat(8000)}{fill:red}`, `<path d="${'a'.repeat(100000)}"/>`], 'brackets in brackets': [':is(:is(:is(:is(:is(:is(:empty *) *) *) *) *) *) *{fill:red}', nest(60, paths(1))],
}
test('a large drawing is read quickly, and is drawn without its sheets where they ask for too much', () => {
  const times = []
  for (const [what, [css, shapes]] of Object.entries(HEAVY)) {
    const took = Math.min(...[0, 1, 2].map(() => {
      const start = performance.now()
      const out = drawn(css, shapes)
      const time = performance.now() - start
      assert.ok(out.length <= css.length * 4 + shapes.length * 4 + 20000, `${what}: ${out.length} written`)
      assert.equal(out.split('<path').length, shapes.split('<path').length, what)
      return time
    }))
    times.push([Math.round(took), what])
    assert.ok(took < 500, `${what}: ${Math.round(took)} ms`)
  }
  console.log(`# slowest: ${times.sort((a, b) => b[0] - a[0]).slice(0, 4).map((one) => one.join(' ms ')).join(', ')}`)
  const styled = (css, shapes) => (drawn(css, shapes).match(/ style=/g) ?? []).length
  assert.equal(styled(Array.from({ length: 1000 }, (_, i) => `.c${i}{fill:#${String(i).padStart(3, '0')}}`).join(''), Array.from({ length: 10000 }, (_, i) => `<path class="c${i % 1000}" d="M0 0h9v9z"/>`).join('')), 10000, 'an ordinary large drawing keeps them all')
  assert.equal(styled(...HEAVY['many rules, many shapes']), 0, 'all or none')
})

// The longest another request waits while `work` runs.
async function longestWait(work) {
  let longest = 0
  let on = true
  const other = (async () => {
    while (on) {
      const start = performance.now()
      await new Promise((done) => { setTimeout(done, 1) })
      longest = Math.max(longest, performance.now() - start)
    }
  })()
  const result = await work()
  on = false
  await other
  return [Math.round(longest), result]
}

// (each just under the most parts a drawing may have, drawing-parts.mjs MOST_PARTS: one with more is refused before it is read)
test('drawings of any size a slate takes are all read as they are saved, in turns that let other requests be answered', async () => {
  const waits = []
  const last = '<path id="last" fill="url(//example.com/x)"/>'
  const long = {
    ...Object.fromEntries(Object.entries(HEAVY).map(([what, [css, shapes]]) => [what, `<style><![CDATA[${css}]]></style>${shapes}`])),
    'a long drawing': '<path fill="#333" d="M0 0h9v9z"/>'.repeat(80_000), 'a long text': `<text>${'a &amp; b '.repeat(240_000)}</text>`, 'a long value': `<path d="${'M0\t0h9v9z '.repeat(300_000)}"/>`, 'many attributes': `<path ${Array.from({ length: 100_000 }, (_, i) => `a${i}="&#9;"`).join(' ')}/>`, 'many sheets': '<style>.a{fill:red}</style>'.repeat(60_000), 'many shapes and a sheet': `${'<path class="a"/>'.repeat(60_000)}<style>.a{fill:red}</style>`,
  }
  for (const [what, inside] of Object.entries(long)) {
    const svgContent = `<svg>${inside}${last}</svg>`
    const [wait, { nodes: [note] }] = await longestWait(() => plainSetInTurns({ nodes: [{ options: { svgContent } }] }))
    const [deckWait, deck] = await longestWait(() => plainDeckInTurns({ svg: svgContent }))
    waits.push([Math.max(wait, deckWait), what])
    // the same as when it is read at once, to its end
    assert.equal(note.options.svgContent, plainStoredSet({ nodes: [{ options: { svgContent } }] }).nodes[0].options.svgContent, what)
    assert.equal(deck.svg, plainDeck({ svg: svgContent }).svg, what)
    for (const svg of [note.options.svgContent, deck.svg]) assert.ok(svg.includes('id="last"') && !svg.includes('example.com') && !/<style>(?!@font-face)/.test(svg), what)
  }
  waits.sort((a, b) => b[0] - a[0])
  console.log(`# longest waits: ${waits.slice(0, 4).map((one) => one.join(' ms ')).join(', ')}`)
  assert.ok(waits[0][0] < 1000, waits[0].join(' ms ')) // (about 30 on a quiet machine)
})

test('a turn ends by how much was matched', () => {
  const classes = Array.from({ length: 20_000 }, (_, i) => `a${i}`).join(' ')
  const shapes = Array.from({ length: 12 }, () => ({ tag: 'g', classes }))
  const turns = (count) => {
    const steps = sheetsOntoShapes(['.a1{fill:red}'], shapes.slice(0, count), { length: 1e7 })
    let taken = 0
    for (let step = steps.next(); ; step = steps.next()) {
      if (step.done) return [taken, step.value.styles.size]
      taken += 1
    }
  }
  const [few, styled] = turns(2)
  const [many, all] = turns(12)
  assert.deepEqual([styled, all], [2, 12])
  assert.ok(many >= few + 2, `${few} turns, then ${many}`)
})

test('a long text is read in pieces, wherever a reference stands in it', () => {
  for (let at = 29_980; at < 30_010; at += 1) {
    const words = 'a'.repeat(at)
    for (const [written, kept] of [['&#x1F600;', '\u{1F600}'], ['&amp;', '&amp;'], ['&lt;', '&lt;']]) assert.equal(read(`<svg><title x="${words}${written}">${words}${written}${words}</title><g a="//"/></svg>`), `<title x="${words}${kept}">${words}${kept}${words}</title><g a="//"/>`)
  }
  assert.throws(() => sanitizeExportSvg(`<svg><title>${'a'.repeat(29_998)}&nbsp;</title></svg>`))
})

test('long work goes in turns, one turn at a time, and one at a time for a name', async () => {
  const seen = []
  const steps = function* steps(name) { for (let i = 0; i < 3; i += 1) { seen.push(name); yield } return name }
  assert.deepEqual(await Promise.all(['a', 'b'].map((name) => inTurns(steps(name), turns({ ms: 0 })))), ['a', 'b'])
  assert.deepEqual(seen, ['a', 'b', 'a', 'b', 'a', 'b'])
  let open = 0
  const work = async (fails) => { open += 1; assert.equal(open, 1); await new Promise((done) => { setTimeout(done, 5) }); open -= 1; if (fails) throw new Error('no') }
  const all = await Promise.allSettled([oneAtATime('me', () => work(true)), oneAtATime('me', () => work()), oneAtATime('me', () => work())])
  assert.deepEqual(all.map(({ status }) => status), ['rejected', 'fulfilled', 'fulfilled'])
})

test('a drawing plays its own animations, written again from numbers and plain colors, under names of its own', () => {
  const moving = (steps, rule = '.a{animation:go 2s infinite}', shapes = '<path class="a"/>') => read(`<svg><style>${rule}@keyframes go{${steps}}</style>${shapes}</svg>`)
  const kept = (steps) => /@keyframes sbd-go\{(.*)\}\}<\/style>/.exec(moving(steps))?.[1] ?? null
  const ours = 'from{opacity:0;transform:translate(10px, -5%) rotate(3deg)}50%,75.5%{fill:#c2410c;stroke:rgb(1,2,3);stroke-width:1.2;stroke-dashoffset:-4}to{filter:blur(3px);clip-path:polygon(0 0,100% 0,50% 100%);animation-timing-function:cubic-bezier(.2,.7,.3,1)}'
  assert.equal(moving(ours), `<style>@media (prefers-reduced-motion:no-preference){@keyframes sbd-go{${ours}}}</style><path class="a" style="animation:sbd-go 2s infinite;"/>`)
  assert.equal(read(`<svg>${moving(ours)}</svg>`), moving(ours), 'read again, the same')
  assert.equal(kept('/* a */from/**/{opacity/**/:/**/0}to{opacity:1}'), 'from{opacity:0}to{opacity:1}')
  // only the parts that are named: any other property, value or step is left out
  for (const line of ['fill:url(#a)', 'fill:var(--a)', 'position:fixed', 'inset:0', 'width:9px', 'content:"a"', 'transform:translate(calc(1px + 2px))', 'transform:translate(var(--a))', 'transform:scale(1))', 'filter:url(#a)', 'filter:blur(500px)', 'opacity:1!important', 'offset-path:url(#a)', 'background:red', '--a:1', `transform:${'scale(1) '.repeat(60)}`, 'opacity:1e9']) assert.equal(kept(`from{${line}}to{opacity:1}`), 'to{opacity:1}', line)
  for (const steps of ['', 'from{transform:scale(1}to{opacity:1}', 'a{opacity:1}', '1000%{opacity:1}', '50% x{opacity:1}', Array.from({ length: 200 }, (_, i) => `${i / 2}%{opacity:1}`).join('')]) assert.equal(kept(steps), null, steps.slice(0, 40))
  // the shapes': its times, its pace and its names
  for (const [value, again] of [['go 2s', 'sbd-go 2s'], ['2s ease-in-out .5s 3 alternate both go, up 1s steps(4,end)', '2s ease-in-out .5s 3 alternate both sbd-go, sbd-up 1s steps(4,end)'], ['none', 'none'], ['go 2s url(#a)', null], ['go var(--a)', null], ['go 2s)', null], ['"go" 2s', null], ['go 2s cubic-bezier(1,2)', null]]) assert.equal(/style="animation:([^;]*);"/.exec(moving('to{opacity:1}', `.a{animation:${value}}`))?.[1] ?? null, again, value)
  assert.match(moving('to{opacity:1}', '.a{animation:2s infinite}.a{animation-name:go}'), /style="animation:2s infinite;animation-name:sbd-go;"/)
  assert.match(moving('to{opacity:1}', '', '<path style="fill:red;animation: go 2s"/>'), /<path style="fill:red;animation: sbd-go 2s"\/>/, 'a shape that names it itself')
  assert.equal(read('<svg><style>.a{animation:go 2s;fill:red}</style><path class="a"/></svg>'), '<path class="a" style="fill:red;"/>', 'a drawing with none names none')
  // so many that no drawing has them: none are kept, and it is drawn
  const many = (n, steps) => read(`<svg><style>${Array.from({ length: n }, (_, i) => `@keyframes a${i}{${steps}}`).join('')}.a{fill:red}</style><path class="a"/></svg>`)
  assert.equal(many(500, 'to{opacity:1}').match(/@keyframes/g).length, 60)
  assert.equal(many(50, 'to{transform:scale(1) scale(1)}'.repeat(50)), '<path class="a" style="fill:red;"/>')
})

test('every animation the canvas gives a note is played by a deck of its slate, whole', () => {
  const dist = dirname(fileURLToPath(import.meta.resolve('slateboxjs')))
  const engine = readdirSync(dist).filter((name) => name.endsWith('.mjs')).map((name) => readFileSync(join(dist, name), 'utf8')).join('\n')
  const css = [...new Set(engine.match(/\.sb-animation-\w+\{(?:transform-origin:top;)?animation:[^`]*?\}@keyframes [\w-]+\{[^`]*?\}\}/g))]
  assert.ok(css.length >= 16, `${css.length} found`)
  for (const one of css) {
    const written = one.replace(/\$\{[\w$]+\}/, '.6s ease both') // the build names it, $ included
    const name = /sb-animation-(\w+)/.exec(one)[0]
    const out = read(`<svg><style type="text/css">${written}</style><g class="${name}"/></svg>`)
    const [steps] = /@keyframes.*$/.exec(written)
    assert.ok(out.includes(steps.replace('@keyframes ', '@keyframes sbd-')), one)
    assert.match(out, /<g class="[^"]*" style="(?:transform-origin:top;)?animation:sbd-sb-/, one)
  }
})

test('a deck is stored as it is shown: without a sheet, and the same when it is read again', () => {
  const svg = '<svg><style>.a{fill:red}.a~.b{fill:blue}</style><path class="a"/></svg>'
  const stored = plainDeckDrawing(svg)
  assert.ok(stored.endsWith('<path class="a" style="fill:red;"/></svg>') && !stored.includes('<style'))
  assert.equal(plainDeckDrawing(stored), stored)
  assert.equal(plainDeck({ svg }).svg, stored)
  assert.deepEqual([plainDeckDrawing('<svg><g a>&nbsp;</g></svg>'), plainDeckDrawing(undefined), plainDeckDrawing(null), plainDeckDrawing({ a: 1 })], ['<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><g a="">\u00a0</g></svg>', undefined, null, ''])
})
