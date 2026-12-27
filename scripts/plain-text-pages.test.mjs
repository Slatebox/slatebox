// What people type is shown as words, never read as a page's markup: the confirm dialog, the presenter's drawing of a
// slate, a note's web link, and a list of the places that put markup into a page, each with why that is safe. A new
// place fails here until someone has looked at it and added it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { followWebLink, movedHere, webAddress } from '../web/app/imports/api/common/web-link.mjs'
import { slateDrawing } from '../web/app/imports/ui/components/presentations/slateDrawing.mjs'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')

// ---------------------------------------------------------------- places that put markup into a page

const RAW = /dangerouslySetInnerHTML|\b__html\b|\.(?:inner|outer)HTML\s*\+?=(?!=)|\[\s*['"](?:inner|outer)HTML['"]\s*\]|insertAdjacentHTML|setHTMLUnsafe|parseHTMLUnsafe|createContextualFragment|document\.write(?:ln)?\(|\bsrc[Dd]oc\b/g

// file: how many times the pattern appears in its code, and why each is safe.
const REVIEWED = {
  'web/app/imports/ui/router.vendor.mjs': [2, 'React Router’s own scroll script, escaped; the app never renders it'],
  'web/app/imports/ui/components/BrandPreviewSlate.jsx': [1, 'empties the preview’s element'],
  'web/app/imports/ui/components/DrawLinkDrawing.jsx': [1, 'empties the drawing’s element'],
  'web/app/imports/ui/components/infographics/VariantPreview.jsx': [1, 'empties the preview’s element'],
  'web/app/imports/ui/components/brand/BrandPreview.jsx': [2, 'a copy of the sample slate the engine drew on this page (our words)'],
  'web/app/imports/ui/components/library/LibraryView.jsx': [2, 'the library’s own loop pictures, static files of this repo'],
  'web/app/imports/ui/components/learn/coursePage/CourseHeroArt.jsx': [2, 'our illustration kit; a course’s palette goes in as #rrggbb only (kit paintTokens)'],
  'web/app/imports/ui/components/presentations/BasePresent.jsx': [2, 'the slate’s drawing, written again from an allowlist (slateDrawing.mjs)'],
  'web/app/imports/ui/pages/admin/AdminEmail.jsx': [1, 'an archived email in a frame with no permissions and a policy that loads only our own pictures (tested below)'],
  'web/app/imports/ui/pages/Classes.jsx': [1, 'the sign-in cards’ print window: names go through esc()'],
}

function* sources(dir) {
  for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const path = `${dir}${entry.name}`
    if (entry.isDirectory()) yield* sources(`${path}/`)
    else if (/\.(?:m?js|cjs|jsx|tsx?)$/.test(entry.name) && !/\.(?:test|spec)\.m?js$/.test(entry.name)) yield path
  }
}
// The code without its comments (a comment may name the pattern).
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(])\/\/.*$/gm, '$1')

test('markup goes into a page only in the reviewed places', () => {
  const found = {}
  for (const dir of ['web/app/client/', 'web/app/imports/', 'enterprise/client/', 'enterprise/common/']) {
    for (const path of sources(dir)) {
      const count = (code(read(path)).match(RAW) || []).length
      if (count) found[path] = count
    }
  }
  assert.deepEqual(found, Object.fromEntries(Object.entries(REVIEWED).map(([path, [count]]) => [path, count])),
    'A place that puts markup into a page was added or removed. Show words as React text; if markup is really needed, make sure nothing a person typed can reach it, and add it to REVIEWED with the reason.')
})

