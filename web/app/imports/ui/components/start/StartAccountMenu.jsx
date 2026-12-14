// The start page's account entry (/new for a signed-in member, pages/FirstSlate.jsx): their initials, and a small menu
// with My slates, Settings and Sign out. New accounts land on /new, which had no way back to their slates or out of the
// account (r5 walk). It loads with import() after the page draws (FirstSlate's lazy StartAccount), so /new's first
// bytes and its largest paint stay as they were; the full header menu (AccountMenu.jsx) is not loaded here.
import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useNavigate } from '../../router'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import DashboardOutlined from '@mui/icons-material/DashboardOutlined'
import SettingsOutlined from '@mui/icons-material/SettingsOutlined'
import Logout from '@mui/icons-material/Logout'
import { startAccountView } from '../../../api/common/start-account.mjs'

// Sign out: the shell's own module (client/main.jsx loads it at start), reached when chosen
const signOut = () => import('../../../api/client/signOut').then((m) => m.signOut())

const ring = { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: '2px' }

export default function StartAccountMenu() {
  const navigate = useNavigate()
  const [anchor, setAnchor] = useState(null)
  const view = useTracker(() => startAccountView(Meteor.user()), [])
  if (!view) return null
  const close = () => setAnchor(null)
  const go = (path) => () => { close(); navigate(path) }
  return (
    <>
      <ButtonBase data-start-account="" aria-label={`Account, ${view.name}`} aria-haspopup="menu" aria-expanded={anchor ? 'true' : 'false'}
        aria-controls={anchor ? 'start-account-menu' : undefined} onClick={(event) => setAnchor(event.currentTarget)}
        sx={{ width: 48, height: 48, borderRadius: '50%', flex: 'none', '&:focus-visible': ring }}>
        <Box component="span" aria-hidden="true" sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: '50%',
          bgcolor: '#c8dcb8', color: '#1d3326', fontWeight: 800, fontSize: 14, letterSpacing: '.02em' }}>{view.initials}</Box>
      </ButtonBase>
      <Menu
        id="start-account-menu"
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: { sx: { minWidth: 220, mt: .75 } },
          list: { 'aria-label': `Account, ${view.name}` }
        }}>
        {view.items.map((item) => <MenuItem key={item.id} data-start-account-item={item.id}
          onClick={item.id === 'signout' ? () => { close(); signOut() } : go(item.path)}>
          <ListItemIcon>{item.id === 'slates' ? <DashboardOutlined fontSize="small" /> : item.id === 'settings' ? <SettingsOutlined fontSize="small" /> : <Logout fontSize="small" />}</ListItemIcon>
          <ListItemText>{item.label}</ListItemText>
        </MenuItem>)}
      </Menu>
    </>
  );
}
