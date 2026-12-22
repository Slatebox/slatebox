// Drawings that are not quite XML, repaired and read (imports/api/common/svg-repair.mjs), and how deep one may nest.
import assert from 'node:assert/strict'
import test from 'node:test'
import { sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { finish } from '../web/app/imports/api/common/steps.mjs'
import { readDrawing, repairedSvg } from '../web/app/imports/api/common/svg-repair.mjs'
import { loadsNothing, tooNested } from '../web/app/imports/api/common/svg-values.mjs'
import { slateDrawing } from '../web/app/imports/ui/components/presentations/slateDrawing.mjs'

const read = (svg) => finish(readDrawing(svg, { pictures: 'linked' })).svg.replace(/^[^\n]*\n/, '').replace(/^<svg[^>]*>|<\/svg>$/g, '')
const RED = '<path fill="red" d="M0 0h9v9z"/>'

test('ordinary mistakes are repaired, and the drawing keeps what it shows', () => {
  for (const [why, [svg, drawn]] of Object.entries({
    'an & alone': [`<svg><title>Fish & chips</title>${RED}</svg>`, `<title>Fish &amp; chips</title>${RED}`],
    'names of a page': [`<svg><text>a&nbsp;b &copy; &hellip; &nothing; &#8364; &#x20AC; &#0;</text>${RED}</svg>`, `<text>a\u00a0b © … &amp;nothing; € € \ufffd</text>${RED}`],
    'no quotes': ['<svg><path fill=red d="M0 0h9v9z"/></svg>', RED],
    'no quotes, closed at once': ['<svg><rect fill=red width=4/><rect width=5></svg>', '<rect fill="red" width="4"/><rect width="5"></rect>'],
    'no value': [`<svg><g hidden>${RED}</g></svg>`, `<g hidden="">${RED}</g>`],
    'no space between': ['<svg><path fill="red"d="M0 0h9v9z"/></svg>', RED],
    'given twice: the first counts': ['<svg><path fill="red" fill="blue" FILL="green" d="M0 0h9v9z"/></svg>', RED],
    'tags left open': [`<svg><g>${RED}`, `<g>${RED}</g>`],
    'shapes left open': ['<svg><circle r="1"><circle r="2"></svg>', '<circle r="1"></circle><circle r="2"></circle>'],
    'tags crossed': [`<svg><g><text>a</g></text>${RED}</svg>`, `<g><text>a</text></g>${RED}`],
    'closed once too often': [`<svg></g>${RED}</g></svg>`, RED],
    'a tag that forgot its end': [`<svg><g id="a" ${RED}</g></svg>`, `<g id="a">${RED}</g>`],
    'a line break': [`<svg><text>a<br>b</text>${RED}</svg>`, `<text>ab</text>${RED}`],
    'a DOCTYPE': [`<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n<svg>${RED}</svg>`, RED],
    'a DOCTYPE with names': [`<!DOCTYPE svg [<!ENTITY ns "http://www.w3.org/2000/svg">]><svg xmlns="&ns;">${RED}</svg>`, RED],
    'words after the end': [`<svg>${RED}</svg>\nand more`, RED],
    '< in words': [`<svg><text aria-label="a < b">1 < 2</text>${RED}</svg>`, `<text aria-label="a &lt; b">1 &lt; 2</text>${RED}`],
    'capitals': ['<SVG><PATH FILL="red" D="M0 0h9v9z"/></SVG>', RED],
    'a character XML does not have': [`<svg><title>a\u0008b</title>${RED}</svg>`, `<title>ab</title>${RED}`],
  })) {
    assert.equal(read(svg), drawn, why)
    assert.equal(read(`<svg>${drawn}</svg>`), drawn, `${why}: the same when it is read again`)
  }
})

test('an element is known in any capitals, as on a page, and written by its own name', () => {
  for (const [name, inner] of [['linearGradient', '<stop offset="0" stop-color="red"/>'], ['clipPath', '<rect width="5" height="5"/>'], ['textPath', 'words']])
    for (const written of [name.toLowerCase(), name.toUpperCase()]) {
      const { svg } = finish(readDrawing(`<svg viewBox="0 0 9 9"><${written} id="g">${inner}</${written}><rect width="9" height="9" fill="url(#g)"/></svg>`, { pictures: 'linked' }))
      assert.ok(svg.includes(`<${name} id="g">${inner}</${name}>`), svg)
    }
  for (const [given, kept] of [['FILL="red"', 'fill="red"'], ['fill="red" FILL="blue"', 'fill="red"'], ['FILL="red" fill="blue"', 'fill="red"'], ['ONCLICK="go()" fill="red"', 'fill="red"'], ['HREF="https://a.invalid/x" fill="red"', 'fill="red"'], ['STYLE="fill:url(https://a.invalid/x)" fill="red"', 'fill="red"']])
    for (const svg of [`<svg><path ${given} d="M0 0h9v9z"/></svg>`, `<svg><path ${given} d="M0 0h9v9z"></svg>`]) assert.equal(read(svg).replace('></path>', '/>'), `<path ${kept} d="M0 0h9v9z"/>`, svg)
  // both ways of writing one name in the same drawing, each used by its id
  const both = '<linearGradient id="a"><stop offset="0" stop-color="red"/></linearGradient><lineargradient id="b" href="#a"><STOP offset="1" stop-color="blue"/></lineargradient><rect fill="url(#a)"/><Rect fill="url(#b)"/>'
  const right = '<linearGradient id="a"><stop offset="0" stop-color="red"/></linearGradient><linearGradient id="b" href="#a"><stop offset="1" stop-color="blue"/></linearGradient><rect fill="url(#a)"/><rect fill="url(#b)"/>'
  assert.equal(read(`<svg>${both}</svg>`), right)
  assert.equal(read(`<svg>${right}</svg>`), right)
  assert.equal(read('<svg><lineargradient id="a"></linearGradient><path d="M0 0h9"/></svg>'), '<linearGradient id="a"></linearGradient><path d="M0 0h9"/>')
  assert.equal(read('<svg><A HREF="https://a.invalid/"><path d="M0 0h9"/></A></svg>'), '<path d="M0 0h9"/>')
})

test('a name is put right before it is checked: one that is refused is refused in any capitals, and nothing makes it another', () => {
  const ways = (name) => [name, name.toLowerCase(), name.toUpperCase(), name[0].toUpperCase() + name.slice(1), [...name].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join('')]
  for (const name of ['script', 'foreignObject', 'iframe', 'animate', 'set', 'animateTransform', 'feImage', 'metadata', 'handler', 'video', 'svg:script', 'h:script'])
    for (const written of ways(name)) for (const svg of [`<svg><${written} x="1">x</${written}><path d="M0 0h9"/></svg>`, `<svg><g><${written} x="1"/></g><path d="M0 0h9"/></svg>`]) assert.match(read(svg), /^(?:<g><\/g>)?<path d="M0 0h9"\/>$/, svg)
  // letters that only become ASCII ones when their capitals change are not those letters
  for (const written of ['\u017fcript', 'lin\u212aear', 'cl\u0130pPath', '\u017ftop', 'c\u0131rcle', 'lin\u0435arGradient']) for (const svg of [`<svg><${written} r="1">x</${written}><path d="M0 0h9"/></svg>`]) {
    let out
    try { out = read(svg) } catch (error) { out = error.name; assert.equal(error.constructor.name, 'SvgSanitizeError') }
    assert.ok(!/<(?!\/?path)/.test(out), `${svg} ${out}`)
  }
  for (const name of ['onclick', 'onload', 'onfocus', 'xlink:href', 'href', 'src', 'style', 'xml:base', 'formaction'])
    for (const written of ways(name)) for (const svg of [`<svg><path ${written}="javascript:go()" d="M0 0h9"/></svg>`, `<svg><path ${written}=javascript:go() d="M0 0h9"/></svg>`]) assert.equal(read(svg), '<path d="M0 0h9"/>', svg)
})

test('words that look like markup stay words', () => {
  const words = '&lt;path d="M0"&gt; &amp;lt;b&amp;gt;'
  assert.equal(read(`<svg><title>a & b</title><text>${words}</text><g aria-label="x>&lt;/g>&quot; y='1'"/></svg>`), `<title>a &amp; b</title><text>${words}</text><g aria-label="x&gt;&lt;/g&gt;&quot; y='1'"/>`)
  assert.equal(read('<svg><title>a & b</title><text><![CDATA[<b>&nbsp;]]></text></svg>'), '<title>a &amp; b</title><text>&lt;b&gt;&amp;nbsp;</text>')
})

test('a repaired drawing is held to the same list as any other', () => {
  for (const svg of ['<svg><path fill=url(//example.com/a) d=M0></svg>', '<svg><path fill="blue&" onclick=go() d=M0></svg>', '<svg><text>a & b</text><script src=//example.com/a></script></svg>', '<svg><foreignObject><p>example.com</svg>',
    '<svg><image HREF=//example.com/a /></svg>', '<svg><g STYLE="fill:url(//example.com/a)" a></g></svg>'])
    assert.doesNotMatch(read(svg), /example|onclick|script|foreign/i, svg)
})

test('a drawing that is cut off is refused', () => {
  for (const svg of ['', '<svg', '<svg><path d="M0', '<svg><path d="M0"', '<svg><!-- a', '<svg><![CDATA[ a', '<svg></g', '<div>a</div>', '<svg></svg><svg></svg>'])
    assert.throws(() => read(svg), { name: 'SvgSanitizeError' }, svg)
})

test('a comment or an instruction is never kept, wherever a reader sees its end', () => {
  for (const part of ['<!-- a -->', '<!-->b-->', '<!--->b-->', '<!-- --!>b-->', '<?a >b?>']) {
    const { svg, removed } = sanitizeExportSvg(`<svg>${part}<g/></svg>`)
    assert.ok(svg.endsWith('><g/></svg>'), part)
    assert.equal(removed.elements, 1, part)
  }
  assert.equal(sanitizeExportSvg('<?xml version="1.0"?><svg><g/></svg>').removed.elements, 0)
})

test('how deep a value nests is seen from its text', () => {
  for (const plain of ['', 'red', 'rgb(1,2,3)', 'translate(1 2) '.repeat(500), 'fill:url("#a");'.repeat(500), 'a{b:c(d)}'.repeat(500), '/* ((( */'.repeat(100), `"${'('.repeat(100)}"`, `${'('.repeat(30)}${')'.repeat(30)}`]) assert.equal(tooNested(plain), false, plain.slice(0, 40))
  for (const deep of ['var(--a,', 'a{', '[', '(")"', "(')'", '(]', '([)]', '(/*)*/', '{"}"\n}{']) assert.equal(tooNested(deep.repeat(40)), true, deep)
  assert.equal(loadsNothing('var(--a,'.repeat(40)), false)
  assert.equal(read(`<svg><path fill="${'var(--a,'.repeat(40)}" style="--b:${'{'.repeat(40)}" d="M0"/><style>${'a{'.repeat(40)}</style></svg>`), '<path d="M0"/>')
})

test('tags nested past any drawing\'s keep their shapes and lose the groups around them', () => {
  const out = read(`<svg>${'<g>'.repeat(5000)}${RED}${'</g>'.repeat(5000)}</svg>`)
  assert.equal(out.split('<g>').length - 1, 199)
  assert.ok(out.includes(RED))
})

test('a long broken drawing costs no more than its length', () => {
  for (const part of ['<g>', '<g', '& ', '&nbsp;', '<g a="', 'a ', '<!--', '<g><a></g></a>', '</g>', '<', '<![CDATA[', '<!doctype [', '<path>', '="']) {
    const long = `<svg>${part.repeat(Math.ceil(200_000 / part.length))}</svg>`
    const start = process.cpuUsage() // (its own work, however busy the machine is)
    try { read(long) } catch (error) { assert.equal(error.name, 'SvgSanitizeError', part) }
    const { user, system } = process.cpuUsage(start)
    assert.ok(user + system < 1e6, `${part}: ${Math.round((user + system) / 1000)} ms`)
  }
})

test('a deck\'s older drawing is repaired where it is shown, as text', () => {
  assert.match(slateDrawing(`<div><svg viewBox="0 0 9 9"><g hidden>&nbsp;${RED}</g></svg></div>`), /^<svg [^>]*><g hidden="">\u00a0<path fill="red" d="M0 0h9v9z"\/><\/g><\/svg>$/)
  assert.equal(slateDrawing('<p>words</p>'), '')
  assert.ok(!finish(repairedSvg('<svg><g a>')).includes('<g a>'))
})

test('a sheet is read by its name in any capitals, and its colors kept', () => {
  for (const name of ['style', 'STYLE', 'Style']) {
    const { svg, unstyled } = finish(readDrawing(`<svg xmlns="http://www.w3.org/2000/svg"><${name}>.a{fill:red}</${name}><path class="a" d="M0 0h9"/></svg>`, { pictures: 'linked' }))
    assert.match(svg, /<path[^>]*fill\s*[:=]\s*"?red/, name)
    assert.ok(!unstyled, name)
  }
})
