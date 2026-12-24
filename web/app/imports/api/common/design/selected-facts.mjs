// What a selected note is on a page of a design, for the agent: 'page', 'photo', 'words', 'drawing' or 'note', the page it is on, where
// it lies, and its font and color. Nothing for a note that is on no page, so an ordinary slate's selection is sent as it always was.
import { boxOf, kindOf, readPages, sizeWords } from './pages.mjs'

const plain = (value, most) => String(value ?? '').replace(/[<>]/g, '').slice(0, most)

/** board → (the note's options) → its facts, or null when the slate has no page. */
export function selectedFacts(board) {
  const some = (board?.nodes ?? []).some(({ options: o } = {}) => o?.page || o?.pageId || o?.sbRole === 'background')
  const pages = some ? readPages(board.nodes) : []
  if (!pages.length) return null
  return (o) => {
    const page = pages.find((one) => one.id === o.id || one.parts.some((part) => part.id === o.id))
    if (!page) return {}
    const kind = kindOf(o), box = boxOf(o), place = Object.fromEntries(Object.entries(box).map(([key, n]) => [key, Math.round(n)]))
    if (kind === 'page') return { kind, ...place, size: sizeWords(page.size), name: plain(page.name, 80), parts: page.parts.length }
    return {
      kind, onPage: page.id, ...place, ...(o.partName && { part: plain(o.partName, 40) }), ...(o.slot && { slot: plain(o.slot, 20) }),
      ...(kind === 'words' && { font: plain(o.fontFamily, 60), fontSize: Number(o.fontSize) || 12, color: plain(o.fontColor ?? o.foregroundColor, 40) }),
    }
  }
}
