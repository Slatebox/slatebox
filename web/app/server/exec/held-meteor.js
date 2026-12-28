// The previews that wait for Keep (held.mjs), sealed with the secret all servers of this app share.
import { Meteor } from 'meteor/meteor'
import { presenceSecret } from '../common/presence-secret.mjs'
import { createHeld } from './held.mjs'

export const held = createHeld({ secret: () => presenceSecret(Meteor.settings) })
