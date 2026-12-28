// What a course certificate looks like outside the app (Slatebox Learn U4): the badge as an SVG (and, through
// render-svg, a PNG), the certificate as a one-page PDF (evidence for a compliance tool) and the "Add to LinkedIn"
// address (LinkedIn's own profile/add link: no API, nothing sent to LinkedIn by Slatebox).
// How both look is one drawing, certificate-look.mjs; here it is written as an SVG and as a PDF.
// Pure: the record in (certificates.mjs view), text or bytes out.
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFOperator, PDFString, rgb } from 'pdf-lib'
import * as fontkit from 'fontkit'
import { qrSvg } from '../../imports/api/common/qr-svg.mjs'
import { badgeLook, certificateLook } from './certificate-look.mjs'
import { familiesOf, languageOf, lettersOf, RIGHT_TO_LEFT } from '../common/letters.mjs'
import { shape, widthOf } from './certificate-type.mjs'

export { badgeColor, DEFAULT_BADGE_COLOR, paperFor, PAPERS, writtenDate } from './certificate-look.mjs'

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const round = (n) => Math.round(n * 100) / 100
const COMMANDS = { moveTo: 'm', lineTo: 'l', quadraticCurveTo: 'q', bezierCurveTo: 'c' }
/** A letter's outline, a thousand to its size, each point told from the last. */
function letterPath(glyph, scale) {
  let d = ''
  let [x, y, startX, startY] = [0, 0, 0, 0]
  for (const { command, args } of glyph.path.commands) {
    if (command === 'closePath') { d += 'z'; [x, y] = [startX, startY]; continue }
    const to = args.map((value, i) => Math.round((i % 2 ? -value : value) * scale))
    d += COMMANDS[command] + to.map((value, i) => value - (i % 2 ? y : x)).join(' ').replace(/ -/g, '-')
    ;[x, y] = to.slice(-2)
    if (command === 'moveTo') [startX, startY] = [x, y]
  }
  return d
}

/** Where a line of a look begins: its left edge, whatever it hangs by. */
const startOf = ({ role, text, x, size, tracking = 0, anchor }) => x - (anchor === 'middle' ? 0.5 : anchor === 'end' ? 1 : 0) * widthOf(role, text, size, tracking)

/** A shape's paint as SVG attributes. */
const paint = (s) => `fill="${s.fill || 'none'}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"` : ''}${s.opacity ? ` opacity="${s.opacity}"` : ''}`

/**
 * Shapes (certificate-look.mjs) as SVG markup. Their words are outlines, each letter drawn once and placed where it
 * stands, so they need no font; letters no font of ours holds stay text, for the fonts of whoever opens it.
 */
export function shapesSvg(shapes, id = 'c') {
  const letters = new Map() // a letter's outline → its name
  const body = shapes.map((s) => {
    if (s.text === undefined) return `<path${s.scale === undefined ? '' : ` transform="translate(${round(s.x)} ${round(s.y)})${s.scale === 1 ? '' : ` scale(${Math.round(s.scale * 1e4) / 1e4})`}"`} d="${s.d}" ${paint(s)}/>`
    const made = shape(s.role, s.text)
    if (!made.line) return ''
    const left = startOf(s)
    let count = 0
    let out = ''
    let texts = ''
    for (const run of made.runs) {
      const from = left + (run.x + count * (s.tracking || 0)) * s.size
      if (!run.face) {
        texts += asText(run, made.line, s, from, s.y)
        count += lettersOf(run.text).length
        continue
      }
      for (const one of run.glyphs) {
        const d = one.glyph ? letterPath(one.glyph, 1000 / run.face.font.unitsPerEm) : ''
        if (d) {
          if (!letters.has(d)) letters.set(d, `${id}${letters.size.toString(36)}`)
          out += `<use href="#${letters.get(d)}" x="${round((left - s.x + (one.x + count * (s.tracking || 0)) * s.size) * (1000 / s.size))}"${one.y ? ` y="${round(-one.y * 1000)}"` : ''}/>`
        }
        count += 1
      }
    }
    return (out ? `<g transform="translate(${round(s.x)} ${round(s.y)}) scale(${Math.round(s.size * 100) / 1e5})" fill="${s.color}">${out}</g>` : '') + texts
  }).join('')
  return `${letters.size ? `<defs>${[...letters].map(([d, name]) => `<path id="${name}" d="${d}"/>`).join('')}</defs>` : ''}${body}`
}

/**
 * Letters no font of ours holds, as text in their place, which begins at x: in color where they are emoji, in the forms of
 * their language, and no wider than that place (common/set-text.mjs), in the picture this server draws of it.
 */
function asText(run, line, s, x, y) {
  const language = languageOf(run.text, line)
  return `<text x="${round(run.hangs === 'start' ? x : x + (run.width * s.size) / 2)}" y="${round(y)}" text-anchor="${run.hangs}" font-family="${familiesOf(s.role === 'text' || s.role === 'strong' ? 'sans-serif' : 'serif')}" font-size="${round(s.size)}" font-weight="${s.role === 'strong' || s.role === 'title' ? 600 : 400}"${language ? ` xml:lang="${language}"` : ''} fill="${s.color}" data-room="${round(run.width * s.size)}">${esc(run.text)}</text>`
}

/** A look as an SVG document. */
function lookSvg(look, { label, id }) {
  const [w, h] = [round(look.width), round(look.height)]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">`
    + `${shapesSvg(look.shapes, id)}</svg>`
}

