// "Put your photo here", in a design's place that still waits for a photo, is for people who can edit the slate. Whoever only
// reads it (a view or comment link, an embed) sees the place as it is in a published page: its color, without those words.
// Nothing of the slate changes: a <style> keeps the words of just those notes unseen, from before the first frame.
import { waitsForPhoto } from '../../api/common/design/empty-place.mjs'
import { whenRedrawn } from './hiddenNotes.mjs'

let style = null
const quote = (id) => `"${String(id).replace(/["\\]/g, '\\$&')}"`

/** Keeps the words of these notes' empty places unseen. nodes: stored notes or the engine's, both have options. */
export function quietPlaces(nodes, doc = globalThis.document) {
  const rule = (nodes ?? []).filter((node) => waitsForPhoto(node?.options)).map(({ options }) => `[data-node-id=${quote(options.id)}]>text{visibility:hidden}`).join('')
  if (!rule && !style) return
  if (!style?.isConnected) { style = doc.createElement('style'); doc.head.append(style) }
  if (style.textContent !== rule) style.textContent = rule
}
export function sayPlaces() { style?.remove(); style = null }

/** While somebody only reads: also when a photo comes, or goes again. Until the returned function is called. */
export function readsPlaces(engine, doc = globalThis.document) {
  const look = () => quietPlaces(engine.nodes?.allNodes, doc), stop = whenRedrawn(engine, look)
  look()
  return () => { stop(); sayPlaces() }
}
