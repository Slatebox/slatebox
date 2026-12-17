/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Popover from '@mui/material/Popover'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import InfoIcon from '@mui/icons-material/Info'
import AnnouncementIcon from '@mui/icons-material/Announcement'
import NotificationsIcon from '@mui/icons-material/Notifications'
import Badge from '@mui/material/Badge'
import { Link as RouterLink } from '../router'
import Link from '@mui/material/Link'
import Tooltip from '@mui/material/Tooltip'
import Button from '@mui/material/Button'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import CONSTANTS from '../../api/common/constants'
import { Messages } from '../../api/common/models'
import { RESOLVED_WORDS, messageLinks } from './messageLinks.mjs'

// A message's dialog (the confirm dialog, its own root): loads when a message that opens one is clicked, never in a
// page's first load (perf/app-eager-headroom-1217).
const showModal = (props) => import('../common/confirm').then(({ default: confirmService }) => confirmService.show(props))

// The unread count is the notifications this list shows: system messages, nothing else.
export function useUnreadNotifications() {
  return useTracker(() => Messages.find({ type: CONSTANTS.messageTypes.system, read: false }).count())
}

// Readable on the dark and light header alike (about 4.8:1 against white text).
export const unreadColor = '#c2412d'

// Opening a notification (its slate, its details) counts it as read.
const markRead = (message) => { if (!message.read) Messages.updateAsync({ _id: message._id }, { $set: { read: true } }).catch(() => {}) }

// An alert's ids and the rest (admin-alerts.mjs details), and how many times it was raised today,
// small under its headline.
export function messageNote(message) {
  const parts = []
  if (typeof message.details === 'string' && message.details) parts.push(message.details)
  if (Number.isFinite(message.repeats) && message.repeats > 1) parts.push(`Raised ${message.repeats} times since ${new Date(message.firstAt ?? message.timestamp).toLocaleString()}.`)
  return parts.join(' ')
}

function Note({ message }) {
  const note = messageNote(message)
  return <>
    {note && <Typography variant="caption" component="div" data-message-details="" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>{note}</Typography>}
    <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>{new Date(message.timestamp).toLocaleString()}</Typography>
  </>
}

// `onFollow` closes the list when a notification takes the person to its slate.
function RenderMessage({ message, onFollow }) {
  const theme = useTheme()
  const [url, setUrl] = React.useState(null)
  React.useEffect(() => {
    if (message.action?.type !== CONSTANTS.messageActionTypes.slate) return
    Meteor.callAsync(CONSTANTS.methods.users.getSlateAccessUrl, {
      userId: Meteor.userId(), slateId: message.slateId, nodeId: message.nodeId,
    }).then(setUrl, () => setUrl(null))
  }, [message._id])
  if (message.action?.type === CONSTANTS.messageActionTypes.slate) {
    return url
      ? <Link component={RouterLink} to={url} onClick={() => { markRead(message); onFollow?.() }} variant="body2" sx={{ fontWeight: message.read ? 400 : 700 }}>{message.text}</Link>
      : <Box><Typography variant="caption" color="error">You no longer have access to this slate.</Typography>
          <Typography variant="body2">{message.text}</Typography></Box>
  }
  const links = messageLinks(message)
  if (links.primary) {
    // a Sync to GitHub pull request opens on GitHub (a new tab); its second action opens the recipe here
    return <Box>
      {links.primary.external
        ? <Link href={links.primary.url} target="_blank" rel="noopener noreferrer" onClick={() => markRead(message)} variant="body2" data-message-external="" sx={{ fontWeight: message.read ? 400 : 700 }}>{message.text}</Link>
        : <Link component={RouterLink} to={links.primary.url} onClick={() => { markRead(message); onFollow?.() }} variant="body2" sx={{ fontWeight: message.read ? 400 : 700 }}>{message.text}</Link>}
      {links.resolved && <Typography variant="caption" component="div" data-message-resolved={links.resolved} sx={{ color: links.resolved === 'merged' ? 'success.main' : 'text.secondary', fontWeight: 600 }}>{RESOLVED_WORDS[links.resolved]}</Typography>}
      {links.secondary && <Link component={RouterLink} to={links.secondary.url} onClick={() => { markRead(message); onFollow?.() }} variant="caption" data-message-secondary="" sx={{ display: 'inline-block', mt: .25 }}>{links.secondary.label}</Link>}
      <Note message={message} />
    </Box>
  }
  if (message.action?.type === CONSTANTS.messageActionTypes.modal) {
    return <Button size="small" sx={{ p: 0, textTransform: 'none', textAlign: 'left', fontWeight: message.read ? 400 : 700 }}
      onClick={() => { markRead(message); showModal({ theme, title: message.modalTitle, message: message.modalBody }) }}>{message.text}</Button>
  }
  return <Box>
    <Typography variant="body2" sx={{ fontWeight: message.read ? 400 : 700 }}>{message.text}</Typography>
    <Note message={message} />
  </Box>
}

