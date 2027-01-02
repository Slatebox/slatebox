// Which step the infographic being made is at, for the words of the wait (chat-words.mjs infographicWaitWords). `request`: the
// number of the request that is being answered (null: none), a new one for each try, so none starts with the step of the one
// before. Not its turn's id, which Try again keeps.
import { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { askMaking } from './making.mjs'

export default function useMaking(shareId, request) {
  const [at, setAt] = useState(null)
  useEffect(() => request
    ? askMaking({ call: () => Meteor.callAsync('canvasConversation.making', shareId), onStep: (step) => setAt({ request, step }) })
    : undefined, [shareId, request])
  return at && at.request === request ? at.step : null
}
