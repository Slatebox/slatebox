// The sign-up after the viewer card (viewer-copy.mjs): a guest made their own copy of someone else's slate, or pressed
// Start your own slate, and within VIEWER_SIGNUP_DAYS this browser is signed in to a saved account (the save-your-work
// flow, Google, a passkey, the registration dialog). The saved account's page says so once (growth.viewer signup,
// '<surface>-<offer>'): a Google sign-up may be another account than the guest's, so no server step could tie it back.
// The joiner card's keep or Start (joiner-keep.mjs) is said the same way (growth.joiner signup, '<moment>-<offer>').
// Draws nothing; mounted with the slate nudges (MainPaper.jsx) for anyone with an account or a guest session.
import { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { isMember } from '../../api/common/account-kind.mjs'
import { forgetPendingViewer, reportViewer, takePendingViewer } from './viewerCopyReport'
import { forgetPendingJoiner, reportJoiner, takePendingJoiner } from './joinerReport'

let reported = false
let joinerReported = false

export default function ViewerCopySignup() {
  const member = useTracker(() => isMember(Meteor.user()), [])
  // and the same for "Keep what you made here" (joiner-keep.mjs): a keep or a Start on someone else's slate, then a sign-up
  useEffect(() => {
    if (!member || joinerReported) return
    const pending = takePendingJoiner()
    if (!pending) return
    joinerReported = true
    reportJoiner('signup', `${pending.moment}-${pending.offer}`, { retryMs: 5000 }).finally(forgetPendingJoiner)
  }, [member])
  useEffect(() => {
    if (!member || reported) return
    const pending = takePendingViewer()
    if (!pending) return
    reported = true
    // the account's funnel row may be a moment behind a brand-new account: asked once more a few seconds later
    reportViewer('signup', `${pending.surface}-${pending.offer}`, { retryMs: 5000 }).finally(forgetPendingViewer)
  }, [member])
  return null
}
