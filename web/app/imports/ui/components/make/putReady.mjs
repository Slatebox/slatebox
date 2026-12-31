// A finished page out of the gallery on the slate that is open: designs.start, the action an agent calls, with no agent and nothing
// counted. It is this person's own step, so their Undo takes it off again, and the page is shown when it is there.
import { notePos } from 'slateboxjs/operations'
import { expectOwnRuns, openCanvas } from '../../../api/client/ownRuns.mjs'
import { showPage } from '../../common/showPage.mjs'
import { callForTeam } from '../../common/page-team'

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
/** The page as the canvas drew it, a moment after it was saved; null when it takes too long (it is there all the same). */
async function drawn(slate, id) {
  for (let tries = 0; tries < 40; tries += 1) { const page = slate?.v2?.getNode?.(id)?.options; if (page) return page; await wait(125) }
  return null
}
/** → { message: what to say about it, title } */
export async function putReady({ shareId, name, make, words = '' }) {
  const slate = openCanvas(shareId)
  const out = await expectOwnRuns(slate, callForTeam('designs.start', { kind: make, template: name, shareId, ...(words.trim() && { words: words.trim() }) }), (made) => made?.revision)
  drawn(slate, out.pages[0]?.id).then((page) => { if (page) showPage(slate.v2, { ...notePos(page), width: page.width, height: page.height }) })
  return { message: out.message, title: out.title }
}
/** Whether a slate still has no name of its own. */
export const unnamed = (slate) => /^(untitled slate)?$/i.test(String(slate?.options?.name ?? '').trim())
