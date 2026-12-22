// What a value in a drawing may call (imports/api/common/svg-values.mjs), where a browser's SVG is written again for the
// file store and the presenter (export-svg-sanitize.mjs), and where one is checked before Canva (infographics/export.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { safeStyle, sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { loadsNothing, plainBackground, plainColor, plainColors, plainFont, plainGradient, sheetLoadsNothing } from '../web/app/imports/api/common/svg-values.mjs'
import { parseMermaid } from '../web/app/imports/api/common/mermaid/parse.mjs'
import { stageSurface } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { formatOf, readDiagram, sniffFormat } from '../web/app/server/diagram-import/index.mjs'
import { checkGraphicSvg } from '../web/app/server/infographics/export.mjs'

const AT = 'https://elsewhere.example/x'
const CALLS = [
  `url(${AT}#f)`, `url("${AT}#f")`, `url( '${AT}#f' )`, `URL(${AT})`, 'url(//elsewhere.example/x)', 'url(x.svg#f)', 'url()', 'url(', 'url(#a', 'url("#a)', `url(/**/${AT})`,
  `\\75rl(${AT}#f)`, `\\75 rl(${AT}#f)`, `\\000075rl(${AT}#f)`, `u\\72l(${AT}#f)`, `ur\\l(${AT})`, 'red\\9',
  `image-set("${AT}" 1x)`, `IMAGE-SET('${AT}' 1x)`, `-webkit-image-set(url(${AT}) 1x)`, `image-set("#a" 1x, "${AT}" 2x)`, `image-set(url(#a) 1x, "${AT}" 2x)`,
  `image("${AT}")`, `cross-fade(url(#a), "${AT}")`, `-webkit-cross-fade(url(${AT}), url(#a), 50%)`, `src("${AT}")`, 'src(var(--x))',
  'element(#a)', '-moz-element(#a)', 'paint(worklet)', 'attr(data-x type(<url>))', 'env(x)', 'expression(alert(1))', 'ünknown(1)',
  `url(#a) url(${AT})`, `url(#a), url(${AT})`, `rgb(url(${AT}))`, `light-dark(red, url(${AT}))`, `translate(1) url(${AT})`,
]
const PLAIN = ['none', 'red', '#ffaa00', 'rgb(1, 2, 3)', 'RGBA(1,2,3,.5)', 'hsl(120deg 50% 50% / 30%)', 'color(display-p3 1 .3 .1)', 'oklch(60% .1 20)', 'light-dark(#fff, rgb(0 0 0))', 'url(#a)', "url('#a')", 'url( "#9a-b.c" )',
  'matrix(1 0 0 1 2 3)', 'translate(1, 2) rotate(45 5 5) scaleX(-1)', 'translate (1 2)', 'drop-shadow(1px 2px 3px rgba(0,0,0,.3))', 'polygon(0 0, 100% 0)', 'var(--ink, #123)', 'calc(1px + (2px * 3))', '1 2 3', '']
const escaped = (value) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const entities = (value) => Array.from(value, (c) => `&#x${c.codePointAt(0).toString(16)};`).join('')
const ATTRIBUTES = ['fill', 'stroke', 'mask', 'clip-path', 'filter', 'marker-start', 'marker-end', 'cursor', 'color', 'stop-color', 'flood-color', 'transform', 'font-family']

test('a value calls only what is on the list', () => {
  for (const value of PLAIN) assert.equal(loadsNothing(value), true, value)
  for (const value of CALLS) assert.equal(loadsNothing(value), false, value)
  for (const css of ['@import "x"', '@IMPORT url(#a)', '@im/**/port "x"', '@namespace url(#a)', '@charset "x"']) assert.equal(sheetLoadsNothing(css), false, css)
  for (const css of ['@font-face{font-family:"A";src:local("A")}', '@media (min-width: 10px) and (max-width:20px){a{fill:red}}', 'g:not(.a):nth-child(2n+1){fill:url(#a)}', '@keyframes a{to{transform:rotate(1turn)}}']) assert.equal(sheetLoadsNothing(css), true, css)
})

