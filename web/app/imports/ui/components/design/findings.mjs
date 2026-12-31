// What is wrong with a page, as the person reads it: the engine's own check (the one designs.check answers with), measured with
// the fonts this browser draws in, and what it could not look at said too, never left out.
import { trulyFound } from '../../../api/common/design/letters-clear.mjs'
import { boxOf, sizeOfBox } from '../../../api/common/design/pages.mjs'

let pen
/** How far a line's letters reach up and down from its middle, as this browser draws them, or null when it cannot tell. */
export function letterReach(line, { fontFamily, fontStyle, fontWeight }, size) {
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return null
  // (a font it cannot read leaves the one before it)
  const none = pen.font = '7px serif'
  pen.font = `${fontStyle === 'italic' ? 'italic ' : ''}${fontWeight === 'bold' ? 700 : Number(fontWeight) || 400} ${size}px ${fontFamily || 'sans-serif'}`
  if (pen.font === none) return null
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down, fontBoundingBoxAscent: high, fontBoundingBoxDescent: deep } = pen.measureText(line)
  return [up, down, high, deep].every(Number.isFinite) ? { up: up - (high - deep) / 2, down: down + (high - deep) / 2 } : null
}

const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '')

/** What was not looked at, in one or two plain sentences. names: noteId → what the part is called. */
export function uncheckedWords(unchecked, names) {
  const of = (what, why = /./) => [...new Set(unchecked.filter((one) => one.what === what && why.test(one.why)).map(({ noteId }) => names(noteId)))]
  const contrast = of('contrast'), pictures = of('picture'), words = of('words')
  return [
    contrast.length && `Look for yourself whether ${list(contrast)} ${contrast.length > 1 ? 'read' : 'reads'} well: ${contrast.length > 1 ? 'they lie' : 'it lies'} on a picture, and I cannot see its colors.`,
    pictures.length && `I cannot tell how sharp ${list(pictures)} ${pictures.length > 1 ? 'are' : 'is'}.`,
    words.length && `I could not measure ${list(words)}.`,
  ].filter(Boolean)
}

/** A part named by a design ("First") is called by its words on the page, which are what the person sees. */
export function inTheirWords({ message, noteIds = [] }, by, names) {
  return noteIds.reduce((said, id) => {
    const { partName, text } = by.get(id) ?? {}
    if (!partName || !String(text ?? '').trim()) return said
    const at = said.indexOf(partName)
    return at < 0 || /\w/.test(said[at + partName.length] ?? '') || /\w/.test(said[at - 1] ?? '') ? said : said.slice(0, at) + names(id) + said.slice(at + partName.length)
  }, message)
}

/** → { ok, paper: made for paper, issues, unchecked: [sentences] } for a page as it is on the canvas now, or null when it is gone. */
export async function findingsOn(engine, pageId) {
  const [design, content, { samplesLeft }] = await Promise.all([import('slateboxjs/design'), import('slateboxjs/design/content'), import('../../../api/common/design/samples.mjs')])
  const { checkPage, loadContent } = design, { fontReady, measureWords } = content
  await loadContent()
  const nodes = engine.getAllNodes().map(({ options }) => ({ options }))
  const page = nodes.find(({ options }) => options.id === pageId && options.page)
  if (!page) return null
  const by = new Map(nodes.map(({ options }) => [options.id, options]))
  // a font still on its way would be measured as another one
  await Promise.race([Promise.all(nodes.filter(({ options }) => options.pageId === pageId && options.text && !fontReady(options)).map(({ options }) => document.fonts?.load?.(`${options.fontWeight ?? 400} 16px ${options.fontFamily}`, options.text).catch(() => {}))), new Promise((done) => { setTimeout(done, 1500) })])
  const { ok, issues, unchecked } = checkPage({ nodes }, pageId, { measure: measureWords })
  const names = (id) => { const o = by.get(id), text = String(o?.text ?? '').replace(/\s+/g, ' ').trim(); return text ? `“${text.slice(0, 24).trim()}${text.length > 24 ? '…' : ''}”` : `the ${(o?.partName ?? 'picture').toLowerCase()}` }
  const samples = samplesLeft([...by.values()].filter((o) => o.pageId === pageId))
  return { ok: ok && !samples, paper: sizeOfBox(boxOf(page.options)).unit !== 'px', issues: [...(samples ? [{ ...samples, standIns: true }] : []), ...trulyFound(issues, by, { design, content, measure: measureWords, reach: (line, options, size) => (fontReady(options) ? letterReach(line, options, size) : null) }).map((one) => ({ ...one, message: inTheirWords(one, by, names) }))], unchecked: uncheckedWords(unchecked, names) }
}
