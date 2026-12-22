// The mark of a published course's slate (options.learn), and whether a slate carries it rightly. The publisher
// (course-publish.mjs) gives each slate an id made of the course, the version and the slate's key; a mark is one only on
// the slate with that id. No Meteor.
import { createHash } from 'node:crypto'

/** A course slate's _id: the same for the same item, version and slate key (so a retried publish finds its own). */
export const courseSlateId = (itemId, version, key) =>
  'crs' + createHash('sha256').update(`${itemId}:${version}:${key}`).digest('hex').slice(0, 21)

/** What a reader of a slate asks of it to know a course slate (with _id). */
export const COURSE_MARK_FIELDS = Object.freeze({ 'options.learn.compiled': 1, 'options.learn.itemId': 1, 'options.learn.version': 1, 'options.learn.key': 1 })

/** Whether a slate document is a published course slate (only its owner edits it). */
export const isCourseSlate = (slate) => {
  const mark = slate?.options?.learn
  return mark?.compiled === true && slate._id === courseSlateId(mark.itemId, mark.version, mark.key)
}
