// Admin › Messages (/admin/messages): send a priority message, a dialog each person sees once, to everyone, a team or
// one person, and see how many have read each (MessagesView.jsx). For the server administrator only: the route shows
// it to them alone and every method checks again (server/methods/messages.js). Its own chunk (SBRoutes lazy).
import React, { useCallback } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import AppPage from '../../common/AppPage'
import { ADMIN_SECTIONS, SELF_HOST_SECTIONS, selfHostedServer } from '../../../api/common/server-admin.mjs'
import MessagesView from './MessagesView'

export default function Messages() {
  const sections = selfHostedServer(Meteor.settings) ? [...ADMIN_SECTIONS, ...SELF_HOST_SECTIONS] : ADMIN_SECTIONS
  const call = useCallback((name, ...args) => Meteor.callAsync(name, ...args), [])
  return (
    <AppPage title="Messages" subtitle="Send an important message. It opens once for each person you choose and stays in their bell.">
      <Box component="nav" aria-label="Admin sections" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 3 }} data-admin-sections="">
        {sections.map((section) => (
          <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation
            variant={section.id === 'messages' ? 'contained' : 'outlined'} aria-current={section.id === 'messages' ? 'page' : undefined}>
            {section.id === 'overview' ? 'Overview' : section.title}
          </Button>
        ))}
      </Box>
      <MessagesView call={call} />
    </AppPage>
  )
}