// Notifications: the bell in the header (`variant="button"`), or a row in the app menu on a narrow
// screen (`variant="row"`, whose menu `onFollow` closes when a notification opens its slate). Both open the same 360px list. Guests have none, so neither is shown to them.
export default function MessagesMenu({ variant = 'button', onOpen, onFollow }) {
  const messages = useTracker(() =>
    Messages.find({ type: CONSTANTS.messageTypes.system }, { sort: { timestamp: -1 } }).fetch())
  const unread = useUnreadNotifications()
  const [anchorEl, setAnchorEl] = React.useState(null)
  const heading = React.useRef(null)
  const [status, setStatus] = React.useState('')
  const name = unread ? `Notifications, ${unread} unread` : 'Notifications'
  const open = (e) => { setAnchorEl(e.currentTarget); setStatus(''); onOpen?.() }
  // "Mark all as read" sits in the list's header, beside the unread count, so it is in view however
  // long the list is (owner 2026-12-02: it was at the bottom, off screen). One server write
  // (messages.markAllRead). The button goes once nothing is unread: focus moves to the heading and
  // the status line says so, so a keyboard user is not left on nothing.
  const markAllRead = async () => {
    try {
      await Meteor.callAsync(CONSTANTS.methods.messages.markAllRead)
      setStatus('All notifications marked as read.')
      heading.current?.focus()
    } catch {
      setStatus('Could not mark them as read. Try again.')
    }
  }

  const trigger = variant === 'row'
    ? <ListItemButton onClick={open} aria-haspopup="dialog" sx={{ mx: .5, borderRadius: 1, color: 'shell.ink' }}>
        <ListItemIcon sx={{ color: 'inherit' }}><NotificationsIcon /></ListItemIcon>
        <ListItemText primary="Notifications" sx={{ ml: -2 }} />
        {unread > 0 && <Box component="span" aria-label={`${unread} unread`} sx={{ minWidth: 22, height: 22, px: .75, borderRadius: 11,
          display: 'grid', placeItems: 'center', bgcolor: unreadColor, color: '#fff', fontSize: 12, fontWeight: 700 }}>{unread}</Box>}
      </ListItemButton>
    : <Tooltip title="Notifications">
        <IconButton color="inherit" aria-label={name} aria-haspopup="dialog" aria-expanded={Boolean(anchorEl)} onClick={open}>
          <Badge badgeContent={unread} overlap="circular"
            sx={{ '& .MuiBadge-badge': { bgcolor: unreadColor, color: '#fff', fontWeight: 700 } }}>
            <NotificationsIcon />
          </Badge>
        </IconButton>
      </Tooltip>

  return (
    <>
      {trigger}
      <Popover open={Boolean(anchorEl)} anchorEl={anchorEl} onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: variant === 'row' ? 'left' : 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: variant === 'row' ? 'left' : 'right' }}
        slotProps={{ paper: { role: 'dialog', 'aria-label': 'Notifications',
          sx: { width: 360, maxWidth: 'calc(100vw - 24px)', maxHeight: '70dvh', mt: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' } } }}>
        {/* wraps on a narrow phone (320px: the paper is 296px), so the button moves under the count
            instead of being cut off by the paper's overflow: hidden */}
        <Box data-notifications-header="" sx={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, rowGap: .25, px: 2, pt: 1, pb: .5,
          borderBottom: 1, borderColor: 'divider' }}>
          <Typography component="h2" variant="overline" ref={heading} tabIndex={-1} sx={{ fontWeight: 700, outline: 'none' }}>Notifications</Typography>
          {unread > 0 && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{unread} unread</Typography>}
          {unread > 0 && <Button size="small" onClick={markAllRead} data-mark-all-read="" sx={{ ml: 'auto', textTransform: 'none', whiteSpace: 'nowrap' }}>
            Mark all as read
          </Button>}
        </Box>
        <Box role="status" aria-live="polite" sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{status}</Box>
        <Box sx={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', py: 1 }}>
          {messages.length ? <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {messages.map((message) => <Box component="li" key={message._id || message.timestamp}
              sx={{ display: 'flex', gap: 1.5, px: 2, py: 1 }}>
              {message.priority === 10 ? <AnnouncementIcon fontSize="small" /> : <InfoIcon fontSize="small" />}
              <RenderMessage message={message} onFollow={() => { setAnchorEl(null); onFollow?.() }} />
            </Box>)}
          </Box> : <Typography variant="body2" sx={{ px: 2, py: 1 }}>No notifications yet.</Typography>}
        </Box>
      </Popover>
    </>
  )
}
