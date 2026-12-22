// A person's priority messages (priority-messages.mjs: priority 10+, a title, recent), each opened as a dialog once:
// the oldest first, one at a time. Closing it (OK, Open, the X, Escape, a click outside) marks it read, so it is not
// shown again on a reload or in another tab (the other tab's dialog goes when the read lands). Prop-driven, no Meteor
// (MessageListener.jsx feeds it; scripts/priority-messages.test.mjs renders it).
import React, { Suspense, useRef, useState } from 'react'
import { nextPriorityMessage } from '../../api/common/priority-messages.mjs'
import { lazy } from '../common/guarded'

// The dialog loads the first time a priority message arrives, never in a page's first load
// (perf/app-eager-headroom-1217).
const PriorityMessageDialog = lazy(() => import('./PriorityMessageDialog.jsx'))
PriorityMessageDialog.what = 'A message for you'

/** messages: the person's unread priority messages; markRead(id); navigate(url); now(): the clock. */
export default function PriorityMessages({ messages, markRead, navigate, now = Date.now }) {
  // ids closed in this page: never shown twice, even before the read reaches the server
  const shown = useRef(new Set())
  const [, closed] = useState(0)
  const message = nextPriorityMessage(messages, shown.current, now())
  if (!message) return null

  const close = (url) => {
    shown.current.add(message._id)
    markRead(message._id)
    closed((n) => n + 1)
    if (url) navigate(url)
  }

  return (
    <Suspense fallback={null}>
      <PriorityMessageDialog key={message._id} message={message} onClose={close} />
    </Suspense>
  )
}
