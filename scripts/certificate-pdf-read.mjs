// What a PDF made with pdf-lib says, for the tests: its words as a reader gets them (each letter by the font's own list
// of what its glyphs mean), the unseen words over a picture, as they lie on the page, its addresses, size and title.
import { createRequire } from 'node:module'

// pdf-lib is the app's package (web/app), so it is asked for from there: a clean checkout has none at its root.
const { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString, decodePDFRawStream } = createRequire(new URL('../web/app/package.json', import.meta.url))('pdf-lib')

const hexText = (hex) => { let out = ''; for (let i = 0; i < hex.length; i += 4) out += String.fromCharCode(Number.parseInt(hex.slice(i, i + 4), 16)); return out }

/** → { pages, size: [width, height], title, text (without its spaces), said: [words], links: [address] } */
export async function pdfWords(bytes, which = 0) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  const page = pdf.getPages()[which]
  const content = (ref) => { const stream = pdf.context.lookup(ref); return stream instanceof PDFRawStream ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1') : '' }
  const maps = new Map()
  const fonts = page.node.Resources().lookup(PDFName.of('Font'))
  for (const [name, ref] of fonts?.entries() ?? []) {
    const map = new Map()
    const told = pdf.context.lookup(ref).get(PDFName.of('ToUnicode'))
    // (a font every reader has: a byte for a letter)
    if (!told) { maps.set(name.asString().slice(1), null); continue }
    const list = content(told)
    for (const [, glyph, letters] of list.matchAll(/<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]+)>/g)) map.set(glyph.toUpperCase(), hexText(letters))
    maps.set(name.asString().slice(1), map)
  }
  const contents = page.node.Contents()
  const drawn = (contents instanceof PDFArray ? contents.asArray() : [page.node.get(PDFName.of('Contents'))]).map(content).join('\n')
  let font = null
  let now = ''
  let text = ''
  const said = []
  for (const [, name, hex] of drawn.matchAll(/\/(\S+) [\d.]+ Tf|<([0-9A-Fa-f]*)> Tj/g)) {
    if (name) { font = maps.get(name); now = name; continue }
    let run = ''
    if (font === null) run = Buffer.from(hex, 'hex').toString('latin1')
    else for (let i = 0; i < hex.length; i += 4) run += font?.get(hex.slice(i, i + 4).toUpperCase()) ?? '?'
    if (now === 'Words') said.push(run)
    else text += run
  }
  const links = (page.node.Annots()?.asArray() || []).map((ref) => pdf.context.lookup(ref).lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('URI'), PDFString).asString())
  const { width, height } = page.getSize()
  return {
    pages: pdf.getPageCount(), size: [width, height], title: pdf.getTitle(), text: text.replace(/\s+/g, ''), links,
    said,
  }
}

/** Every word of every page without spaces: the drawn ones, then the unseen ones, each in the order the file has them. */
export async function drawnWords(bytes) {
  let [drawn, unseen] = ['', '']
  for (let i = 0, pages = 1; i < pages; i += 1) {
    const page = await pdfWords(bytes, i)
    pages = page.pages
    drawn += page.text
    unseen += page.said.join('').replace(/\s+/g, '')
  }
  return drawn + unseen
}