test('a background has each name with its bracket, and each bracket closed', () => {
  for (const value of ['red', 'linear-gradient(90deg, rgb(1,2,3), #fff)', 'linear-gradient(calc(1turn - (2deg + 3deg)), red, blue)', '']) assert.equal(plainBackground(value), value)
  for (const value of ['url (x)', 'url (//e.test/a)', 'url\n(x)', 'rgb(', 'red)', ')(', 'linear-gradient(90deg', 'translate (1', 'rgb (1,2,3)', `a${' '.repeat(900)}(`]) assert.equal(plainBackground(value), null, value)
})

test('one color, a palette of colors and a font name are plain, or are what is given instead', () => {
  const ENDS = ['red;x:y', 'red}a{b:c', '{', 'red<', '"red"', "'", 'red/**/', '@import', 'a:b', 'red\n', ' red', '#ggg', '#12', 'color-mix(in srgb, red, blue)', 'x'.repeat(200), 7, null, {}, ['red']]
  for (const value of ['red', '#abc', '#AABBCC80', 'rgb(1 2 3 / 50%)', 'hsla(1, 2%, 3%, .5)', 'oklch(60% .1 20)', 'currentColor']) assert.equal(plainColor(value), value)
  for (const value of [...ENDS, ...CALLS]) { assert.equal(plainColor(value), null, String(value)); assert.equal(plainColor(value, '#999'), '#999') }
  const palette = { ink: '#123456', paper: 'url(//elsewhere.example/x)', name: 'red;x' }
  assert.deepEqual({ ...plainColors(palette) }, { ink: '#123456' })
  assert.equal(plainColors(palette), plainColors(palette))
  assert.equal(plainColors(null), null)
  for (const value of ['Inter', 'Space Grotesk', 'Noto Sans JP', 'Ünal 2', 'M PLUS 1p']) assert.equal(plainFont(value), value)
  for (const value of ["a', serif", 'a;color:red', 'a}', 'a"', 'a(b)', '\\61', '', null, {}]) assert.equal(plainFont(value), 'inherit', String(value))
})

