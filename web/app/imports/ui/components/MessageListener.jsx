import { Meteor } from 'meteor/meteor'
import React from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { useNavigate } from '../router'
import { Messages } from '../../api/common/models'
import CONSTANTS from '../../api/common/constants'
import { priorityQuery } from '../../api/common/priority-messages.mjs'
import PriorityMessages from './PriorityMessages.jsx'

const markRead = (_id) => { Messages.updateAsync({ _id }, { $set: { read: true } }).catch(() => {}) }

// The signed-in person's system messages (the bell's list, MessagesMenu.jsx), and their priority messages opened as
// dialogs (PriorityMessages.jsx).
export default function MessageListener(props) {
  const navigate = useNavigate(props)
  // A plain (synchronous) tracker: the client's collection answers at once. It was an async tracker, which only ever
  // gave back a promise, so no priority message ever opened its dialog (PROD v2.59.0).
  const unread = useTracker(() => {
    // only with a session: the server publishes nothing to a visitor (a public page's first round trip skips it)
    if (Meteor.userId()) {
      Meteor.subscribe(CONSTANTS.publications.messages, {
        types: [CONSTANTS.messageTypes.system],
      })
    }
    const userId = Meteor.userId()
    return userId ? Messages.find(priorityQuery(userId, CONSTANTS.messageTypes.system)).fetch() : []
  }, [])
  return <PriorityMessages messages={unread} markRead={markRead} navigate={navigate} />
}
