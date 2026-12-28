import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useNavigate } from '../router'
import { useAtom, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogTitle from '@mui/material/DialogTitle'
import Divider from '@mui/material/Divider'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { useColorScheme } from '@mui/material/styles'
import AccountCircle from '@mui/icons-material/AccountCircle'
// (the app bar's own My slates icon, Main.jsx: already in the first load)
import Dashboard from '@mui/icons-material/Dashboard'
import InsertLink from '@mui/icons-material/InsertLink'
import Brightness4 from '@mui/icons-material/Brightness4'
import Logout from '@mui/icons-material/Logout'
import Login from '@mui/icons-material/Login'
import Save from '@mui/icons-material/Save'
import Savings from '@mui/icons-material/Savings'
import AdminPanelSettings from '@mui/icons-material/AdminPanelSettings'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import School from '@mui/icons-material/School'
import CastForEducation from '@mui/icons-material/CastForEducation'
import HeaderMenu from './HeaderMenu'
import useServerAdmin from '../common/useServerAdmin'
import { adminLinksFor } from '../../api/common/server-admin.mjs'
import { signOut as signOutAndLeave } from '../../api/client/signOut'
import { allowance, mainDrawerOpen } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import { proPriceWords } from '../../api/pro/prices.mjs'
import { usePaySheet, warmPayments } from './billing/pay/PaySheetHost'
import { useProOffer } from './billing/pay/useProOffer'
import { paymentsHere } from './billing/pay/pay-env'
import { menuProItem, menuProMoment } from './billing/pay/menu-pro.mjs'
import { reportPrompt } from './billing/report-prompt'
import SocialSignIn from '../social/SocialSignIn'
import { TeamsMenuSection, mayHaveInvitation } from './teams/TeamSwitcher'
import { educationActive } from '../../api/education/entitlement.mjs'
import { EDUCATION_METHODS, TEACH_ENTRY } from '../../api/education/methods.mjs'
import { STAFF_WORDS, isStaffMode, staffModeEligible } from '../../api/education/staff-mode.mjs'
import { isStudentAccount } from '../../api/common/classroom.mjs'
import { useSaveYourWork } from './saveYourWork'
import { sharedLinksHere } from '../../api/common/shared-links/flag.mjs'
import { plainColor } from '../../api/common/svg-values.mjs'

// Only a server with a meter (Slatebox Cloud) has credits, a balance and Slatebox Pro to show.
const metered = () => Meteor.settings.public.metered === true

// A person's whole name for the account menu (the shorter app-wide form is cut at 10 characters).
export const displayName = (u) => {
  if (!u || u.isAnonymous) return 'Guest'
  const full = [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ').trim()
  return full || u.emails?.[0]?.address?.split('@')[0] || 'Guest'
}

export const initials = (name) => (name || 'Guest').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'G'

// `colour`, a person's own (the colour of their pointer on the canvas), rings the circle.
export function Avatar({ name, size = 32, faded, colour }) {
  return <Box component="span" aria-hidden="true" sx={{ display: 'grid', placeItems: 'center', width: size, height: size, borderRadius: '50%',
    bgcolor: '#c8dcb8', color: '#1d3326', fontWeight: 800, fontSize: size * .4, letterSpacing: '.02em', flex: 'none', opacity: faded ? .9 : 1,
    ...(plainColor(colour) && { boxShadow: `inset 0 0 0 2px ${plainColor(colour)}` }) }}>
    {initials(name)}</Box>
}

// Save your work (the registration dialog), in its own small module so the header has it without this menu.
export { useSaveYourWork }

// The Dark mode item's switch, drawn only: the item itself is the checkbox, so there is no second control inside it.
function SwitchLook({ on }) {
  return <Box component="span" aria-hidden="true" sx={{ ml: 1, width: 30, height: 16, borderRadius: 8, flex: 'none', position: 'relative',
    bgcolor: on ? 'secondary.main' : 'action.disabled', transition: 'background-color .15s' }}>
    <Box component="span" sx={{ position: 'absolute', top: 2, left: on ? 16 : 2, width: 12, height: 12, borderRadius: '50%',
      bgcolor: '#fff', transition: 'left .15s' }} />
  </Box>
}

// You, at the far right of the header: an initials avatar and its menu. A guest's menu saves their
// work and has no Sign out, which would leave their slates behind. Signing in to an existing account
// brings them along (imports/api/client/guest-handover.js); the guest is offered to save their work instead.
export default function AccountMenu({ sheet = false }) {
  const navigate = useNavigate()
  const [anchorEl, setAnchorEl] = React.useState(null)
  const [leaving, setLeaving] = React.useState(false)
  const setMainDrawerOpen = useSetAtom(mainDrawerOpen)
  const saveYourWork = useSaveYourWork()
  const { mode, systemMode, setMode } = useColorScheme()
  // An administrator of this server (the server answers; it checks again on every admin page)
  const admin = useServerAdmin()
  const [adminHome] = adminLinksFor(admin)
  const { user, name, email } = useTracker(() => {
    const u = Meteor.user()
    return { user: u, name: displayName(u), email: u && !u.isAnonymous ? u.emails?.[0]?.address : null }
  })
  // Slatebox Pro in the menu (menu-pro.mjs): a member's row follows their meter summary, read when the menu opens
  const [summary, setSummary] = useAtom(allowance)
  const paySheet = usePaySheet()
  const isGuest = Boolean(user?.isAnonymous)
  const payable = paymentsHere() && metered()
  const offer = useProOffer(Boolean(user && isGuest && payable))
  React.useEffect(() => {
    if (!anchorEl || !payable || !user || isGuest || summary) return
    Meteor.callAsync(CONSTANTS.methods.meter.summary).then(next => { if (next) setSummary(next) }).catch(() => {})
  }, [anchorEl, payable, user?._id, isGuest, summary])
  const guest = isGuest
  const pro = menuProItem({ here: paymentsHere(), metered: metered(), guest, summary, offer, priceLabel: proPriceWords('month').label })
  // The paid funnel (growth tick 21): the menu open with its Get Slatebox Pro row is shown (once a page load), the row chosen clicked.
  // Every hook runs before the early return below (rules of hooks: a signed-out first render then a resumed login
  // rendered more hooks and React threw #310, blanking the app on every reload, 2026-12-03).
  const proMoment = menuProMoment(pro)
  const menuOpen = Boolean(anchorEl)
  React.useEffect(() => { if (menuOpen && proMoment) reportPrompt(proMoment, 'shown') }, [menuOpen, proMoment])
  // the menu open with Get Slatebox Pro in it: the pay sheet and Stripe.js load while the person reads it
  const offersPro = pro?.action === 'pro'
  React.useEffect(() => { if (menuOpen && offersPro) warmPayments({ idle: true }) }, [menuOpen, offersPro])
  if (!user) return null
  // Free Slatebox Pro for teachers and staff: the way in for a member not verified yet (Profile › Education),
  // on Slatebox Cloud. Never a student (nothing to verify) or a guest (save your work first).
  const teaching = educationActive(user.education)
  const offerTeach = !guest && metered() && !isStudentAccount(user) && !teaching
  // Slatebox staff's educator mode (staff-mode.mjs): only a verified @slatebox.com primary address; the server checks again
  const staffEligible = metered() && staffModeEligible(user)
  const staffOn = isStaffMode(user.education)
  const toggleStaff = () => Meteor.callAsync(EDUCATION_METHODS.staffMode, { on: !staffOn }).catch(() => {})
  const dark = (mode === 'system' ? systemMode : mode) === 'dark'
  const close = () => setAnchorEl(null)
  const go = (action) => () => { close(); action() }
  // Signing out always ends on the sign-in page: no guest, no new slate (imports/api/common/sign-out.mjs).
  const signOut = () => { setMainDrawerOpen(false); signOutAndLeave() }

  return <>
    <Tooltip title={guest ? 'Your account (guest)' : 'Your account'}>
      <ButtonBase aria-label={`Account, ${name}`} aria-haspopup="menu" aria-expanded={Boolean(anchorEl)}
        onClick={(e) => setAnchorEl(e.currentTarget)}
        sx={{ borderRadius: '50%', p: '4px', flex: 'none', '&.Mui-focusVisible, &[aria-expanded="true"]': { boxShadow: '0 0 0 2px #f2cf87' } }}>
        <Avatar name={name} />
      </ButtonBase>
    </Tooltip>
    <HeaderMenu label="Account" sheet={sheet} anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={close} align="right" width={280}
      heading={<><Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Avatar name={name} size={36} />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }} noWrap>{name}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap component="p">{guest ? 'Not signed in' : email}</Typography>
        </Box>
      </Box>
      {staffOn && <Chip size="small" color="warning" variant="outlined" label={STAFF_WORDS.chip} data-educator-mode-chip="" sx={{ mt: 1 }} />}
      {guest && <Typography variant="caption" component="p" sx={{ mt: 1, color: 'text.secondary', maxWidth: 248 }}>
        Save your work to keep your slates in an account.</Typography>}
      </>}>
      {guest && <MenuItem onClick={go(saveYourWork)} sx={{ mx: 1, borderRadius: 1, bgcolor: 'primary.main', color: 'primary.contrastText', fontWeight: 700,
        '&:hover, &.Mui-focusVisible': { bgcolor: 'primary.dark' } }}>
        <ListItemIcon sx={{ color: 'inherit' }}><Save fontSize="small" /></ListItemIcon>
        <ListItemText disableTypography>Save your work: create an account</ListItemText>
      </MenuItem>}
      {guest && <MenuItem onClick={go(() => setLeaving(true))}>
        <ListItemIcon><Login fontSize="small" /></ListItemIcon><ListItemText>Sign in</ListItemText>
      </MenuItem>}
      {pro && <MenuItem onClick={go(() => { if (proMoment) reportPrompt(proMoment, 'clicked', 'pro'); paySheet.open({ action: pro.action, from: 'profile', surface: 'menu' }) })} onPointerEnter={paySheet.prefetch} data-account-pro={pro.action}>
        <ListItemIcon><AutoAwesome fontSize="small" /></ListItemIcon>
        <ListItemText primary={pro.label} secondary={pro.hint} secondaryTypographyProps={{ sx: { whiteSpace: 'normal' } }} />
      </MenuItem>}
      {/* a member's way back to their slates from wherever the menu is (a blank slate /new opened, a course, a slate
          shared with them): the slate header's logo goes there too, but says so only in a tooltip (r7 walk, 2026-12-14) */}
      {!guest && <MenuItem onClick={go(() => navigate('/'))} data-account-my-slates="">
        <ListItemIcon><Dashboard fontSize="small" /></ListItemIcon><ListItemText>My slates</ListItemText>
      </MenuItem>}
      {!guest && <MenuItem onClick={go(() => navigate('/profile'))}>
        <ListItemIcon><AccountCircle fontSize="small" /></ListItemIcon><ListItemText>Profile</ListItemText>
      </MenuItem>}
      {!guest && sharedLinksHere() && <MenuItem onClick={go(() => navigate('/shared-links'))} data-account-shared-links="">
        <ListItemIcon><InsertLink fontSize="small" /></ListItemIcon><ListItemText>Shared links</ListItemText>
      </MenuItem>}
      {offerTeach && <MenuItem onClick={go(() => navigate(TEACH_ENTRY.path))} data-account-teach="">
        <ListItemIcon><School fontSize="small" /></ListItemIcon><ListItemText>{TEACH_ENTRY.menu}</ListItemText>
      </MenuItem>}
      {!guest && metered() && <MenuItem onClick={go(() => navigate('/profile?tab=credits'))}>
        <ListItemIcon><Savings fontSize="small" /></ListItemIcon><ListItemText>Credits</ListItemText>
      </MenuItem>}
      {!guest && adminHome && <MenuItem onClick={go(() => navigate(adminHome.to))} data-account-admin="">
        <ListItemIcon><AdminPanelSettings fontSize="small" /></ListItemIcon><ListItemText>Admin</ListItemText>
      </MenuItem>}
      {/* Teams: switch, invitations to another team, a new team (where people may be in more than one); an invitation to someone in none */}
      {!guest && mayHaveInvitation() && <TeamsMenuSection open={Boolean(anchorEl)} onDone={close} />}
      <Divider />
      {staffEligible && <MenuItem role="menuitemcheckbox" aria-checked={staffOn} onClick={toggleStaff} data-educator-mode={staffOn ? 'on' : 'off'}>
        <ListItemIcon><CastForEducation fontSize="small" /></ListItemIcon>
        <ListItemText primary={STAFF_WORDS.toggle} secondary={STAFF_WORDS.hint} secondaryTypographyProps={{ sx: { whiteSpace: 'normal' } }} />
        <SwitchLook on={staffOn} />
      </MenuItem>}
      <MenuItem role="menuitemcheckbox" aria-checked={dark} onClick={() => setMode(dark ? 'light' : 'dark')}>
        <ListItemIcon><Brightness4 fontSize="small" /></ListItemIcon>
        <ListItemText>Dark mode</ListItemText>
        <SwitchLook on={dark} />
      </MenuItem>
      {!guest && <Divider />}
      {!guest && <MenuItem onClick={go(signOut)}>
        <ListItemIcon><Logout fontSize="small" /></ListItemIcon><ListItemText>Sign out</ListItemText>
      </MenuItem>}
    </HeaderMenu>
    {/* a guest no more (signed in with a provider from here): the question is gone */}
    <Dialog open={leaving && guest} onClose={() => setLeaving(false)} aria-labelledby="sb-guest-leave-title" aria-describedby="sb-guest-leave-text">
      <DialogTitle id="sb-guest-leave-title">Sign in to another account?</DialogTitle>
      <DialogContent>
        <DialogContentText id="sb-guest-leave-text">
          The slates you made as a guest come with you to the account you sign in to.
          New here? Save your work instead: it makes this guest an account of its own.
        </DialogContentText>
        {/* Google, GitHub or Microsoft, where this server has them: the guest's slates come along */}
        <SocialSignIn next={typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}`} divider={null} sx={{ mt: 2.5 }} />
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, px: 3, pb: 2 }}>
        <Button onClick={() => setLeaving(false)}>Cancel</Button>
        <Button onClick={() => { setLeaving(false); navigate('/login') }}>Sign in anyway</Button>
        <Button autoFocus variant="contained" disableElevation onClick={() => { setLeaving(false); saveYourWork() }}>Save your work first</Button>
      </DialogActions>
    </Dialog>
  </>
}
