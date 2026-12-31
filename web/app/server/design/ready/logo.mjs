// The team's own logo on a page made from a template, when they asked for it in the request: where the page has room and it can be seen, clear
// of its words and drawings, as "put our logo on it" places one (api/common/design/room.mjs). It is no part of the template: a note of theirs beside it.
import { plateOf } from '../../../imports/api/common/design/logo-look.mjs'
import { readPages } from '../../../imports/api/common/design/pages.mjs'
import { logoPlaces } from '../../../imports/api/common/design/room.mjs'
import { photosPlan } from '../../../imports/api/common/photos/photos.mjs'
import { slateOf } from '../page.mjs'

/**
 * The logo for one request. read({ plate }?) → ../team-logo.mjs; asked at once, and for its plate only when a page needs that.
 * → on(pages: [operations of one page]) → { name, pages: [the same with the logo on it, or null where it has no room] }, or null: they have none, or not now
 */
export function logoFor(read) {
  const ask = (how) => Promise.resolve().then(() => read(how)).catch(() => null), first = ask()
  let plate = null
  return async function on(pages) {
    const logo = await first
    // (none for a slate that is not their team's: { notOurs } is no picture)
    if (!logo?.url) return null
    const out = []
    let lost = false
    for (const notes of pages) {
      const [page] = readPages(slateOf(notes).nodes)
      let place = page && logoPlaces(page, logo)
      if (page && !place && logo.inks?.length && logoPlaces(page, { ...logo, plated: plateOf(logo, logo.inks) })) {
        const plated = await (plate ??= ask({ plate: true }))
        place = plated?.url && logoPlaces(page, { ...logo, plated })
        lost ||= !plated?.url
      }
      out.push(place ? [...notes, { ...photosPlan([{ ...place.photo, alt: 'Logo' }], place).operations[0], ids: [`${page.id}-logo`] }] : null)
    }
    // (no plate to be had just now is no lack of room: they can ask for the logo again)
    return lost && !out[0] ? null : { name: logo.name, pages: out }
  }
}