test('a stored export and a presenter\'s drawing keep no value that calls anything else, however it is written', () => {
  for (const pictures of ['data', 'linked']) for (const value of CALLS) for (const written of [escaped(value), entities(value)]) {
    const all = ATTRIBUTES.map((name) => `<path ${name}="${written}" d="M0 0"/><path style="${name}:${written}" d="M0 0"/>`).join('')
    const { svg } = sanitizeExportSvg(`<svg>${all}<style>.a{mask:${written}}</style></svg>`, { pictures })
    assert.equal(svg.replace(/^[\s\S]*?<svg[^>]*>/, ''), `${'<path d="M0 0"/>'.repeat(ATTRIBUTES.length * 2)}</svg>`, value)
  }
  for (const value of PLAIN) assert.match(sanitizeExportSvg(`<svg><path fill="${escaped(value)}"/></svg>`).svg, /<path fill="/, value)
})

test('a note\'s own words and names are kept as they are', () => {
  const words = 'aria-label="Launch (phase 2) C:\\new image(1)" data-text="see url(https://x.example)" id="Layer(1)" class="a"'
  assert.ok(sanitizeExportSvg(`<svg><g ${words}/></svg>`).svg.includes(`<g ${words}/>`))
})

test('an SVG for Canva is refused for the same values, in any attribute, after any quoted ">" and in any part of a sheet', () => {
  for (const value of CALLS) {
    for (const name of [...ATTRIBUTES, 'style']) assert.throws(() => checkGraphicSvg(`<svg><path ${name}="${name === 'style' ? 'mask:' : ''}${escaped(value)}"/></svg>`), /unsafe|Slatebox does not send/, `${name} ${value}`)
    assert.throws(() => checkGraphicSvg(`<svg><path d="a>b" mask="${escaped(value)}"/></svg>`), /does not send/, value)
    for (const sheet of [`.a{mask:${escaped(value)}}`, `<![CDATA[.a{mask:${value}}]]>`, `.a{<!-- -->mask:${escaped(value)}}`, `.a{mask:${entities(value)}}`]) assert.throws(() => checkGraphicSvg(`<svg><style>${sheet}</style></svg>`), /does not send/, sheet)
  }
  for (const svg of ['<svg><style><![CDATA[<!--]]></style><script>a()</script><style><![CDATA[-->]]></style></svg>', '<svg><path d="a>b" onload="a()"/></svg>', '<svg><path fill=red/></svg>', '<svg><style>.a{}', '<svg><!-- ', '<svg/><?xml version="1.0"?>', '<svg><path fill="javascript:a"/></svg>'])
    assert.throws(() => checkGraphicSvg(svg), /does not send/, svg)
  const good = `<?xml version="1.0"?>\n<!-- made here --><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><title>a &amp; b</title><style type="text/css"><![CDATA[@font-face{font-family:"Inter";src:url("data:font/woff2;base64,d09GMg==") format("woff2")}text{fill:#123}]]></style><g transform="translate(1 2)" style="fill:rgb(1,2,3)" aria-label="a > b (c)"><rect fill="url(#g)" filter="url(#f)"/><image href="data:image/png;base64,iVBORw0KGgo="/></g></svg>`
  assert.equal(checkGraphicSvg(good), good)
})

test('a long value is read in one pass, under 50 ms for 60,000 characters', () => {
  const N = 60000
  const quick = (what, run) => {
    const took = Math.min(...[0, 1, 2].map(() => {
      const t = performance.now()
      try { run() } catch { /* refused */ }
      return performance.now() - t
    }))
    assert.ok(took < 50, `${what}: ${Math.round(took)} ms`)
  }
  for (const part of [' ', 'a', '(', 'url(', 'url( ', "url('", 'url(#a', 'rgb(', '@', '&amp;', '-', '/*', '/* ', '"a" ', '{', '}', 'a{b:c}', 'a{', ':is(', ',', '<a', '<!--', '<style>', '="', "\n", ': ', '@{', '%%{', 'a:', '[']) {
    const long = part.repeat(Math.ceil(N / part.length))
    quick(`value ${part}`, () => loadsNothing(long) || sheetLoadsNothing(long))
    quick(`style ${part}`, () => safeStyle(long))
    for (const [open, close] of [['<svg><path fill="', '"/></svg>'], ['<svg><path style="fill:', '"/></svg>'], ['<svg><style>', '</style></svg>'], ['<svg>', '</svg>'], ['<svg ', '>'], ['<svg><path fill="', '']]) {
      quick(`export ${open}${part}`, () => sanitizeExportSvg(open + long + close))
      quick(`canva ${open}${part}`, () => checkGraphicSvg(open + long + close))
    }
    for (const head of ['', 'flowchart TD\nA -- ', 'gantt\na', 'kanban\n a', 'quadrantChart\na: [', 'architecture-beta\n', 'mindmap\n']) quick(`mermaid ${head}${part}`, () => parseMermaid(`${head}${long}\u0001x`))
    quick(`sniff ${part}`, () => sniffFormat(Buffer.from(long)))
    quick(`drawio ${part}`, () => readDiagram('drawio', Buffer.from(`<svg content="mxfile" ${long}`)))
  }
  assert.equal(formatOf('a.md', Buffer.from('\n\n  ```mermaid\nflowchart TD\nA-->B\n```')), 'mermaid')
})

test('Mermaid reads as it did where its patterns were rewritten', () => {
  const quadrant = parseMermaid('quadrantChart\n  title T\n  x-axis Low --> High\n  y-axis "Few" --> "Many"\n  quadrant-1 Do\n  Campaign A: [0.3, 0.6]\n  B:::hot : [ 0.4 , .7 ] radius: 12\n  C: d: [1, 0]')
  assert.deepEqual([quadrant.xAxis, quadrant.yAxis, quadrant.points.map(({ name, x, y }) => [name, x, y])], [{ low: 'Low', high: 'High' }, { low: 'Few', high: 'Many' }, [['Campaign A', 0.3, 0.6], ['B', 0.4, 0.7], ['C: d', 1, 0]]])
  const kanban = parseMermaid('%%{init: {\n"a": 1}}%%\nkanban\n  todo[To do]\n    a[Write {x} it]@{ assigned: "Jo", priority: High }\n    b[{y}]')
  assert.deepEqual(kanban.columns[0].cards.map(({ id, text, meta }) => [id, text, meta]), [['a', 'Write {x} it', { assigned: 'Jo', priority: 'High' }], ['b', '{y}', {}]])
  const gantt = parseMermaid('gantt\ndateFormat YYYY-MM-DD\nsection S\nBuild : done, a1, 2026-01-01, 3d\nShip:after a1, 1d')
  assert.match(JSON.stringify(gantt), /Build[\s\S]*Ship/)
})

test('a stored background is a plain color or gradient, or it is left out', () => {
  for (const value of ['#12211b', 'white', 'rgb(1, 2, 3)', 'linear-gradient(90deg, #fff 0%, rgba(0,0,0,.5) 100%)', 'radial-gradient(circle, red, blue)']) assert.equal(plainBackground(value), value)
  for (const value of [...CALLS, 'red;color:blue', 'red}body{color:blue', `red url("${AT}")`, 'url(#a)', '@import "x"', null, undefined, {}, 4, 'a'.repeat(1001)]) assert.equal(plainBackground(value, '#fff'), '#fff', String(value))
  assert.equal(stageSurface(null, { options: { containerStyle: { backgroundColor: `url(${AT})` } } }), '#ffffff')
  assert.equal(stageSurface(null, { options: { containerStyle: { backgroundColor: '#123456' } } }), '#123456')
})

test('every presenter writes a stored picture or background through the shared rules', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/components/${path}`, import.meta.url), 'utf8')
  for (const path of ['PresentSlate.jsx', 'presentations/FollowPresentation.jsx']) assert.match(read(path), /style\.backgroundImage = cssUrl\(surface\.backgroundImage\)/)
  assert.match(read('presentations/PresenterFrame.jsx'), /CANVAS\.dark\.background : plainBackground\(background\)/)
  assert.match(read('PresentPublishedSlate.jsx'), /plainBackground\(pinnedPrezi\.background\)/)
})

test('a fill of colors with a dash between them is a gradient, and nothing else is', () => {
  for (const value of ['rgb(1,2,3)-rgb(200,100,50)', '#fff-rgb(1, 2, 3)', 'rgb(1,2,3)-#000000', 'rgba(1,2,3,.5)-rgba(4,5,6,0.25)', '#fff-red-rgb(0 0 0 / 50%)', '90-#fff-#000', '12.5-rgb(1,2,3)-red', 'hsl(-10 50% 50%)-#fff']) assert.equal(plainGradient(value), true, value)
  for (const value of ['', '-', '#fff', '90-#fff', 'rgb(1,2,3)', '#fff-', '-#fff-#000', '#fff--#000', '#fff-url(#a)', '#fff-image-set(a)', 'rgb(1,2,3)-var(--a)', 'red-rgb(1,2', 'red)-(blue', 'red-blue;x:y', '#fff-#000 url(#a)', 'rgb(1,2,3)-rgb(url(a))', `red-${'a'.repeat(600)}`, null, 5]) assert.equal(plainGradient(value), false, String(value))
})

test('a value mixes colors a few times at most, and never beside a property of its own that others read', () => {
  const mix = (times, inside = 'red') => `${'color-mix(in srgb, '.repeat(times)}${inside}${', blue)'.repeat(times)}`
  for (const value of [mix(1), mix(8), mix(1, 'var(--ink)'), `fill:${mix(2)};mix-blend-mode:multiply`, 'color-mix(in srgb, var(--ink) 20%, white)']) assert.equal(loadsNothing(value), true, value.slice(0, 60))
  for (const value of [mix(9), 'color-mix(in srgb,'.repeat(9), 'COLOR-MIX(in srgb,'.repeat(9), `--a:${mix(1)}`, `fill:red;--a:${mix(1)}`, `--a:";";fill:${mix(1)}`, `fill:red;/**/--a:${mix(1)}`]) assert.equal(loadsNothing(value), false, value.slice(0, 60))
  assert.equal(loadsNothing('--a:red;fill:var(--a)'), true)
})
