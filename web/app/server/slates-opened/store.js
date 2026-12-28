// The addresses of new-slate pages that were just opened, on the app's collection (rows.mjs has what is kept and for how
// long). Apart from meteor.js, so the paths that delete slates and accounts import only this.
import { Mongo } from 'meteor/mongo'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createOpenedRows } from './rows.mjs'

export const Opened = new Mongo.Collection('slatesOpened')
export const openedRows = createOpenedRows({ opened: Opened.rawCollection() })

// every path that deletes an account (users.delete, a member removed, a team deleted, a student removed, an empty account)
addRemovalHooks({ accountRemoved: (userId) => openedRows.forgetPerson(userId) })
