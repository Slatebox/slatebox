// Private ideas on the canvas: the bar at the top of the canvas while a private round is on, for
// everyone on the slate. It reads this viewer's own view of the round (the ideas.forSlate publication:
// your own ideas and how many are in, never anyone else's words) and calls the same actions every
// agent calls (ideas.*). "Private ideas" in the slate menu opens its setup.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { useTracker } from 'meteor/react-meteor-data'
import { atom, useAtom } from 'jotai'
import IdeasBarView from './IdeasBarView'
import { ideasModel } from './ideas-bar-model.mjs'
import { cheer } from '../../delight/cheer'

// One row per slate this screen watches, made for this viewer on the server (server/ideas/meteor.js).
export const SlateIdeaViews = new Mongo.Collection('slateIdeaViews')

// The slate menu's "Private ideas" opens the setup (true); the bar's Close closes it.
export const ideasSetupOpen = atom(false)

// Where an idea's burst starts: the bar's Add button, else the middle of the page.
const origin = () => {
  const box = typeof document !== 'undefined' && document.querySelector('[data-ideas-add]')?.getBoundingClientRect?.()
  return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null
}

export default function IdeasBar({ shareId }) {
  const [setup, setSetup] = useAtom(ideasSetupOpen)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const view = useTracker(() => {
    if (!shareId) return null
    Meteor.subscribe('ideas.forSlate', shareId)
    return SlateIdeaViews.findOne(shareId) || null
  }, [shareId])
  React.useEffect(() => { setSetup(false); setNotice(''); setError('') }, [shareId]) // eslint-disable-line react-hooks/exhaustive-deps

  const model = ideasModel(view, { setup })
  if (!model.show) return null

  const onCall = async (method, input = {}) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const answer = await Meteor.callAsync(method, { shareId, ...input })
      if (method === 'ideas.start') setSetup(false)
      // Feedback is fun: an idea in is a small burst from the bar (it is not on the slate yet); the reveal a bigger one.
      if (method === 'ideas.add' && !input.remove) cheer('idea', 'add', { origin: origin(), reason: 'added' })
      if (method === 'ideas.reveal') cheer('idea', 'reveal', { reason: 'revealed' })
      if (method === 'ideas.cluster')
        setNotice(answer?.asked === false ? 'This round\'s grouping was asked for already. Follow it in Agent tasks.' : 'The Slatebox agent is grouping the ideas into themes. Follow it in Agent tasks.')
      return answer
    } catch (e) {
      setError(e.reason || e.message || 'That did not work. Try again.')
      return null
    } finally {
      setBusy(false)
    }
  }

  return (
    <IdeasBarView model={model} onCall={onCall} busy={busy} error={error} notice={notice}
      onSetup={() => setSetup(true)} onCloseSetup={() => setSetup(false)} />
  )
}
