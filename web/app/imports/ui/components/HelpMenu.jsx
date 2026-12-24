// Help and support: a row in the navigation that opens a short menu (common/supportLinks.mjs): the help center, the
// community, a bug report filled in with the app version and browser, the contact form, and last a quiet link to the
// source on GitHub. When the support chat is
// loaded on this deployment, it is offered first. What's new (common/whatsNew.mjs) opens slatebox.com/changelog at this
// release line, with a dot on it and on the row until it has been opened on this line. Send feedback
// (everyone, signed in or not) opens the feedback dialog (components/feedback/FeedbackDialog.jsx), first after the support chat.
// Install app (api/common/install-app.mjs) is listed only where the browser can install Slatebox right now, and is
// the only place the app mentions installing: Slatebox never offers it by itself.
import React, { Suspense, useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Tooltip from '@mui/material/Tooltip'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import HelpOutlineIcon from '@mui/icons-material/HelpOutline'
import { lazy } from '../common/guarded'
import { isUnread, markSeen, readSeen } from '../common/whatsNew.mjs'
import release from '../common/release.json'

// The menu itself, fetched when the row is pointed at, or pressed (HelpMenuList.jsx)
const loadList = () => import('./HelpMenuList')
const HelpMenuList = lazy(loadList)
HelpMenuList.what = 'Help and support'
const soon = () => { loadList().catch(() => { /* asked for again when pressed */ }) }
const storage = () => (typeof window === 'undefined' ? undefined : window.localStorage)

// A small dot that says "something new here"; the words for screen readers go with the item it sits on.
function UnreadDot({ sx }) {
  return <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'primary.main', flex: 'none', ...sx }} />
}

export default function HelpMenu({ collapsed = false, onDone }) {
  const [anchor, setAnchor] = useState(null)
  // once opened it stays, so it closes as a menu does and gives the focus back
  const [wanted, setWanted] = useState(false)
  const open = (e) => { setAnchor(e.currentTarget); setWanted(true) }
  const close = () => setAnchor(null)
  const done = () => { close(); onDone?.() }
  const [unread, setUnread] = useState(false)
  useEffect(() => { setUnread(isUnread(readSeen(storage()), release.version)) }, [])
  const openWhatsNew = () => { markSeen(storage(), release.version); setUnread(false); done() }
  return <Box component="li" sx={{ listStyle: 'none' }}>
    <Tooltip placement="right" title={collapsed ? `Help and support${unread ? ': something new' : ''}` : ''}>
      <ListItemButton id="help-menu-button" aria-haspopup="menu" aria-expanded={anchor ? 'true' : undefined} aria-controls={anchor ? 'help-menu' : undefined}
        aria-label={unread ? 'Help and support, something new' : undefined}
        onClick={open} onPointerEnter={soon} onFocus={soon} sx={{ mx: .5, borderRadius: 1, color: 'shell.ink' }}>
        {/* The row's dot sits on the icon, collapsed or not: at the 205px drawer the label fills the row, and a dot
            after it overlapped the "t" of "support". */}
        <ListItemIcon sx={{ color: 'inherit', position: 'relative' }}><HelpOutlineIcon />
          {unread && <UnreadDot sx={{ position: 'absolute', top: 0, left: 18 }} />}</ListItemIcon>
        <ListItemText primary="Help and support" sx={{ ml: -2 }} />
      </ListItemButton>
    </Tooltip>
    {wanted && <Suspense fallback={null}><HelpMenuList again={Boolean(anchor)} anchor={anchor} close={close} done={done} unread={unread} openWhatsNew={openWhatsNew} dot={<UnreadDot sx={{ ml: 1.5 }} />} /></Suspense>}
  </Box>
}