// The archive takes links out of an email's copy (email/outbox.mjs), not every way to load something: the frame's
// policy is what keeps opening one from asking an outside address for anything.
test('an archived email opens in a frame with no permissions, and loads nothing but our own pictures', () => {
  const page = code(read('web/app/imports/ui/pages/admin/AdminEmail.jsx'))
  assert.deepEqual(page.match(/<iframe[^>]*>/g)?.map((tag) => [/ sandbox=""/.test(tag), / referrerPolicy="no-referrer"/.test(tag), / srcDoc=\{source\}/.test(tag)]), [[true, true, true]])
  const policy = page.match(/const policy = "([^"]*)"/)?.[1]
  assert.deepEqual(policy?.split('; ').sort(), ["base-uri 'none'", "default-src 'none'", "form-action 'none'",
    'img-src https://app.slatebox.com/tips/ https://app.slatebox.com/brand/', "style-src 'unsafe-inline'"])
  // first in the document, so nothing in the email comes before it
  assert.ok(page.includes(`const source = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + (message.html || '')`))
})

test('the check sees each way of putting markup into a page', () => {
  for (const line of ['<p dangerouslySetInnerHTML={{ __html: name }} />', 'el.innerHTML = name', 'el.innerHTML += name', "el['innerHTML'] = name", 'el.outerHTML = name',
    "el.insertAdjacentHTML('beforeend', name)", 'document.write(name)', 'range.createContextualFragment(name)', '<iframe srcDoc={name} />', 'el.setHTMLUnsafe(name)']) {
    assert.ok(code(line).match(RAW), line)
  }
  for (const line of ['const html = el.outerHTML', 'if (el.innerHTML === html) return', '// never dangerouslySetInnerHTML']) assert.equal(code(line).match(RAW), null, line)
})

