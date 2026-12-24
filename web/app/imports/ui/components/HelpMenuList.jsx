// What the Help and support row opens (HelpMenu.jsx says what is in it and in which order). A chunk of its own, fetched the
// first time the row is pressed, or a moment before, when it is pointed at (2026-12-24): its icons and its links were in
// every page's first load.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined'
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined'
import BugReportOutlinedIcon from '@mui/icons-material/BugReportOutlined'
import MailOutlineIcon from '@mui/icons-material/MailOutline'
import GitHubIcon from '@mui/icons-material/GitHub'
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutline'
import NewReleasesOutlinedIcon from '@mui/icons-material/NewReleasesOutlined'
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined'
import InstallDesktopOutlinedIcon from '@mui/icons-material/InstallDesktopOutlined'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useSetAtom } from 'jotai'
import { feedbackItem, helpLinks } from '../common/supportLinks.mjs'
import { feedbackOpenAtom } from '../jotai/atoms'
import { whatsNewUrl } from '../common/whatsNew.mjs'
import release from '../common/release.json'
import { installApp, onInstallOffer, runningAsApp } from '../../api/client/offlineDevice'
import { installMenuItem } from '../../api/common/install-app.mjs'

const icons = { docs: MenuBookOutlinedIcon, community: ForumOutlinedIcon, bug: BugReportOutlinedIcon, contact: MailOutlineIcon, source: GitHubIcon }
const framed = () => { try { return window.top !== window.self } catch { return true } }

export default function HelpMenuList({ anchor, close, done, unread, dot, openWhatsNew }) {
  const chat = typeof window !== 'undefined' && window.$chatwoot
  const links = anchor ? helpLinks({ commit: Meteor.gitCommitHash, userAgent: navigator.userAgent, host: window.location.hostname }) : []
  const openFeedback = useSetAtom(feedbackOpenAtom)
  // For everyone: on a phone a public slate's header has no room for the Feedback button, so this is a visitor's way to it.
  const feedback = feedbackItem({ host: typeof window === 'undefined' ? '' : window.location.hostname })
  // The browser's install offer, held by offlineDevice.js; the item goes once it is used or the app is installed.
  const [offered, setOffered] = useState(false)
  useEffect(() => onInstallOffer(event => setOffered(Boolean(event))), [])
  const computer = useMediaQuery('(pointer: fine)')
  const canInstall = installMenuItem({ offered, installed: runningAsApp(), framed: framed(), computer })
  const install = () => { done(); installApp().catch(() => null) }
  return (
    <Menu id="help-menu" anchorEl={anchor} open={Boolean(anchor)} onClose={close}
      anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      MenuListProps={{ 'aria-labelledby': 'help-menu-button', dense: true }}>
      {chat && <MenuItem onClick={() => { done(); window.$chatwoot.toggle() }}>
        <ListItemIcon><ChatBubbleOutlineIcon fontSize="small" /></ListItemIcon>
        <ListItemText primary="Chat with us" secondary="Talk to a person now" />
      </MenuItem>}
      <MenuItem onClick={() => { done(); openFeedback({ via: 'app' }) }} data-help={feedback.id}>
        <ListItemIcon><RateReviewOutlinedIcon fontSize="small" /></ListItemIcon>
        <ListItemText primary={feedback.label} secondary={feedback.detail} />
      </MenuItem>
      <MenuItem component="a" href={whatsNewUrl(release.version)} target="_blank" rel="noopener noreferrer" onClick={openWhatsNew}
        data-help="whats-new" data-unread={unread ? 'true' : 'false'} aria-label={unread ? "What's new, unread" : undefined}>
        <ListItemIcon><NewReleasesOutlinedIcon fontSize="small" /></ListItemIcon>
        <ListItemText primary="What's new" secondary={`What changed in Slatebox ${release.version.split('.').slice(0, 2).join('.')}`} />
        {unread && dot}
      </MenuItem>
      {canInstall && <MenuItem onClick={install} data-help="install-app">
        <ListItemIcon><InstallDesktopOutlinedIcon fontSize="small" /></ListItemIcon>
        <ListItemText primary="Install app" secondary="Open Slatebox in its own window" />
      </MenuItem>}
      {links.map(({ id, label, detail, href }) => {
        const Icon = icons[id]
        return <MenuItem key={id} component="a" href={href} target="_blank" rel="noopener noreferrer" onClick={done} data-help={id}>
          <ListItemIcon><Icon fontSize="small" /></ListItemIcon>
          <ListItemText primary={label} secondary={detail} />
        </MenuItem>
      })}
    </Menu>
  )
}
