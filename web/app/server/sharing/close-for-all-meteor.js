// What strangers can open of slates that go with an ended class, beside the slate's own setting and its shared links:
// the presentations published from them with their pictures, their photo links, and the library items made from them.
// Asked for twice by every end (roster/service.mjs endLinksOf), and again after a stop: what is closed already stays so.
import { takeDownOn } from '../methods/presentations'
import { photoLinks } from '../photos/meteor'
import { deps } from '../actions/mount'

/** slates: [{ slateId, shareId, ownItemsOf }]; ownItemsOf: whose library items of it stay, or null. */
export async function closeForAll(slates) {
  await takeDownOn(slates.map(({ shareId }) => shareId).filter(Boolean))
  for (const { slateId } of slates) await photoLinks.stop({ slateId })
  await deps.library.takeOutOn(slates.filter(({ shareId }) => shareId))
}
