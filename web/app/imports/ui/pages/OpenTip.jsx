import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Navigate, useParams } from '../router'
import { privacySignal } from '../../api/common/privacy-signal.mjs'

export default function OpenTip() {
  const { link } = useParams()
  const { id, wait, guest } = useTracker(() => ({
    id: Meteor.userId(), wait: Meteor.loggingIn() || !!(Meteor.userId() && !Meteor.user()), guest: Meteor.user()?.isAnonymous,
  }), [])
  const [result, setResult] = useState(null)
  const valid = /^[a-f0-9]{48}$/.test(link)
  useEffect(() => {
    let current = true
    if (!wait && id && !guest && valid) {
      Meteor.callAsync('tips.follow', link, !privacySignal()).then(path => {
        if (current) setResult({ id, link, path })
      }, () => { if (current) setResult({ id, link, path: null }) })
    }
    return () => { current = false }
  }, [id, wait, guest, valid, link])
  if (!valid) return <Navigate to="/" replace />
  if (!wait && (!id || guest)) return <Navigate to={'/login?tip=' + link} replace />
  if (wait || result?.id !== id || result?.link !== link) return <p role="status">Opening Slatebox…</p>
  if (result.path) return <Navigate to={result.path} replace />
  return <main style={{ margin: '15vh auto', padding: 24, maxWidth: 420 }}>
    <h1>Can’t open this link</h1>
    <p>Check that you’ve signed in with the account that received the email. Links expire after 30 days.</p>
    <a href="/">Go to my Slatebox</a>
  </main>
}
