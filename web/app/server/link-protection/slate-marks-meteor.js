// The Meteor side of slate-marks.mjs: this server's one watcher of the slates its open pages follow.
import { Meteor } from 'meteor/meteor'
import { Slates } from '../../imports/api/common/models'
import { createSlateMarks } from './slate-marks.mjs'

const marks = createSlateMarks({
  collection: Slates.rawCollection(),
  clusterTime: async () => (await Slates.rawDatabase().command?.({ ping: 1 }))?.operationTime ?? null,
  // a database without change streams (one that is no replica set): each page's own observer, as Meteor does it there
  observe: (slateId, fields, onChange) => Slates.find({ _id: slateId }, { fields: Object.fromEntries(fields.map((field) => [field, 1])) })
    .observeChangesAsync({ changed: onChange, removed: onChange }),
  onError: (error) => console.warn('What open pages follow of their slates is read again:', error?.message ?? error), // eslint-disable-line no-console
})

/** Calls onChange when one of these fields of the slate changes, or the slate goes. → a handle with stop(). */
export const followSlate = (slateId, fields, onChange) => marks.follow(slateId, fields, Meteor.bindEnvironment(onChange))
