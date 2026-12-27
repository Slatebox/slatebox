// Make a course from a slate, the Meteor side: a slate the person may open (the canvas's own rule,
// resolvePresentationSlate), and the child slates its drill links open that they may open too, as the course builder's
// source (slate-source.mjs slateCourseSource). Read only: a recipe-kept slate is read, never changed.
import { Meteor } from 'meteor/meteor'
import { classCopyMark } from '../classroom/outside-search-meteor.js'
import { strongest } from '../classroom/class-mark.mjs'
import { checkCopies } from './check-copy-meteor.js'
import { drillTargets, slateCourseSource, tooManyNotes } from './slate-source.mjs'

const SHARE_ID = /^[A-Za-z0-9_-]{1,64}$/

/** The slate as this person may read it, or null when it isn't open to them. */
export async function openable(shareId, userId) {
  if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) return null
  // loaded on use: the canvas's access rule imports the action registry, which imports the learn wiring
  const { resolvePresentationSlate } = await import('../methods/creative-slates')
  const access = await resolvePresentationSlate(shareId, userId || null).catch(() => null)
  // the course builder's agent reads it, as this person may read it
  return checkCopies.forReader(access?.slateBase || null, { canEdit: access?.canEdit, isOwner: Boolean(userId) && access?.slateBase?.userId === userId })
}

/** (principal, shareId) → slateCourseSource() | null (null: not a slate the person may open), and classCopy: what is made from it carries (classroom/class-mark.mjs). */
export async function readSlateSource(principal, shareId) {
  const userId = principal?.userId || null
  const slate = await openable(shareId, userId)
  if (!slate) return null
  // the note count first: nothing else is read or worked out for a slate past it
  if (tooManyNotes(slate.nodes)) return { ok: false, reason: 'too_many_notes' }
  const origin = Meteor.settings.public?.baseUrl || Meteor.absoluteUrl().replace(/\/$/, '')
  const children = []
  let mark = (await classCopyMark({ shareId })).classCopy
  for (const childId of drillTargets({ nodes: slate.nodes || [], viewerId: userId, origin })) {
    if (childId === shareId) continue
    const child = await openable(childId, userId)
    if (!child) continue
    children.push({ shareId: childId, title: child.options?.name || child.options?.title || '', nodes: child.nodes || [] })
    mark = strongest(mark, (await classCopyMark({ shareId: childId })).classCopy)
  }
  const source = slateCourseSource({
    slate: { shareId, title: slate.options?.name || slate.options?.title || 'Your slate', nodes: slate.nodes || [], locked: Boolean(slate.options?.isLocked || slate.managedBy) },
    children,
    viewerId: userId,
    origin,
  })
  return { ...source, classCopy: strongest(mark) }
}
