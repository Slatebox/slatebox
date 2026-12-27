// An SVG is written again before it is drawn (server/common/svg-pictures.mjs): a picture inside it is a plain data address
// whose size can be read, or it is not there, however it was written; and the drawing's process has a limit on its memory.
// Run: node --test scripts/svg-pictures.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { DATA_LIMIT_MB } from '../web/app/server/common/sharp-process.mjs'
import { withPlainPictures } from '../web/app/server/common/svg-pictures.mjs'
import { classifyUpload } from '../web/app/server/common/upload-kinds.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const plain = (width, height, color = '#dc2626') => sharp({ create: { width, height, channels: 3, background: color }, limitInputPixels: false })
const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'
const svg = (body, size = 'width="100" height="100"') => `<svg ${NS} ${size}>${body}</svg>`
const large = (await plain(7000, 7000).png({ compressionLevel: 9 }).toBuffer()).toString('base64')
const small = (await plain(30, 20).png().toBuffer()).toString('base64')
const image = (href, name = 'href') => `<image width="100" height="100" ${name}="${href}"/>`
const spot = async (png) => { const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return [...data.subarray(data.length / 2 + 200, data.length / 2 + 204)] }
const RED = [220, 38, 38, 255]

test('a picture that is too large refuses the drawing, however its address is written', () => {
  const ways = {
    'xlink:href': svg(image(`data:image/png;base64,${large}`, 'xlink:href')),
    'another prefix': `<svg ${NS} xmlns:x="http://www.w3.org/1999/xlink">${image(`data:image/png;base64,${large}`, 'x:href')}</svg>`,
    href: svg(image(`data:image/png;base64,${large}`)),
    capitals: svg(image(`DATA:IMAGE/PNG;BASE64,${large}`)),
    'no type': svg(image(`data:;base64,${large}`)),
    'another type': svg(image(`data:image/svg+xml;base64,${large}`)),
    'an escaped letter': svg(image(`&#100;&#x61;ta:image/png;base64,${large}`)),
    'line breaks': svg(image(`da\nta:image/png;base64,${large.replace(/(.{60})/g, '$1&#10; \n')}`)),
    feImage: svg(`<filter id="f"><feImage href="data:image/png;base64,${large}"/></filter><rect filter="url(#f)" width="9" height="9"/>`),
    'single quotes, a space before =': svg(`<image href = 'data:image/png;base64,${large}'/>`),
    'a prefix on the element': `<s:svg xmlns:s="http://www.w3.org/2000/svg"><s:image href="data:image/png;base64,${large}"/></s:svg>`,
  }
  for (const [way, text] of Object.entries(ways)) for (const given of [text, Buffer.from(text)]) assert.throws(() => withPlainPictures(given), { name: 'SvgRenderError', code: 'too-large' }, way)
  assert.throws(() => withPlainPictures(Buffer.from(`\ufeff${ways.href}`, 'utf16le')), { code: 'too-large' }, 'in UTF-16')
})

