// What the bell (MessagesMenu.jsx) and the dot on a slate's menu button count. On its own, so a slate's bar can show the dot
// without the bell's list (2026-12-24): a guest has no notifications.
import { useTracker } from 'meteor/react-meteor-data'
import CONSTANTS from '../../api/common/constants'
import { Messages } from '../../api/common/models'

// The unread count is the notifications the list shows: system messages, nothing else.
export function useUnreadNotifications() {
  return useTracker(() => Messages.find({ type: CONSTANTS.messageTypes.system, read: false }).count())
}

// Readable on the dark and light header alike (about 4.8:1 against white text).
export const unreadColor = '#c2412d'