/**
 * The badge: a round medal in the course's color with its emblem, its name and who issued it. A lapsed certificate's
 * badge says so across its foot. title and projectId: its course, which finds its emblem. → an SVG document (400 by 400).
 */
export function badgeSvg({ name, title, projectId, color, issuer = 'Slatebox', expired = false } = {}) {
  return lookSvg(badgeLook({ name, title, projectId, color, issuer, expired }), { label: `Badge: ${String(name || 'Course badge').replace(/\s+/g, ' ').trim()}${expired ? '. Lapsed' : ''}`, id: 'b' })
}

const code = (url) => qrSvg(url, { border: 0 })
/** What a certificate says, in one sentence, for someone who cannot see it. */
export const certificateLabel = (view) => `${view.kind === 'completion-record' ? 'Record' : 'Certificate'} of completion: ${view.learner?.name} finished the course ${view.course?.title}, issued by ${view.issuedBy?.name || view.issuer}`

/** The certificate as an SVG document (certificate-look.mjs). paper: 'letter' or 'a4'. */
export const certificateSvg = (view, { paper = 'letter' } = {}) => lookSvg(certificateLook(view, { paper, code }), { label: certificateLabel(view) })

// the LinkedIn address and the rest of a badge's sharing: imports/api/common/learn/badge-share.mjs (the app uses them too)
export { linkedInAddUrl } from '../../imports/api/common/learn/badge-share.mjs'
export { SLATEBOX_LINKEDIN_ORGANIZATION_ID } from '../../imports/api/common/learn/badge-share.mjs'

// ─── The PDF ───────────────────────────────────────────────────────────

const colorOf = (hex) => rgb(...[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255))
// pdf-lib asks fontkit 1's way for the letters a file uses; the app has fontkit 2.
const fontReader = {
  create(bytes) {
    const font = fontkit.create(Buffer.from(bytes))
    const cut = font.createSubset.bind(font)
    font.createSubset = () => {
      const subset = cut()
      subset.encodeStream = () => {
        const told = {}
        const stream = { on(name, run) { told[name] = run; return stream } }
        queueMicrotask(() => { try { told.data?.(subset.encode()); told.end?.() } catch (error) { told.error?.(error) } })
        return stream
      }
      return subset
    }
    return font
  },
}

// Scripts whose letters change their shape and place beside each other, and that a font of ours holds.
const JOINED = /\p{Script=Devanagari}/u
/** Words read from the right as they lie on the page, left to right: how a PDF holds them (a number in them stays as it is). */
const asLaid = (text) => (RIGHT_TO_LEFT.test(text) ? lettersOf(text).reverse().join('').replace(/\p{Nd}+(?:[.,:/]\p{Nd}+)*/gu, (number) => [...number].reverse().join('')) : text)

/** A line of letters no font of ours holds, as a picture drawn with this server's own fonts: PNG bytes, or null. */
async function pictured(run, s, line) {
  const { renderSvgToPng } = await import('../common/render-svg.mjs')
  const wide = Math.ceil(run.width * s.size + s.size)
  const tall = Math.ceil(s.size * 2)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wide}" height="${tall}" viewBox="0 0 ${wide} ${tall}">${asText(run, line, s, (wide - run.width * s.size) / 2, s.size * 1.4)}</svg>`
  try {
    return { png: (await renderSvgToPng(svg, { density: 288, timeoutMs: 8000 })).png, wide, tall }
  } catch (error) {
    console.warn('[learn] a line of a certificate could not be drawn:', error.message)
    return null
  }
}

/**
 * The certificate as a one-page PDF: the same look, its words real text in its own fonts (to select, search and read
 * aloud), and its address to press. A name in a script those fonts lack is drawn with the server's own fonts, its words
 * kept beside it, and so is one in Hindi, as outlines. What a compliance tool keeps as evidence of a person's training, too. paper: 'letter' or 'a4'.
 */
