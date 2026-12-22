// Whether the signed-in account administers this Slatebox server (the uberMensch claim, no team
// needed): null while unknown, then true or false. The server answers (admin.status, for the
// caller's own account only) and stays the gate: every admin page's methods check the claim again.
// Asked once the sign-in is through, once per account, and shared by every component that wants it.
// Only an answer the server gave for this account counts (server-admin-asked.mjs says why).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import CONSTANTS from '../../api/common/constants'
import { createAdminAsker } from '../../api/common/server-admin-asked.mjs'

const asker = createAdminAsker({ ask: () => Meteor.callAsync(CONSTANTS.methods.admin.status) })

export default function useServerAdmin() {
  const { userId, guest, signingIn } = useTracker(() => ({ userId: Meteor.userId(), guest: Boolean(Meteor.user()?.isAnonymous), signingIn: Boolean(Meteor.loggingIn()) }))
  const [known, setKnown] = React.useState({ userId: null, admin: null })
  React.useEffect(() => {
    if (!userId || guest || signingIn) return undefined
    return asker.follow(userId, (admin) => setKnown({ userId, admin }))
  }, [userId, guest, signingIn])
  if (!userId || guest) return false
  return known.userId === userId ? known.admin : null
}
