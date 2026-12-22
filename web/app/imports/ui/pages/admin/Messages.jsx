// Admin › Messages (/admin/messages): send a priority message, a dialog each person sees once, to everyone, a team or
// one person, and see how many have read each (MessagesView.jsx). For the server administrator only: the route shows
// it to them alone and every method checks again (server/methods/messages.js). Its own chunk (SBRoutes lazy).
import React, { useCallback } from 'react'
import { Meteor } from 'meteor/meteor'
import AppPage from '../../common/AppPage'
import AdminNavigation from './AdminNavigation'
import MessagesView from './MessagesView'

export default function Messages() {
  const call = useCallback((name, ...args) => Meteor.callAsync(name, ...args), [])
  return (
    <AppPage navigation={<AdminNavigation />} title="Messages" subtitle="Send an important message. It opens once for each person you choose and stays in their bell.">
      <MessagesView call={call} />
    </AppPage>
  )
}
