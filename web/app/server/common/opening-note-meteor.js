// The Meteor side of opening-note.mjs: slates.open gives the note, slateOperationRuns reads it.
import { Accounts } from 'meteor/accounts-base'
import { Meteor } from 'meteor/meteor'
import { createOpeningNotes } from './opening-note.mjs'
import { presenceSecret } from './presence-secret.mjs'
import { seatPrints } from './relay-seats-meteor'

const notes = createOpeningNotes({ secret: () => presenceSecret(Meteor.settings), prints: (seats) => seatPrints(seats) })

const whoOf = ({ userId, connection }, page) => ({
  userId: userId || null,
  login: (userId && connection && Accounts._getLoginToken?.(connection.id)) || null, // eslint-disable-line no-underscore-dangle
  page: typeof page === 'string' ? page : null,
})

// (a read that failed: no note, and the page asks for one again, after a while)
const none = (error) => { console.warn('A slate\'s opening could not be read.', error?.message); return null } // eslint-disable-line no-console

/** call: a method's or a publication's `this`; page: what the page calls itself. */
export const giveOpening = (call, slate, page) => notes.give(slate._id, whoOf(call, page), slate.revision).catch(none)
export const readOpening = (call, slate, { note, page }) => notes.read(note, slate._id, whoOf(call, page)).catch(none)
