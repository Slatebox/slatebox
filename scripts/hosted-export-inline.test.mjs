// A hosted export link (Export › SVG/PNG › Copy hosted link) opens in the browser instead of
// downloading, and its address on the file store's domain runs nothing.
//
// 2026-12-02: the owner copied an SVG's hosted link (files.slatebox.com/<slate>_<ms>.svg) and the
// browser downloaded it: utils.getCloudLink stored every SVG with Content-Disposition: attachment,
// because the SVG came from the browser unchecked and an inline SVG on that domain could have run
// script. Now the server writes the SVG again from an allowlist (export-svg-sanitize.mjs) and stores
// only that, as an export (inline); a person's other files keep downloading; the CDN and the
// self-host's /files/ add nosniff and a strict policy to SVGs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { JSDOM } from 'jsdom'
import { SvgSanitizeError, safeStyle, sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { EXPORT_KIND, EXPORT_SVG_CSP, EXPORT_SVG_KEY, STORED_FILE_CSP, storedDisposition, storedFileHeaders } from '../web/app/server/common/stored-file-headers.mjs'
import { planFor, run } from './hosted-exports/inline-existing.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const clean = (svg) => sanitizeExportSvg(svg).svg
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const FONT = 'data:font/woff2;base64,d09GMgABAAAAAA=='

// What the engine's XMLSerializer writes (SVG.js names, arrow markers, a gradient, a note's text, a photo
// written into the file, the fonts written in as data).
const engineSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svgjs="http://svgjs.dev/svgjs" version="1.1" width="520" height="300" viewBox="-40 -40 520 300" preserveAspectRatio="xMidYMid meet" svgjs:data="{&quot;leading&quot;:&quot;1.3&quot;}">
<style>@font-face{font-family:"Inter";src:url("${FONT}") format("woff2")}.sb-note text{font-family:Inter,sans-serif}</style>
<defs><linearGradient id="sb-export-background" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#eef"/></linearGradient>
<marker id="arrow-1" markerWidth="10" markerHeight="10" refX="9" refY="3" orient="auto"><path d="M0,0 L0,6 L9,3 z" fill="#333"/></marker></defs>
<rect data-background="" x="-40" y="-40" width="520" height="300" fill="url(#sb-export-background)"/>
<g data-node-id="n1" class="sb-note" transform="translate(10 20)"><rect width="200" height="80" rx="8" style="fill: #ffd; stroke: rgb(0,0,0); stroke-width: 1.5px"/>
<text x="100" y="40" text-anchor="middle" font-size="14" xml:space="preserve"><tspan dy="0">Fish &amp; chips &lt;3</tspan><tspan x="100" dy="1.3em">“quoted”</tspan></text>
<image width="40" height="40" xlink:href="${PNG}" preserveAspectRatio="xMidYMid slice"/></g>
<path d="M210 60 C 260 60, 260 160, 300 160" stroke="#333" fill="none" marker-end="url(#arrow-1)" connectortype="line"/>
<use href="#arrow-1" x="5"/>
</svg>`

// Every element and attribute of the output, read by a browser's XML parser.
function parsed(svg) {
  const { window } = new JSDOM('')
  const doc = new window.DOMParser().parseFromString(svg, 'image/svg+xml')
  assert.equal(doc.getElementsByTagName('parsererror').length, 0, 'the output is well-formed XML')
  assert.equal(doc.documentElement.namespaceURI, 'http://www.w3.org/2000/svg')
  return doc
}

function assertDrawingOnly(svg) {
  const doc = parsed(svg)
  for (const el of doc.getElementsByTagName('*')) {
    assert.equal(el.namespaceURI, 'http://www.w3.org/2000/svg', `${el.localName} is an SVG element`)
    assert.ok(!['script', 'foreignObject', 'iframe', 'a', 'animate', 'set', 'animateMotion', 'animateTransform', 'feImage', 'object', 'embed'].includes(el.localName), el.localName)
    for (const attribute of el.attributes) {
      assert.doesNotMatch(attribute.localName, /^on/i, `${el.localName}@${attribute.name}`)
      if (attribute.localName === 'href') assert.match(attribute.value, /^(#|data:image\/)/, `${el.localName}@${attribute.name}=${attribute.value}`)
      assert.doesNotMatch(attribute.value.toLowerCase().replace(/\s/g, ''), /javascript:|url\((?!['"]?#)/, `${el.localName}@${attribute.name}`)
    }
  }
  return doc
}

test('the engine\'s export comes through whole: notes, text, lines, markers, gradients, its fonts and pictures as data', () => {
  const { svg, removed } = sanitizeExportSvg(engineSvg)
  const doc = assertDrawingOnly(svg)
  assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'))
  assert.equal(doc.documentElement.getAttribute('viewBox'), '-40 -40 520 300')
  assert.deepEqual([...doc.getElementsByTagName('tspan')].map((t) => t.textContent), ['Fish & chips <3', '“quoted”'])
  assert.equal(doc.getElementsByTagName('image')[0].getAttributeNS('http://www.w3.org/1999/xlink', 'href'), PNG)
  assert.equal(doc.getElementsByTagName('path')[1].getAttribute('marker-end'), 'url(#arrow-1)')
  assert.equal(doc.getElementsByTagName('rect')[0].getAttribute('fill'), 'url(#sb-export-background)')
  assert.match(doc.getElementsByTagName('style')[0].textContent, /@font-face\{font-family:"Inter";src:url\("data:font\/woff2;base64,/)
  assert.equal(doc.getElementsByTagName('use')[0].getAttribute('href'), '#arrow-1')
  assert.equal(doc.getElementsByTagName('g')[0].getAttribute('data-node-id'), 'n1')
  // Only SVG.js's own bookkeeping (svgjs:data) is left out.
  assert.deepEqual(removed, { elements: 0, attributes: 1 })
  // Written again, it is the same.
  assert.equal(clean(svg), svg)
})

test('a fill that points at a pattern or gradient whose id begins with a digit (the engine\'s UUIDs) is kept', () => {
  const uuid = '6F1E5363-3B64-4C2A-9E71-0D5B2A9C1F10'
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><pattern id="${uuid}" width="1" height="1"><image href="${PNG}" width="10" height="10"/></pattern><linearGradient id="9a-grad"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path d="M0 0H50V50Z" fill="url(#${uuid})"/><rect width="10" height="10" style="fill:url(#9a-grad)"/></svg>`
  const { svg: out, removed } = sanitizeExportSvg(svg)
  const doc = assertDrawingOnly(out)
  assert.equal(doc.getElementsByTagName('path')[0].getAttribute('fill'), `url(#${uuid})`)
  assert.match(doc.getElementsByTagName('rect')[0].getAttribute('style'), /fill:\s*url\(#9a-grad\)/)
  assert.deepEqual(removed, { elements: 0, attributes: 0 })
  // an address out is still refused, whatever it starts with
  assert.equal(safeStyle('fill:url(1.svg#x)'), false)
})

test('script, HTML, handlers, links out and animations never reach the stored file', () => {
  const hostile = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:h="http://www.w3.org/1999/xhtml" onload="alert(1)" ONLOAD="alert(2)">
<script>alert(3)</script><script xlink:href="https://evil.example/x.js"/>
<foreignObject width="100" height="100"><h:div><h:script>alert(4)</h:script><h:img src="x" onerror="alert(5)"/></h:div></foreignObject>
<h:iframe src="javascript:alert(6)"/><iframe src="https://evil.example"/>
<a xlink:href="javascript:alert(7)"><rect width="10" height="10" onclick="alert(8)" onmouseover="alert(9)"/></a>
<a href="jav&#x61;script:alert(10)"><text>link</text></a>
<animate attributeName="href" to="javascript:alert(11)"/><set attributeName="onclick" to="alert(12)"/>
<rect><set attributeName="href" to="javascript:alert(13)" begin="0s"/></rect>
<image href="https://evil.example/track.png"/><image xlink:href="data:text/html;base64,PHNjcmlwdD4="/><image href="javascript:alert(14)"/>
<use href="https://evil.example/sprite.svg#x"/><use xlink:href="data:image/svg+xml;base64,AAAA#x"/>
<filter id="f"><feImage href="https://evil.example/x.png"/></filter>
<rect fill="url(https://evil.example/x#y)" style="fill:url(https://evil.example/a)" cursor="url(https://evil.example/c.cur), auto"/>
<rect style="background:url(&quot;javascript:alert(15)&quot;)" filter="url('#f')"/>
<style>@import url(https://evil.example/x.css);</style>
<style>rect{fill:url(https://evil.example/leak)}</style>
<style>rect{background:\\75 rl(https://evil.example)}</style>
<style>rect{background-image:image-set("https://evil.example/x.png" 1x)}</style>
<metadata><h:script>alert(16)</h:script></metadata>
<g xml:base="https://evil.example/" xlink:title="t" ev:event="click" xmlns:ev="http://www.w3.org/2001/xml-events"><rect width="1" height="1"/></g>
<text>&lt;script&gt;alert(17)&lt;/script&gt;</text>
</svg>`
  const { svg, removed } = sanitizeExportSvg(hostile)
  const doc = assertDrawingOnly(svg)
  assert.doesNotMatch(svg, /alert\((?!17)|evil\.example|<script|foreignObject|<iframe|xml-events|xml:base/i)
  // An <a> keeps what it holds; the escaped "script" text stays text.
  assert.equal(doc.getElementsByTagName('text')[0].textContent, 'link')
  assert.equal(doc.getElementsByTagName('text')[1].textContent, '<script>alert(17)</script>')
  assert.match(svg, /&lt;script&gt;alert\(17\)&lt;\/script&gt;/)
  assert.equal(doc.getElementsByTagName('style').length, 0, 'no sheet that loads or imports anything is kept')
  assert.equal(doc.querySelector('rect[filter]').getAttribute('filter'), "url('#f')")
  assert.ok(removed.elements >= 15 && removed.attributes >= 12, JSON.stringify(removed))
})

test('another namespace cannot turn the root or an element into HTML', () => {
  for (const svg of [
    '<svg xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script><rect width="1" height="1"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><g xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script><img src="x" onerror="alert(2)"/></g></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:svg="http://www.w3.org/2000/svg"><svg:script>alert(1)</svg:script></svg>',
  ]) {
    const out = clean(svg)
    assertDrawingOnly(out)
    assert.doesNotMatch(out, /alert|<img|xhtml/, out)
  }
})

test('what is not one plain SVG document is refused, never stored', () => {
  for (const [why, svg] of [
    ['a DOCTYPE (entities)', '<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>'],
    ['an undefined entity', '<svg xmlns="http://www.w3.org/2000/svg"><text>&nbsp;</text></svg>'],
    ['an HTML page', '<html><body><script>alert(1)</script></body></html>'],
    ['not closed', '<svg xmlns="http://www.w3.org/2000/svg"><g>'],
    ['mismatched', '<svg xmlns="http://www.w3.org/2000/svg"><g></text></svg>'],
    ['two roots', '<svg xmlns="http://www.w3.org/2000/svg"></svg><svg></svg>'],
    ['text after the root', '<svg xmlns="http://www.w3.org/2000/svg"></svg>tail'],
    ['an unquoted attribute', '<svg xmlns="http://www.w3.org/2000/svg"><rect width=1/></svg>'],
    ['a repeated attribute', '<svg xmlns="http://www.w3.org/2000/svg"><rect x="1" x="2"/></svg>'],
    ['a < in a value', '<svg xmlns="http://www.w3.org/2000/svg"><rect class="<a>"/></svg>'],
    ['a NUL', '<svg xmlns="http://www.w3.org/2000/svg"><text>\u0000</text></svg>'],
    ['a reference to a NUL', '<svg xmlns="http://www.w3.org/2000/svg"><text>&#0;</text></svg>'],
    ['empty', '   '],
  ]) {
    assert.throws(() => sanitizeExportSvg(svg), SvgSanitizeError, why)
  }
})

test('the xml-stylesheet instruction and comments are dropped; values are written escaped', () => {
  const out = clean('<?xml version="1.0"?><?xml-stylesheet href="https://evil.example/x.css"?><!-- hi --><svg xmlns="http://www.w3.org/2000/svg"><rect class="a&quot;b&amp;c&gt;" aria-label=\'say "hi"\'/><text><![CDATA[1 < 2 & <b>]]></text></svg>')
  assert.doesNotMatch(out, /stylesheet|evil|<!--/)
  const doc = parsed(out)
  assert.equal(doc.getElementsByTagName('rect')[0].getAttribute('class'), 'a"b&c>')
  assert.equal(doc.getElementsByTagName('rect')[0].getAttribute('aria-label'), 'say "hi"')
  assert.equal(doc.getElementsByTagName('text')[0].textContent, '1 < 2 & <b>')
})

test('a style loads only data fonts and pictures and names only the file\'s own elements', () => {
  assert.equal(safeStyle(`@font-face{font-family:X;src:url(${FONT}) format("woff2"),url('data:application/font-woff;base64,AAAA')}`), true)
  assert.equal(safeStyle('fill:url(#g);stroke:#000'), true)
  for (const css of ['fill:url(https://x)', 'fill:url(//x)', '@import "x.css"', 'width:expression(alert(1))', 'background:url(data:text/html;base64,AA)',
    'x:url(#a) url(http://x)', 'fill:\\75rl(x)', '-moz-binding:url(#x)', 'b:image-set("x" 1x)', 'b:image("https://x/a.png")', 'b:-webkit-image("x")', '@font-face{src:src("https://x/f.woff2")}', 'behavior: url(#x)', 'a:url(java\tscript:x)']) {
    assert.equal(safeStyle(css), false, css)
  }
  // An attribute value loads nothing by a string either.
  const out = clean('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="image(&quot;https://evil.example/a.png&quot;)" mask="src(\'https://evil.example/m\')" width="2"/></svg>')
  assert.doesNotMatch(out, /evil|image\(|src\(/)
  assert.match(out, /<rect width="2"\/>/)
})

test('how a stored file is served: an export opens, a person\'s file other than a picture downloads', () => {
  assert.equal(storedDisposition({ contentType: 'image/svg+xml', kind: EXPORT_KIND }), 'inline')
  assert.equal(storedDisposition({ contentType: 'image/png', kind: EXPORT_KIND }), 'inline')
  assert.equal(storedDisposition({ contentType: 'application/pdf', kind: EXPORT_KIND }), 'inline')
  assert.equal(storedDisposition({ contentType: 'image/png' }), undefined, 'an uploaded picture is shown, as before')
  assert.equal(storedDisposition({ contentType: 'image/jpeg; charset=binary' }), undefined)
  for (const contentType of ['image/svg+xml', 'application/pdf', 'text/plain; charset=utf-8', 'text/html', 'application/octet-stream', undefined]) {
    assert.equal(storedDisposition({ contentType }), 'attachment', String(contentType))
  }
  assert.equal(storedDisposition({ contentType: 'text/html', kind: EXPORT_KIND }), 'attachment', 'an export is only a picture or a PDF')

  const exportSvg = storedFileHeaders({ contentType: 'image/svg+xml', contentDisposition: 'inline', kind: EXPORT_KIND, length: 9 })
  assert.deepEqual(exportSvg, { 'Content-Type': 'image/svg+xml', 'Content-Length': 9, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': EXPORT_SVG_CSP, 'Cache-Control': 'private, max-age=3600' })
  assert.equal(EXPORT_SVG_CSP, "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox")
  // An SVG that is not a sanitized export (an older one, metadata without the mark): bytes to download.
  for (const file of [{ contentType: 'image/svg+xml' }, { contentType: 'image/svg+xml', contentDisposition: 'inline' }, { contentType: 'image/svg+xml', kind: EXPORT_KIND, contentDisposition: 'attachment' }]) {
    const h = storedFileHeaders({ ...file, length: 1 })
    assert.equal(h['Content-Type'], 'application/octet-stream', JSON.stringify(file))
    assert.equal(h['Content-Disposition'], 'attachment')
    assert.equal(h['X-Content-Type-Options'], 'nosniff')
  }
  const photo = storedFileHeaders({ contentType: 'image/png', length: 1 })
  assert.equal(photo['Content-Disposition'], undefined)
  assert.equal(photo['Content-Security-Policy'], STORED_FILE_CSP)
  assert.equal(storedFileHeaders({ contentType: 'application/pdf', length: 1 })['Content-Disposition'], 'attachment')
  assert.equal(storedFileHeaders({ contentType: 'application/pdf', contentDisposition: 'inline', kind: EXPORT_KIND, length: 1 })['Content-Disposition'], undefined)
  assert.equal(storedFileHeaders({ contentType: 'text/plain', length: 1 })['Content-Disposition'], 'attachment')
  assert.equal(storedFileHeaders({ contentType: 'text/html', length: 1 })['Content-Type'], 'application/octet-stream')
})

test('the CDN function adds nosniff to every file, the export policy to every SVG and a sandbox to everything but a PDF', () => {
  const source = read('scripts/hosted-exports/files-headers.cloudfront.js')
  const context = {}
  vm.runInNewContext(`${source}\nthis.handler = handler`, context)
  const respond = (type) => context.handler({ response: { statusCode: 200, headers: type ? { 'content-type': { value: type } } : {} } }).headers
  const svg = respond('image/svg+xml')
  assert.equal(svg['x-content-type-options'].value, 'nosniff')
  assert.equal(svg['content-security-policy'].value, EXPORT_SVG_CSP)
  assert.equal(respond('image/svg+xml; charset=utf-8')['content-security-policy'].value, EXPORT_SVG_CSP)
  const pdf = respond('application/pdf')
  assert.equal(pdf['x-content-type-options'].value, 'nosniff')
  assert.equal(pdf['content-security-policy'], undefined, 'a sandboxed PDF does not open in Chrome')
  // Everything else is sandboxed: any XML type can hold XHTML script, and an old object may have any type.
  for (const type of ['image/png', 'text/html', 'text/plain', 'application/xml', 'application/xhtml+xml', 'application/rss+xml', 'application/vnd.evil+xml', 'APPLICATION/X-ANYTHING', 'application/octet-stream', undefined]) {
    const h = respond(type)
    assert.equal(h['x-content-type-options'].value, 'nosniff', String(type))
    assert.equal(h['content-security-policy'].value, "default-src 'none'; sandbox", String(type))
  }
  // cloudfront-js-2.0 takes plain functions; no import, export or module syntax.
  assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), /\bimport\b|\bexport\b|require\(/)
})

test('the one-off over existing SVG links: a dry run writes nothing; --apply rewrites only export SVGs, sanitized, conditionally', async () => {
  const hostileOld = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="5" height="5"/><script>alert(2)</script></svg>'
  const objects = {
    'eeeeeeeeeeeeeeeee_1796258785886.svg': { head: { ContentType: 'image/svg+xml', ContentLength: 120, ETag: '"e1"', ServerSideEncryption: 'AES256', Metadata: {} }, body: hostileOld },
    'aaaaaaaaaaaaaaaaa_1796258785000.svg': { head: { ContentType: 'image/svg+xml', ContentLength: 50, ETag: '"e2"', Metadata: { 'slatebox-kind': 'export' } }, body: '<svg/>' },
    'bbbbbbbbbbbbbbbbb_1796258785001.svg': { head: { ContentType: 'image/svg+xml', ContentLength: 50, ETag: '"e3"', Metadata: {} }, body: '<!DOCTYPE svg><svg></svg>' },
    'ccccccccccccccccc_1796258785002.svg': { head: { ContentType: 'application/octet-stream', ContentLength: 50, Metadata: {} }, body: '<svg/>' },
    'ddddddddddddddddd_1796258785003.png': { head: { ContentType: 'image/png' } },
    'logo.svg': { head: { ContentType: 'image/svg+xml' } },
  }
  const fake = () => {
    const puts = []
    const gets = []
    return {
      puts,
      gets,
      async* listRoot() { yield* Object.keys(objects) },
      head: async (key) => objects[key].head,
      get: async (key) => { gets.push(key); return Buffer.from(objects[key].body) },
      put: async (input) => { puts.push(input) },
      invalidate: async (paths) => { puts.push({ invalidated: paths }) },
    }
  }
  const quiet = () => {}
  const dry = fake()
  const dryRun = await run({ s3: dry, bucket: 'b', log: quiet })
  assert.equal(dry.puts.length, 0)
  assert.deepEqual(dryRun.counts, { listed: 6, candidates: 4, rewritten: 0, wouldRewrite: 1, skipped: 2, unreadable: 1, failed: 0 })
  assert.deepEqual(dry.gets, ['eeeeeeeeeeeeeeeee_1796258785886.svg', 'bbbbbbbbbbbbbbbbb_1796258785001.svg'], 'only candidates are read')

  const live = fake()
  const applied = await run({ s3: live, bucket: 'b', apply: true, invalidate: true, cloudUrl: 'https://files.example.com', log: quiet })
  assert.deepEqual(applied.written, ['eeeeeeeeeeeeeeeee_1796258785886.svg'])
  const [put, cdn] = live.puts
  assert.equal(put.Key, 'eeeeeeeeeeeeeeeee_1796258785886.svg')
  assert.equal(put.ContentDisposition, 'inline')
  assert.equal(put.ContentType, 'image/svg+xml')
  assert.equal(put.CacheControl, 'public, max-age=86400')
  assert.deepEqual(put.Metadata, { 'slatebox-kind': 'export' })
  assert.equal(put.IfMatch, '"e1"')
  assert.equal(put.ServerSideEncryption, 'AES256')
  assert.doesNotMatch(put.Body.toString(), /alert|onload|script/)
  assert.match(put.Body.toString(), /<rect width="5" height="5"\/>/)
  assert.deepEqual(cdn, { invalidated: ['/eeeeeeeeeeeeeeeee_1796258785886.svg'] })

  assert.equal(planFor({ key: '2026/11/19/u_abc_def.svg', head: { ContentType: 'image/svg+xml' } }).action, 'skip', 'a person\'s upload is never touched')
  // The owner's link of 2026-12-02 is one.
  assert.ok(EXPORT_SVG_KEY.test('btZBFDrKCQGCujehB_1796258785886.svg'))
})

test('source: the hosted SVG link is stored only as the sanitized export; nothing else picks its own disposition', () => {
  const links = read('web/app/server/methods/cloudLinks.js')
  assert.match(links, /storeExport\(\{ body: svg, key: `\$\{slateId\}_\$\{Date\.now\(\)\}\.svg`, contentType: 'image\/svg\+xml', onRead \}\)/)
  assert.doesNotMatch(links, /contentDisposition|'attachment'/)
  assert.match(links, /err instanceof SvgSanitizeError\) throw new Meteor\.Error\('invalid-image'/)
  const store = read('web/app/server/common/fileStore.js')
  assert.match(store, /export function storeFile\(\{ body, key, contentType \}\) \{\n {2}return writeFile\(\{ body, key, contentType \}\)/)
  assert.match(store, /const \{ svg \} = await inTurns\(readExportSvg\([^\n]*\n\s+const written = writeFile\(\{ body: Buffer\.from\(svg, 'utf8'\)/)
  assert.match(store, /const contentDisposition = storedDisposition\(\{ contentType, kind \}\)/)
  assert.match(read('web/app/server/common/s3Utils.js'), /Metadata: \{ \[KIND_METADATA\]: kind \}/)
  assert.match(read('web/app/server/sbImages.js'), /res\.writeHead\(200, storedFileHeaders\(\{ \.\.\.file, length: file\.bytes\.length \}\)\)/)
  // No caller hands the store a disposition of its own.
  for (const file of ['web/app/server/sbImages.js', 'web/app/server/actions/mount.js', 'web/app/server/media/meteor.js', 'web/app/server/methods/presentations.js', 'web/app/server/methods/stabilityai.js', 'web/app/server/team-export/meteor.js', 'enterprise/server/meteor.js']) {
    assert.doesNotMatch(read(file), /contentDisposition/, file)
  }
  // Copy link in the Export window is the slate's link for anyone, which can be turned off; it makes no hosted file of its own.
  const dialog = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.doesNotMatch(dialog, /getCloudLink/)
  assert.match(dialog, /onPngLink=\{\(\) => setLinkTo\('png'\)\}[\s\S]*onSvgLink=\{\(\) => setLinkTo\('svg'\)\}/)
  // The browser writes the photos into the pictures it sends for that link, so they show them.
  assert.match(read('web/app/imports/api/client/sharedLinks.js'), /withPictures\(await slateSvg\(engine\), engine, \{ pictures \}\)[\s\S]{0,200}methods\.sharedLinks\.setPictures/)
})