test('a dialog’s message is words or React nodes, with no markup or escapes written into it', () => {
  const confirm = read('web/app/imports/ui/common/confirm/Confirm.jsx')
  assert.match(confirm, /data-confirm-message=""[\s\S]{0,160}>\s*\{message\}\s*<\/Typography>/)
  let callers = 0
  for (const dir of ['web/app/imports/', 'enterprise/client/']) {
    for (const path of sources(dir)) {
      const text = code(read(path))
      for (const call of text.split('confirmService.show(').slice(1)) {
        callers += 1
        const words = [...call.slice(0, 900).matchAll(/message: (`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*'|escapeHtml)/g)].map((m) => m[1])
        for (const word of words) assert.doesNotMatch(word, /<\/?[a-z][^>]*>|&(?:#\d+|[a-z]+);|^escapeHtml/i, `${path}: ${word.slice(0, 80)}`)
      }
    }
  }
  assert.ok(callers > 20, `only ${callers} callers read`)
})

// ---------------------------------------------------------------- a note's web link

test('a note’s link opens only an address that is a page, a mail or a call', () => {
  const here = 'https://app.slatebox.com/canvas/abcd'
  assert.equal(webAddress('https://example.com/a?b=1', here), 'https://example.com/a?b=1')
  assert.equal(webAddress(' http://example.com ', here), 'http://example.com/')
  assert.equal(webAddress('/canvas/efgh', here), 'https://app.slatebox.com/canvas/efgh')
  assert.equal(webAddress('mailto:a@example.com', here), 'mailto:a@example.com')
  assert.equal(webAddress('tel:+15550100', here), 'tel:+15550100')
  for (const data of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', '\u0001javascript:alert(1)', 'data:text/html,<b>x</b>', 'blob:https://app.slatebox.com/1', 'file:///etc/hosts', 'vbscript:x', 'about:blank', '', '  ', null, 7, {}]) {
    assert.equal(webAddress(data, here), null, String(data))
  }
})

test('the engine is told a web link was followed, also when it was not opened', () => {
  const opened = []
  const win = { location: { href: 'https://app.slatebox.com/canvas/abcd' }, open: (...args) => { opened.push(args); return null } }
  assert.equal(followWebLink({ show: true, type: 'url', data: 'https://example.com/' }, win), true)
  assert.deepEqual(opened, [['https://example.com/', '_blank', 'noopener']])
  assert.equal(followWebLink({ show: true, type: 'url', data: 'javascript:alert(1)' }, win), true)
  assert.equal(opened.length, 1)
  for (const link of [null, {}, { type: 'externalSlate', data: 'abcd' }, { type: 'currentSlate' }]) assert.equal(followWebLink(link, win), false)
})

test('a slate at another server is asked for here first, in a tab opened at once; every other link opens as it did', async () => {
  const opened = []
  const page = { opener: 1, location: { replace: (to) => { opened.push(to); page.done?.() } } }
  const win = { location: { href: 'https://app.slatebox.com/canvas/abcd' }, open: (...args) => { opened.push(args[0]); return page } }
  const follow = async (data, ask) => {
    opened.length = 0
    const went = new Promise((done) => { page.done = done })
    movedHere.ask = ask
    followWebLink({ type: 'url', data }, win)
    if (opened[0] === 'about:blank') await went
    return [...opened]
  }
  const old = 'https://slates.acme.test/canvas/0123456789?note=1'
  try {
    assert.deepEqual(await follow(old, async (address) => address === old && '/canvas/0123456789?note=1'), ['about:blank', 'https://app.slatebox.com/canvas/0123456789?note=1'])
    assert.equal(page.opener, null)
    for (const answer of [async () => null, async () => { throw new Error('offline') }, () => { throw new Error('offline') }, async () => 'https://evil.example/canvas/0123456789', async () => '//evil.example']) assert.deepEqual(await follow(old, answer), ['about:blank', old])
    // closed before the answer: nothing more is opened, and nothing fails unheard
    const failures = []
    const heard = (error) => failures.push(error)
    process.on('unhandledRejection', heard)
    movedHere.ask = async () => null
    followWebLink({ type: 'url', data: old }, { location: win.location, open: () => ({ opener: {}, closed: true, location: null }) })
    await new Promise((done) => { setTimeout(done, 20) })
    process.off('unhandledRejection', heard)
    assert.deepEqual(failures, [])
    const never = () => assert.fail('asked')
    for (const data of ['https://example.com/', 'https://app.slatebox.com/canvas/0123456789', 'https://slates.acme.test/canvas/0123456789a', 'https://slates.acme.test/present/0123456789']) assert.deepEqual(await follow(data, never), [data])
  } finally { movedHere.ask = null }
})

test('a page asks its own server where such a slate is, by the method the server has', async () => {
  const old = 'https://slates.acme.test/canvas/0123456789?note=1', asked = [], opened = [], had = Object.getOwnPropertyDescriptor(globalThis, 'Meteor')
  const web = async (as) => import(`../web/app/imports/api/common/web-link.mjs?${as}`)
  globalThis.Meteor = { callAsync: async (...args) => { asked.push(args); return '/canvas/0123456789?note=1' } }
  try {
    const page = await web('page')
    await new Promise((done) => {
      page.followWebLink({ type: 'url', data: old }, { location: { href: 'https://app.slatebox.com/canvas/abcd' }, open: (to) => {
        opened.push(to)
        if (to !== 'about:blank') done()
        return { location: { replace: (there) => { opened.push(there); done() } } }
      } })
    })
  } finally {
    if (had) Object.defineProperty(globalThis, 'Meteor', had)
    else delete globalThis.Meteor
  }
  assert.deepEqual(asked, [['slates.movedHere', old]])
  assert.deepEqual(opened, ['about:blank', 'https://app.slatebox.com/canvas/0123456789?note=1'])
  assert.match(read('web/app/server/team-export/meteor.js'), /\[CONSTANTS\.methods\.slates\.movedHere\]\(address\)/)
  assert.equal((await web('no-server')).movedHere.ask, null, 'without a server the link opens as it stands')
})

test('every slate drawn in the app follows its links through it', () => {
  for (const path of ['pages/Canvas.jsx', 'components/DrawLinkDrawing.jsx', 'components/infographics/VariantPreview.jsx', 'components/slate/SlateSnapshots.jsx', 'components/library/LibraryLiveSlate.jsx', 'components/presentations/livePresenter.mjs']) {
    assert.match(read(`web/app/imports/ui/${path}`), /followWebLink\(link\)/, path)
  }
})

// ---------------------------------------------------------------- the presenter's drawing

const dom = new JSDOM('')
const browser = { Parser: dom.window.DOMParser, Serializer: dom.window.XMLSerializer }
const svg = (inside, attributes = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 400 300"${attributes}>${inside}</svg>`

// What a page makes of the drawing: nothing that runs, loads a page's code or leaves the page.
const DRAWS = new Set(['svg', 'g', 'defs', 'title', 'desc', 'symbol', 'use', 'switch', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'textPath', 'image', 'img',
  'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker', 'filter', 'style'])
function assertInert(html, why) {
  const page = new JSDOM(`<div id="d">${html}</div>`).window.document
  for (const el of page.querySelectorAll('#d *, body > *:not(#d)')) {
    assert.ok(DRAWS.has(el.localName) || /^fe[A-Z]/.test(el.localName), `${why}: <${el.localName}>`)
    for (const { name, value } of el.attributes) {
      assert.doesNotMatch(name, /^on|srcdoc|^formaction$/i, `${why}: ${name}`)
      assert.doesNotMatch(value.replace(/[\u0000- ]/g, ''), /^(?:javascript|vbscript|data:text)/i, `${why}: ${name}="${value}"`)
    }
  }
}

test('a deck’s drawing keeps what a slate is drawn with', () => {
  const drawn = svg('<g data-node-id="a" class="node" transform="translate(5 5)" style="opacity: 0.9;"><path d="M0 0h10v10z" fill="url(#p1)" filter="url(&quot;#f&quot;)"/>'
    + '<text x="1" y="2" font-family="Roboto"><tspan dy="0">Salt &amp; pepper &lt;3</tspan></text>'
    + '<image href="https://files.slatebox.com/2026/a.png" width="10" height="10"/><image xlink:href="/files/b.png"/><image href="data:image/png;base64,AAAA"/><image href="data:image/svg+xml;utf8,%3Csvg%3E"/></g>'
    + '<defs><linearGradient id="p1"><stop offset="0" stop-color="#fff"/></linearGradient></defs>', ' style="width: 400px; background-color: transparent;"')
  const html = slateDrawing(drawn, browser)
  assert.ok(html.startsWith('<svg '))
  for (const part of ['data-node-id="a"', 'class="node"', 'transform="translate(5 5)"', 'opacity: 0.9', 'fill="url(#p1)"', 'filter="url(&quot;#f&quot;)"', 'Salt &amp; pepper &lt;3', 'href="https://files.slatebox.com/2026/a.png"', 'href="/files/b.png"',
    'data:image/png;base64,AAAA', 'data:image/svg+xml;utf8,%3Csvg%3E', 'linearGradient id="p1"', 'width: 400px']) assert.ok(html.includes(part), part)
  assertInert(html, 'a plain drawing')
  // the same reader for a hosted file takes pictures written into the file only, as before
  assert.doesNotMatch(sanitizeExportSvg(drawn).svg, /files\.slatebox\.com|\/files\//)
})

test('an old drawing stored as a page’s markup is read too', () => {
  const html = slateDrawing('<svg viewBox="0 0 10 10"><g data-node-id="a" hidden><text>A&nbsp;B</text><rect width=10 height=10></g></svg>', browser)
  assert.match(html, /data-node-id="a"/)
  assert.match(html, /A\u00a0B/)
  assert.match(html, /<rect width="10" height="10"/)
  for (const nothing of [undefined, null, '', '  ', 7, '<p>not a drawing</p>', '<svg']) assertInert(slateDrawing(nothing, browser), String(nothing))
})

test('nothing but drawing is left of a deck’s drawing', () => {
  const X = 'window.x=1'
  const inside = {
    script: `<script>${X}</script>`, 'script, another prefix': `<svg:script>${X}</svg:script>`, 'script by address': '<script href="https://example.com/x.js"/>',
    'event attribute': `<image href="x" onerror="${X}"/>`, 'after a slash': `<image/href="x"/onerror="${X}"/>`, 'after a quote': `<image href="x"onerror="${X}"/>`, 'upper case': `<image href="x" ONERROR="${X}"/>`,
    'an HTML picture': `<img src="x" onerror="${X}">`, 'an HTML picture, closed': `<img src="x" onerror="${X}"/>`, 'in foreignObject': `<foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="${X}"/></body></foreignObject>`,
    'a frame': '<iframe src="javascript:1"/>', 'a frame’s page': '<iframe srcdoc="&lt;script&gt;1&lt;/script&gt;"/>', 'object and embed': '<object data="x"/><embed src="x"/>',
    'a link': '<a href="javascript:1"><text>x</text></a>', 'a link, entity': '<a href="javascript&#58;1"><text>x</text></a>', 'a link, named entity': '<a href="javascript&colon;1"><text>x</text></a>', 'a link, tab': '<a xlink:href="java&#9;script:1"><text>x</text></a>',
    'set': `<set attributeName="onmouseover" to="${X}"/>`, 'animate a link': '<a><animate attributeName="href" values="javascript:1"/><text>x</text></a>',
    'use, outside': '<use href="https://example.com/x.svg#a"/>', 'use, data': '<use href="data:image/svg+xml,&lt;svg id=\'a\'/&gt;#a"/>',
    'desc holds HTML': `<desc><img src="x" onerror="${X}"/><base href="https://example.com/"/><link rel="stylesheet" href="https://example.com/x.css"/><meta http-equiv="refresh" content="0"/></desc>`,
    'title holds HTML': `<title><img src="x" onerror="${X}"/><base href="https://example.com/"/></title>`,
    'desc, then a style that closes itself': `<desc><style>a{}&lt;/style&gt;&lt;img src=x onerror=${X}&gt;</style></desc>`, 'style, CDATA': `<style><![CDATA[</style><img src=x onerror=${X}>]]></style>`,
    'desc, then an attribute that closes it': `<desc><style><g id="&lt;/style&gt;&lt;img src=x onerror=${X}&gt;"/></style></desc>`, 'title, attribute': `<title><g id="&lt;/title&gt;&lt;img src=x onerror=${X}&gt;"/></title>`,
    'style, outside': '<style>@import url(https://example.com/x.css);</style>', 'a comment that ends early': `<!--><img src=x onerror=${X}>-->`, 'CDATA': `<![CDATA[<img src=x onerror=${X}>]]>`,
    'another page’s part': `<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=x onerror=${X}&gt;"/></style></mglyph></table></mtext></math>`,
    'HTML after the drawing': `</svg><img src=x onerror=${X}><svg>`, 'noscript': `<noscript><p title="&lt;/noscript&gt;&lt;img src=x onerror=${X}&gt;"/></noscript>`, 'textarea': `<textarea><g id="</textarea><img src=x onerror=${X}>"/></textarea>`,
  }
  for (const [why, part] of Object.entries(inside)) {
    const html = slateDrawing(svg(`<rect width="4" height="4"/>${part}`), browser)
    assertInert(html, why)
  }
  for (const attributes of [` onload="${X}"`, `/onload="${X}"`, ' xml:base="javascript:1"', ' style="background: url(https://example.com/x)"']) {
    const html = slateDrawing(svg('<rect width="4" height="4"/>', attributes), browser)
    assertInert(html, attributes)
    assert.doesNotMatch(html, /example\.com|onload|xml:base/)
  }
  assertInert(slateDrawing(`<!DOCTYPE svg [<!ENTITY x "<image href='x' onerror='${X}'/>">]>${svg('&x;')}`, browser), 'a DOCTYPE')
  assertInert(slateDrawing(`<img src=x onerror=${X}>${svg('<rect/>')}`, browser), 'markup before the drawing')
})
