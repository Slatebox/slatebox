// What a program finds in a PDF's pages without looking at them: the words of each page in the order they stand in the file,
// through the file's own table of letters, and its links. Knows only what picturesToPdf writes.
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const { PDFDocument, PDFName, PDFArray, PDFRawStream, decodePDFRawStream } = createRequire(fileURLToPath(new URL('../web/app/package.json', import.meta.url)))('pdf-lib')
const latin = (stream) => Buffer.from(stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getUnencodedContents()).toString('latin1')
const units = (hex) => String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((one) => parseInt(one, 16)))

/** → [{ size, runs: [{ text, line, at: [a, b, c, d, e, f], tall, wide, squeeze }], text, links, mode }] */
export async function readPdf(bytes) {
  const pdf = await PDFDocument.load(bytes), { context } = pdf
  return pdf.getPages().map((page) => {
    const { node } = page, contents = node.Contents(), parts = contents instanceof PDFArray ? contents.asArray().map((ref) => context.lookup(ref)) : contents ? [contents] : []
    const code = parts.map(latin).join('\n'), font = node.Resources()?.lookup(PDFName.of('Font'))?.lookup(PDFName.of('Words'))
    const letters = new Map(font ? [...latin(font.lookup(PDFName.of('ToUnicode'))).matchAll(/<([0-9A-F]{4})> <([0-9A-F]+)>/g)].map(([, id, hex]) => [id, units(hex)]) : [])
    const runs = [], now = { line: 0 }
    for (const line of code.split('\n')) {
      const said = line.trim().split(/\s+/), what = said.pop()
      if (what === 'Tz') now.squeeze = Number(said[0]); else if (what === 'Tf') now.tall = Number(said[1]); else if (what === 'Tm') { now.at = said.map(Number); now.line += 1 } else if (what === 'Tr') now.mode = Number(said[0])
      else if (what === 'Tj') {
        const ids = said[0].match(/[0-9A-F]{4}/g) ?? [], wide = (ids.length * 0.5 * now.tall * now.squeeze) / 100
        // (the mark a line of both kinds of words may end with shows nothing: pdf-words.mjs asLaid)
        runs.push({ ...now, wide, text: ids.map((id) => letters.get(id)).join('').replace(/\u200e$/, '') })
        // what follows goes on where this ends, unless it says where it stands
        now.at = [...now.at.slice(0, 4), now.at[4] + now.at[0] * wide, now.at[5] + now.at[1] * wide]
      }
    }
    const links = (node.Annots()?.asArray() ?? []).map((ref) => context.lookup(ref)).map((one) => ({ url: one.lookup(PDFName.of('A')).lookup(PDFName.of('URI')).decodeText(), rect: one.lookup(PDFName.of('Rect')).asArray().map((n) => n.asNumber()) }))
    return { size: [page.getWidth(), page.getHeight()], runs, placed: code.match(/ Tm$/gm)?.length ?? 0, text: runs.map((run) => run.text).join(''), links }
  })
}
