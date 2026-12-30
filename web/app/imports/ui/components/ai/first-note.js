// The note a kind of slate begins with, taken back when nothing was drawn (drawing.mjs), on the page: never one that somebody
// commented on, or that this person is writing in.
import { Comments } from '../../../api/common/models'
import { writtenIn } from '../../../api/client/noteGone'
import { takeNoteBack } from './drawing.mjs'

export const takeFirstNoteBack = (drawing, slate) => takeNoteBack(drawing, slate,
  (id) => Boolean(Comments.findOne({ nodeId: id })) || writtenIn(slate.v2)?.node.id === id)
