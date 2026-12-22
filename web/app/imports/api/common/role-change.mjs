// Someone's role on a slate they have open changed, and they may edit it from now on. A reader's copy leaves out what
// belongs to its maker and its editors (makers-words.mjs), so a page that went on from such a copy could save the slate,
// or undo to it, without them. The page reads the slate again first (client/offlineCanvas.js accessBack), and this is
// the slate it then draws: as the server holds it, with what this page has that the server has not on it.
import { MAKERS_WORDS } from './makers-words.mjs'
import { baseBefore, withWaiting } from './offline-slates.mjs'
import { saveBaseOf } from './slate-save-patch.mjs'

/** The settings a reader is not sent (slateForReader), or is sent only the state of. */
export const NOT_FOR_READERS = Object.freeze([...MAKERS_WORDS, 'styleOriginal', 'up'])

/**
 * `server`: the slate as the server answers an editor. `page`: what the page holds (exportForSave), and `saveBase`: what
 * it was measured from. `edited`: this person could edit on this page before, so what it holds of those settings may be
 * their own unsaved change. One the page does not have is never taken for one that was removed.
 * `since`: what the page heard from the room after `page` was taken ({ slate, saveBase }), the later word where both changed.
 * Answers { slate, base(drawn) }: the slate to draw, and what the page's saves are measured from once it is drawn
 * (`drawn`: the base of the page as it is then), so the next save sends what the server has not, and nothing else.
 */
export function slateAgain({ server, page, saveBase, edited = false, since = null }) {
  const stored = { ...server, nodes: server.nodes ?? [], options: server.options ?? {} }
  const from = saveBase ?? saveBaseOf(stored)
  const entryOf = (held, base, own) => {
    const options = { ...held.options }
    NOT_FOR_READERS.filter(key => !own || options[key] === undefined || options[key] === null).forEach((key) => {
      if (Object.hasOwn(base.options, key)) options[key] = JSON.parse(base.options[key])
      else delete options[key]
    })
    return { slate: { ...held, options }, saveBase: base }
  }
  const entry = entryOf(page, from, edited)
  const slate = withWaiting(stored, entry)
  // (notes that cannot be named one by one: an editor's page keeps its own, and its next save sends them whole)
  if (!slate) return edited ? { slate: { ...stored, nodes: page.nodes ?? [] }, base: () => from } : { slate: stored, base: drawn => drawn }
  const later = since && entryOf(since.slate, since.saveBase, false)
  const both = later && withWaiting(slate, later)
  return { slate: both || slate, base: drawn => baseBefore(drawn, stored, both ? [entry, later] : [entry]) }
}
