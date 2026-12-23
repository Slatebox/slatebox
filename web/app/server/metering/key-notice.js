// Says once, as the server starts, what doesn't work without SLATEBOX_KEY_ENCRYPTION_KEY (vault.mjs). The server starts either way.
import { Meteor } from 'meteor/meteor'
import { masterKeyNotice } from './vault.mjs'

Meteor.startup(() => {
  const line = masterKeyNotice()
  if (line) console.warn(line)
})
