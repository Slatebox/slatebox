// What slates remember of their last saves is looked at every hour (common/touches-tidy.mjs), by one server for all.
import { Meteor } from 'meteor/meteor'
import { Slates } from '../imports/api/common/models'
import { createTouchTidy } from './common/touches-tidy.mjs'
import { singleton } from './singleton'
import { SlateTrash } from './trash/meteor'

export const touchTidy = createTouchTidy({ slates: Slates.rawCollection(), trash: SlateTrash.rawCollection() })

Meteor.startup(() => {
  singleton('slates.touches', 60 * 60 * 1000, () => touchTidy.sweep()
    .catch((error) => console.log('[touches] the look failed; it runs again in an hour', { name: error?.name })), { firstAfterMs: 6 * 60 * 1000 }) // eslint-disable-line no-console
})
