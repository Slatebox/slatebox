import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '/imports/api/common/constants'

// A sign-in already under way (a saved session resuming, a password or passkey sign-in) finishes
// first: a guest is never made over it, and none at all when it ends signed in.
const signInSettled = () => new Promise((resolve) => {
  Tracker.autorun((computation) => {
    if (Meteor.loggingIn()) return
    computation.stop()
    resolve(Boolean(Meteor.userId()))
  })
})

const createAnonymousUser = async ({ referralCode, creativeEditLink } = {}) => {
  if (await signInSettled()) return undefined
  return new Promise(async (resolve, reject) => {
    try {
      // The server makes the guest and hands back a session token: a guest has no password.
      const { token } = creativeEditLink
        ? await Meteor.callAsync('creativeSlates.createGuest', creativeEditLink)
        : await Meteor.callAsync(CONSTANTS.methods.users.createAnonymous, referralCode ? { referralCode } : {})
      Meteor.loginWithToken(token, (err) => {
        if (err) reject(err)
        else resolve()
      })
    } catch (err) {
      console.error('error creating user', err)
      reject(err)
    }
  })
}
export default createAnonymousUser
