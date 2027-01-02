// The previews that wait for Keep (held.mjs), sealed with the secret all servers of this app share.
import { Meteor } from 'meteor/meteor'
import { presenceSecret } from '../common/presence-secret.mjs'
import { shownOrFree } from '../metering/context.mjs'
import { stoppable } from '../metering/left-asks-meteor.js'
import { createHeld } from './held.mjs'

export const held = createHeld({ secret: () => presenceSecret(Meteor.settings), orFree: shownOrFree, stoppable })
