// What the Download card says of a finished page: the page is saved as a slate holds it, and the same sentence is made that stands on the
// card (web/app/imports/api/common/design/unfinished.mjs).
import { unfinishedOn, unfinishedWords } from '../../../web/app/imports/api/common/design/unfinished.mjs'
import { slateOf } from '../../../web/app/server/design/page.mjs'
import { opsOf } from '../../../web/app/server/design/ready/lib/check.mjs'

/** made: what fill() gives → the card's sentence, or null when nothing is open. */
export function cardOf(made, name) {
  const pages = made.pages.map(({ notes }, i) => ({ id: `p${i}`, name: `Page ${i + 1}`, parts: slateOf(opsOf(notes, made.page, { name })).nodes.map(({ options }) => options) })), left = unfinishedOn(pages)
  return left && unfinishedWords(left, { alone: pages.length === 1 })
}