test('many pictures count together; the same one twice is one', async () => {
  const some = await Promise.all(Array.from({ length: 5 }, async (_, i) => image(`data:image/png;base64,${(await plain(3000, 3000, `#${i}00000`).png().toBuffer()).toString('base64')}`)))
  assert.equal(withPlainPictures(svg(some.slice(0, 4).join(''))).pixels, 36_000_000)
  assert.throws(() => withPlainPictures(svg(some.join(''))), { code: 'too-large' })
  assert.equal(withPlainPictures(svg(some[0].repeat(20))).pixels, 9_000_000)
})

test('what is not a plain picture is left out: an SVG in it, a web address, a file, and one named from a style or a paint', async () => {
  const inner = Buffer.from(svg(image(`data:image/png;base64,${large}`))).toString('base64')
  const nested = `data:image/svg+xml;base64,${inner}`
  for (const href of [nested, `data:image/svg+xml,${encodeURIComponent('<svg/>')}`, 'https://example.com/a.png', 'file:///etc/passwd', '/a.png', 'data:image/png;base64,AAAA', `data:image/png,${small}`]) assert.doesNotMatch(withPlainPictures(svg(image(href))).svg, /href=/, href.slice(0, 40))
  const others = [
    `<rect fill="url(${nested}#a)"/>`, `<rect style="fill:url('${nested}#a')"/>`, `<use href="${nested}#a"/>`, `<style>rect{fill:url(${nested}#a)}</style>`,
    `<style>rect{fill:url(d\\61 ta:image/svg+xml;base64,${inner}#a)}</style>`, `<style>rect{fill:url(da<![CDATA[ta:image/svg+xml;base64,${inner}#a)}]]></style>`,
    `<style>rect{fill:url(\\data:x);stroke:url(d\\61ta:image/svg+xml;base64,${inner}#a)}</style>`,
    `<rect fill="url(da&#10;ta:image/svg+xml;base64,${inner}#a)"/>`, `<xi:include xmlns:xi="http://www.w3.org/2001/XInclude" href="${nested}"/>`,
  ]
  for (const body of others) {
    const out = withPlainPictures(svg(body)).svg.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/\\61 ?/g, 'a').replace(/[\n\t]/g, '')
    assert.doesNotMatch(out, /data:/i, body.slice(0, 60))
  }
  assert.doesNotMatch(withPlainPictures(`<?xml version="1.0"?><?xml-stylesheet href="${nested}"?><!-- ${nested} -->${svg('')}`).svg, /data:|<\?|<!--/)
})

test('one that explains its own words, or is not well formed, is refused', () => {
  for (const text of [`<!DOCTYPE svg [<!ENTITY a "data:image/png;base64,${small}">]>${svg(image('&a;'))}`, svg(image('&a;')), svg('<image href=data:x/>'), svg('<image href="x'), `${svg('')}words`, '<svg><style><b/></style></svg>', '<svg', '<svg a>'])
    assert.throws(() => withPlainPictures(text), { code: 'invalid' }, text.slice(0, 60))
  assert.throws(() => withPlainPictures(`<!DOCTYPE svg [<!ENTITY a "b">]>${svg('')}`), /it defines its own words/)
  assert.match(withPlainPictures(`<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${svg('')}`).svg, /^<svg /)
})

test('a real drawing is drawn as before: its small picture, styles, words and gradients', async () => {
  const drawing = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generator: a drawing app -->\n<svg ${NS} viewBox="0 0 200 100" width="200" height="100">
  <style type="text/css"><![CDATA[ .a > .b { fill: #16a34a } text { font: 12px sans-serif } ]]></style>
  <defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>
  <g class="a"><rect class="b" width="60" height="60"/></g><rect x="60" width="60" height="60" fill="url(#g)" style="stroke:url(#g);opacity:.9"/>
  <image x="120" width="60" height="40" xlink:href="data:image/png;base64,${small}"/><text x="4" y="90" xml:space="preserve">Fish &amp; chips  &lt;3 caf\u00e9 &#xe9;</text>\n</svg>\n`
  const [before, after] = [await sharp(Buffer.from(drawing), { density: 144 }).png().toBuffer(), (await renderSvgToPng(drawing, { density: 144 })).png]
  const [a, b] = await Promise.all([before, after].map((png) => sharp(png).ensureAlpha().raw().toBuffer()))
  assert.ok(a.equals(b), 'the same to the last pixel')
  assert.match(withPlainPictures(drawing).svg, /Fish &#38; chips {2}&#60;3 caf\u00e9 \u00e9/)
  assert.deepEqual(await spot((await renderSvgToPng(svg(image(`data:image/png;base64,${small}`)))).png), RED)
  // other text encodings, by their declaration
  const latin = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><svg xmlns="http://www.w3.org/2000/svg"><title>caf\u00e9</title></svg>', 'latin1')
  assert.match(withPlainPictures(latin).svg, /caf\u00e9/)
  assert.throws(() => withPlainPictures(Buffer.from('<?xml version="1.0" encoding="UTF-7"?><svg/>')), { code: 'invalid' })
})

test('an uploaded logo is still a PNG, and one whose picture is too large is refused in plain words', async () => {
  const logo = await classifyUpload(Buffer.from(svg(image(`data:image/png;base64,${small}`))), 'logo.svg', { who: 'a' })
  assert.deepEqual([logo.ext, await spot(logo.body)], ['png', RED])
  await assert.rejects(classifyUpload(Buffer.from(svg(image(`&#100;ata:;base64,${large}`))), 'logo.svg'), { code: 'too-large', message: 'The pictures in that image are too large to draw.' })
})

test('ten SVG files one person drops at once all arrive; past that, and for one more, it is busy', { timeout: 60_000 }, async () => {
  const logo = (i) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="${i + 1}"/></svg>`)
  const got = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => classifyUpload(logo(i), 'logo.svg', { who: 'ann' })))
  assert.deepEqual(got.map((one) => one.value?.type ?? one.reason.code), [...Array(10).fill('image/png'), 'busy', 'busy'])
})

test('a picture counts as soon as all of it is here: a process that is done and does not end is not waited for', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'never-ends-')), node = process.execPath
  writeFileSync(join(dir, 'stay.cjs'), 'process.exit = () => { setInterval(() => {}, 1000) }')
  writeFileSync(join(dir, 'node.sh'), `#!/bin/sh\nexec "${node}" --require "${join(dir, 'stay.cjs')}" "$@"\n`, { mode: 0o755 })
  process.execPath = join(dir, 'node.sh')
  try {
    for (const raw of [false, true]) {
      const { png, width, height } = await renderSvgToPng('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#c02040"/></svg>', { density: 72, raw, background: '#ffffff', timeoutMs: 15_000 })
      const dots = raw ? png : await sharp(png).removeAlpha().raw().toBuffer()
      assert.deepEqual([width, height, dots.length, ...dots.subarray(-3)], [300, 200, 180_000, 0xc0, 0x20, 0x40])
    }
  } finally { process.execPath = node; rmSync(dir, { recursive: true, force: true }) }
})

test('the process that draws has a limit on its memory that the system keeps', { skip: process.platform === 'linux' ? false : 'the system here does not keep it (Linux does)' }, async () => {
  const many = Array.from({ length: 12 }, (_, i) => `<feFlood flood-color="#${i % 10}00" result="r${i}"/>`).join('') + `<feMerge>${Array.from({ length: 12 }, (_, i) => `<feMergeNode in="r${i}"/>`).join('')}</feMerge>`
  await assert.rejects(renderSvgToPng(svg(`<filter id="f" x="0" y="0" width="1" height="1">${many}</filter><rect width="6300" height="6300" filter="url(#f)"/>`, 'width="6300" height="6300"')), { code: 'too-large', message: 'That image is too large to draw.' })
  const kb = execFileSync('/bin/sh', ['-c', `ulimit -d ${DATA_LIMIT_MB * 1024}; ulimit -d`], { encoding: 'utf8' })
  assert.equal(Number(kb), DATA_LIMIT_MB * 1024)
})
