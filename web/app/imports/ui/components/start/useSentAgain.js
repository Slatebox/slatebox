import { useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { claimRefused, readRefused, today } from './keptTalk.mjs'

/**
 * What the meter refused a guest (a message, or Build it) goes again by itself, once, as soon as they have saved their work (or on another day), also after the page
 * was loaded again. takeBack(words): they leave the box, where they stood since they were refused. What does not go this time either is theirs again: giveBack(words).
 */
export default function useSentAgain({ shareId, refusal, waiting, send, build, takeBack, giveBack }) {
  const anonymous = useTracker(() => { const user = Meteor.user(); return user ? user.isAnonymous === true : null }, [])
  const now = useRef(null)
  now.current = { send, build, takeBack, giveBack }
  useEffect(() => {
    if (anonymous === null || waiting) return
    const who = Meteor.userId(), kept = readRefused(shareId, who)
    if (!kept || (anonymous && kept.day === today())) return
    claimRefused(shareId, who, kept.id).then(async (one) => {
      if (one?.build) { now.current.build({ auto: one.auto === true }); return }
      if (one) now.current.takeBack(one.message)
      if (one && !await now.current.send(one.message, { planNow: one.planNow === true, auto: one.auto === true, sent: one.files ?? null })) now.current.giveBack(one.message)
    })
  }, [anonymous, waiting, refusal, shareId])
}
