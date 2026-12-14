// The secret a person's slate key is made with (person-key.mjs): the collaboration relay's secret key when the relay is
// set up, else one made once per server process, so a person's tabs still count once (collaborator-details.mjs). Shared
// by collaborators.init and the guest sharer's name (sharer-name.mjs), so a guest sharer is named as their peers see them.
import { randomBytes } from 'node:crypto'

export const PROCESS_SECRET = randomBytes(32).toString('hex')

/** The secret for settings (Meteor.settings): the relay's secretKey when its key pair is set, else PROCESS_SECRET. */
export function presenceSecret(settings) {
  const { publicKey, secretKey } = settings?.slateboxAPI ?? {}
  const set = (value) => typeof value === 'string' && value.length > 0
  return set(publicKey) && set(secretKey) ? secretKey : PROCESS_SECRET
}
