// The trail above a slate and what its linked slates are, for the canvas's trail bar (trail.get).
// MIT. Pure: the reads are given.
//
//   look(shareId) -> { readable: true, name, level, up, notes?, inside? } for a slate the caller may open
//                    (notes: how many notes it holds; inside: how many other slates its notes open; holds: slateHolds),
//                    { trash: true } for one in the caller's trash, null for any other they can't open.
//
// The walk follows options.up at most TRAIL_DEPTH steps, stops on a cycle, and stops at the first
// slate the caller cannot read: that slate is never named. A child the caller cannot read is
// "Deleted, or not shared with you" with no name; there is no request-access flow.
import { HOLDS, TRAIL_DEPTH, trailName } from '../../imports/api/common/slate-links.mjs'
import { delightKindOf } from '../../imports/api/common/delight.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { sameTime } from '../actions/slate-access.mjs'

const SHARE_ID = /^[A-Za-z0-9_-]{4,64}$/
export const validShareId = (id) => typeof id === 'string' && SHARE_ID.test(id)
const upOf = (up) => (up && validShareId(up.shareId) ? up.shareId : null)

/**
 * What a slate holds besides notes, in one word: 'course' (a slate of a course), 'quiz', 'poll', 'board' (any other
 * smart component), or null. A board is no note, so a slate with only a quiz counts 0 notes.
 */
export function slateHolds(slate) {
  if (slate?.options?.learn?.itemId) return 'course'
  const kinds = new Set(slateBoards(slate).map(({ model: { workshop } }) => {
    if (!Array.isArray(workshop.quiz?.questions) || !workshop.quiz.questions.length) return 'board'
    const rules = Array.isArray(workshop.behaviour?.rules) ? workshop.behaviour.rules : []
    if (rules.some((rule) => rule?.kind === 'answer')) return 'quiz'
    // a ranking and a confidence scale count answers too, and are no poll
    return delightKindOf(workshop) === 'poll' ? 'poll' : 'board'
  }))
  return ['quiz', 'poll', 'board'].find((kind) => kinds.has(kind)) ?? null
}

/** The slates above `shareId`, top first, ending with `shareId` itself; [] when the caller may not open it. */
export async function walkTrail(look, shareId, { depth = TRAIL_DEPTH } = {}) {
  if (!validShareId(shareId)) return []
  const here = await look(shareId)
  if (!here?.readable) return []
  // trail entries are always named (trailName): an untitled slate is "Untitled slate", as its header says, so a
  // step into or out of it is announced and its crumb is never a nameless "Slate" (drill-zoom.spec). Linked slates
  // (below) keep their raw name, so a link to an untitled slate falls back to its note's words.
  const chain = [{ shareId, name: trailName(here), level: here.level || null }]
  const seen = new Set([shareId])
  let next = upOf(here.up)
  for (let step = 0; next && step < depth; step++) {
    if (seen.has(next)) break
    seen.add(next)
    const at = await look(next)
    if (!at?.readable) break
    chain.unshift({ shareId: next, name: trailName(at), level: at.level || null })
    next = upOf(at.up)
  }
  return chain
}

// how many linked slates are looked up side by side
const AT_ONCE = 10

/** What each linked slate is to the caller: open, in their trash, or none they can open. At most 40. */
export async function linkedSlates(look, shareIds) {
  const ids = [...new Set((Array.isArray(shareIds) ? shareIds : []).filter(validShareId))].slice(0, 40)
  const out = []
  const seen = []
  for (let i = 0; i < ids.length; i += AT_ONCE) seen.push(...await Promise.all(ids.slice(i, i + AT_ONCE).map((id) => look(id))))
  for (const [i, shareId] of ids.entries()) {
    const at = seen[i]
    if (at?.readable) {
      // how much is inside it, when the reader counted (the note's hint and its pile)
      const sizes = Object.fromEntries(['notes', 'inside'].filter((k) => Number.isInteger(at[k]) && at[k] >= 0).map((k) => [k, at[k]]))
      out.push({ shareId, state: 'open', name: at.name || '', level: at.level || null, ...sizes, ...(Object.hasOwn(HOLDS, at.holds ?? '') && { holds: at.holds }) })
    }
    else if (at?.trash) out.push({ shareId, state: 'trash' })
    else out.push({ shareId, state: 'none' })
  }
  return out
}

/**
 * trail.get's answer ({ trail, links }) for a look: the action's and the signed-out visitor's method
 * (server/methods/slate-trail.js trail.visitor) answer alike. Review 2026-12-06: someone signed out on a
 * public architecture slate was refused trail.get (it needs a session) and saw "Slate › Slate".
 */
export async function trailAnswer(look, { shareId, links = [] } = {}) {
  const began = performance.now()
  const trail = await walkTrail(look, shareId)
  const named = (Array.isArray(links) ? links : []).filter((id) => typeof id === 'string')
  const linked = trail.length ? await linkedSlates(look, named) : []
  // a slate they can't open takes as long as any other they can't (actions/slate-access.mjs)
  if (!trail.length || linked.some(({ state }) => state === 'none')) await sameTime(began)
  return { trail, links: linked }
}

/**
 * Whether `parent` may be set as the parent of `child`: another slate, both readable, and no loop
 * (the parent's own trail does not pass through the child).
 */
export async function parentAllowed(look, child, parent) {
  if (!validShareId(child)) return false
  if (parent === null) return true
  if (!validShareId(parent) || parent === child) return false
  const up = await walkTrail(look, parent)
  return up.length > 0 && !up.some((e) => e.shareId === child)
}
