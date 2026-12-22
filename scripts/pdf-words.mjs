// The words drawn in a PDF that pdf-lib made with its standard fonts, one string per drawn line, page after page.
import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib'

export async function pdfWords(bytes) {
  const pdf = await PDFDocument.load(bytes)
  return pdf.getPages().flatMap((page) => {
    const held = pdf.context.lookup(page.node.get(PDFName.of('Contents')))
    const streams = held instanceof PDFArray ? held.asArray().map((one) => pdf.context.lookup(one)) : [held]
    return streams.filter((one) => one instanceof PDFRawStream).flatMap((one) =>
      [...inflateSync(one.contents).toString('latin1').matchAll(/<([0-9A-Fa-f]*)> Tj/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')))
  })
}
