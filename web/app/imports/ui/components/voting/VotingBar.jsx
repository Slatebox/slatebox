// Dot voting and the shared timer on the canvas: the bar at the top of the canvas while a vote or a
// timer is on, for everyone on the slate (guests too). It reads this viewer's own view of the vote
// (the votes.forSlate publication: your dots, who has voted, the tallies once revealed) and calls the
// same actions every agent calls (votes.*, timer.set), so a dot from the bar and one from an MCP
// client meet the same rules. "Vote and timer" in the slate menu opens its setup.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { useTracker } from 'meteor/react-meteor-data'
import { atom, useAtom } from 'jotai'
import VotingBarView from './VotingBarView'
import { barModel, voteDelight } from './voting-bar-model.mjs'
import { cheer } from '../../delight/cheer'

export { voteSelection } from './voting-bar-model.mjs'

// One row per slate this screen watches, made for this viewer on the server (server/voting/meteor.js).
export const SlateVoteViews = new Mongo.Collection('slateVoteViews')

// The slate menu's "Vote and timer" opens the setup (true); the bar's Close closes it.
export const votingSetupOpen = atom(false)

// A dot on a note added a moment ago can reach the server before the note is saved: asked again once.
const RETRY_NOT_FOUND_MS = 1500

export default function VotingBar({ shareId, selectedIds = [], selectedLabel = '' }) {
  const [setup, setSetup] = useAtom(votingSetupOpen)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [allResults, setAllResults] = React.useState(false)
  const view = useTracker(() => {
    if (!shareId) return null
    Meteor.subscribe('votes.forSlate', shareId)
    return SlateVoteViews.findOne(shareId) || null
  }, [shareId])
  // The server's time on this screen, so every screen counts down to the same second.
  const offset = React.useMemo(() => (view?.serverNow ? view.serverNow - Date.now() : 0), [view?.serverNow])
  const [now, setNow] = React.useState(() => Date.now())
  const ticking = view?.timer?.state === 'running'
  React.useEffect(() => {
    if (!ticking) return undefined
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [ticking])
  React.useEffect(() => { setSetup(false); setNotice(''); setError(''); setAllResults(false) }, [shareId]) // eslint-disable-line react-hooks/exhaustive-deps

  const model = barModel(view, { selectedIds, selectedLabel, now: now + offset, setup, me: Meteor.userId() || 'me', allResults })
  if (!model.show) return null

  const onCall = async (method, input = {}) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      let answer
      try {
        answer = await Meteor.callAsync(method, { shareId, ...input })
      } catch (e) {
        if (method !== 'votes.cast' || e.error !== 'not_found') throw e
        await new Promise((resolve) => setTimeout(resolve, RETRY_NOT_FOUND_MS))
        answer = await Meteor.callAsync(method, { shareId, ...input })
      }
      if (method === 'votes.start' || method === 'timer.set') setSetup(false)
      // Feedback is fun: a dot ripples the note it went on; the reveal is a burst (still with reduced motion).
      const joy = voteDelight(method, input)
      if (joy) cheer('vote', joy.event, joy.at)
      if (method === 'votes.summarize')
        setNotice(answer?.asked === false ? 'This vote\'s summary was asked for already. Follow it in Agent tasks.' : 'The Slatebox agent is writing a decision note. Follow it in Agent tasks.')
      return answer
    } catch (e) {
      setError(e.reason || e.message || 'That did not work. Try again.')
      return null
    } finally {
      setBusy(false)
    }
  }

  // Placed by the canvas page, at the top of the canvas's own area with the ideas bar (Canvas.jsx).
  return (
    <VotingBarView model={model} onCall={onCall} busy={busy} error={error} notice={notice}
      onSetup={() => setSetup(true)} onCloseSetup={() => setSetup(false)} onShowAll={() => setAllResults(true)} />
  )
}
