// Notes copied on one slate and pasted on another by hand (ui/components/clipboard/copyLayer.mjs): before the page draws them, it says
// here which slate they are from, and the one they come to is marked as a copy of that slate would be (class-mark.mjs).
//
// What the clipboard holds is somebody else's data. It names a slate and nothing more; what that slate is, is looked up here. A
// name of no slate this server ever had marks nothing, and nothing said here takes a mark away. One that was there and is gone is
// unknown, as everywhere. The answer is the same for all of them. (Whoever has a slate's id can still name it for a slate of their own and see by
// what that one is refused later that it was a class's; that it is one is all they learn.)
//
// Whoever may paste may say it: the right is a save's own (methods/native-slate-save.mjs), a visitor's without an account too.
import { carryMark } from './class-mark.mjs'

/**
 * slates: the collection. mayEdit(user, slate, { visitor, routeKey, projectKey }) whether a save of theirs is taken there.
 * gone({ id }) whether a slate of that id is in the trash, or was deleted for good. copyMark, mark: outside-search-meteor.js.
 * denied() the refusal. → notesArrive(user, { slateId, from, visitor, routeKey, projectKey })
 */
export function createNotesArrive({ slates, projection, mayEdit, gone, copyMark, mark, denied }) {
  return async function notesArrive(user, { slateId, from, ...came }) {
    const slate = await slates.findOne({ _id: slateId }, { projection })
    if (!slate || !await mayEdit(user, slate, came)) throw denied()
    if (from === slateId) return
    if (!await slates.findOne({ _id: from }, { projection: { _id: 1 } }) && !await gone({ id: from })) return
    await carryMark({ from, to: slateId, copyMark, mark })
  }
}
