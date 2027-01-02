// A note on the canvas says what it leads to, for whoever hears the slate: "leads to Approve (yes) and Ask the manager (no)",
// the same sentence the outline has for it (seenReading.mjs), so of a note this person does not see, nothing. It is drawn
// nowhere, and the engine leaves it out of files. Fetched when the page is idle. MIT, no Meteor, no React.
import { onReadingChange, seenReading } from './seenReading.mjs'

const SAID = 'aria-description'

/** Until the returned function is called. */
export function sayLeads(slate) {
  const engine = slate?.v2 ?? slate, drawing = engine?.canvas?.node
  if (!drawing) return () => {}
  const say = (leads) => {
    for (const { options: { id }, svgGroup } of engine.nodes?.allNodes ?? []) {
      const group = svgGroup?.node, said = leads.get(String(id)) || null
      if (!group || group.getAttribute(SAID) === said) continue
      if (said) group.setAttribute(SAID, said); else group.removeAttribute(SAID)
    }
  }
  const now = () => say(new Map(seenReading(slate).items.map(({ id, leads }) => [id, leads])))
  const stop = onReadingChange(slate, now, 500)
  now()
  return () => { stop(); say(new Map()) }
}