export async function certificatePdf(view, { paper = 'letter', picture = pictured } = {}) {
  const look = certificateLook(view, { paper, code })
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontReader)
  const at = new Date(view.issuedAt)
  pdf.setTitle(`${look.title}: ${view.learner?.name}, ${view.course.title}`, { showInWindowTitleBar: true })
  pdf.setSubject('A course certificate issued in Slatebox')
  pdf.setAuthor(String(view.issuedBy?.name || view.issuer || 'Slatebox'))
  pdf.setProducer('Slatebox')
  pdf.setCreator('Slatebox')
  pdf.setLanguage('en-US')
  pdf.setCreationDate(at)
  pdf.setModificationDate(at)
  const k = 72 / 96 // the look's points are 1/96 inch, a PDF's 1/72
  const page = pdf.addPage([look.width * k, look.height * k])
  const down = (y) => (look.height - y) * k
  const fonts = new Map()
  const fontOf = async (face) => {
    if (!fonts.has(face.file)) fonts.set(face.file, await pdf.embedFont(face.bytes, { subset: true }))
    return fonts.get(face.file)
  }
  /** Words themselves, unseen, over their picture: what a reader selects, searches and hears. */
  const say = async (words, x, width, s) => {
    const font = await fontOf(shape('text', 'x').runs[0].face)
    const said = PDFDict.withContext(pdf.context)
    said.set(PDFName.of('ActualText'), PDFHexString.fromText(asLaid(words)))
    page.setFont(font)
    page.pushOperators(PDFOperator.of('BDC', [PDFName.of('Span'), said]), PDFOperator.of('q'), PDFOperator.of('BT'), PDFOperator.of('Tr', [PDFNumber.of(3)]),
      PDFOperator.of('Tf', [page.node.newFontDictionary(font.name, font.ref), PDFNumber.of(s.size * k)]),
      PDFOperator.of('Tz', [PDFNumber.of(round((width * 100 / s.size) / font.widthOfTextAtSize('x', 1)))]),
      PDFOperator.of('Td', [PDFNumber.of(round(x * k)), PDFNumber.of(round(down(s.y)))]), PDFOperator.of('Tj', [font.encodeText('x')]),
      PDFOperator.of('ET'), PDFOperator.of('Q'), PDFOperator.of('EMC'))
  }

  for (const s of look.shapes) {
    if (s.text === undefined) {
      const scale = s.scale ?? 1
      page.drawSvgPath(s.d, {
        x: (s.scale === undefined ? 0 : s.x) * k, y: down(s.scale === undefined ? 0 : s.y), scale: scale * k,
        ...(s.fill && { color: colorOf(s.fill), ...(s.opacity && { opacity: s.opacity }) }),
        ...(s.stroke && { borderColor: colorOf(s.stroke), borderWidth: s.width, borderLineCap: 1, ...(s.opacity && { borderOpacity: s.opacity }) }),
      })
      continue
    }
    const made = shape(s.role, s.text)
    if (!made.line) continue
    const left = startOf(s)
    let count = 0
    for (const run of made.runs) {
      if (!run.face) {
        const from = left + (run.x + count * (s.tracking || 0)) * s.size
        count += lettersOf(run.text).length
        const drawn = await picture(run, s, made.line)
        if (drawn) page.drawImage(await pdf.embedPng(drawn.png), { x: (from + (run.width * s.size - drawn.wide) / 2) * k, y: down(s.y - s.size * 1.4 + drawn.tall), width: drawn.wide * k, height: drawn.tall * k })
        await say(run.text, from, run.width * s.size, s)
        continue
      }
      // Hindi and its like: signs that stand before, over or under their letter keep their places only as outlines
      if (JOINED.test(run.text)) {
        const [first, tracking] = [count, (s.tracking || 0) * s.size]
        const scale = 1000 / run.face.font.unitsPerEm
        for (const [i, one] of run.glyphs.entries()) {
          const d = one.glyph ? letterPath(one.glyph, scale) : ''
          if (d) page.drawSvgPath(d, { x: (left + one.x * s.size + (first + i) * tracking) * k, y: down(s.y - one.y * s.size), scale: (s.size / 1000) * k, color: colorOf(s.color) })
        }
        count += run.glyphs.length
        await say(run.text, left + run.x * s.size + first * tracking, run.width * s.size, s)
        continue
      }
      // letters that stand as far apart as they are wide are written in one go; a pair set closer (To, AV) starts a new one
      const font = await fontOf(run.face)
      let text = ''
      let from = 0
      let next = 0
      const write = () => { if (text.trim()) page.drawText(text, { x: from * k, y: down(s.y), size: s.size * k, font, color: colorOf(s.color) }); text = '' }
      for (const one of run.glyphs) {
        const x = left + (one.x + count * (s.tracking || 0)) * s.size
        if (!one.glyph && !run.face.spaces) write()
        else {
          if (!text || Math.abs(x - next) > 0.02) { write(); from = x }
          text += one.text
        }
        next = x + one.own * s.size
        count += 1
      }
      write()
    }
  }
  if (look.link) {
    const { url, x, y, width, height } = look.link
    page.node.set(PDFName.of('Annots'), PDFArray.withContext(pdf.context))
    page.node.addAnnot(pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x * k, down(y + height), (x + width) * k, down(y)], Border: [0, 0, 0], F: 4, Contents: PDFHexString.fromText(`Check this certificate at ${url}`), A: { Type: 'Action', S: 'URI', URI: PDFString.of(new URL(url).href) } })))
  }
  return Buffer.from(await pdf.save())
}
