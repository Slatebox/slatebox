// The student mark (student-marks.mjs) on the app's collections.
import { MongoInternals } from 'meteor/mongo'
import { createStudentMarks } from './student-marks.mjs'

const raw = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const marks = () => createStudentMarks({ slates: raw('slates'), slateTrash: raw('slateTrash'), events: raw('slateEvents'), comments: raw('comments'), slateAccess: raw('slateAccess'), attestations: raw('slateAttestations') })

/** Before a student's account is deleted: what they touched of others' says so (student-marks.mjs). */
export const markTouchedBy = (userId) => marks()(userId)
