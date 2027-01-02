import React, { useEffect, useRef, useState, useCallback } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import TipPreference from '../components/TipPreference'
import { isStudentAccount, STUDENT_LOCKS } from '../../api/common/classroom.mjs'
import { CLASSES_END } from '../components/teams/team-settings-model.mjs'
import { updateAccessLoginPath } from '../../api/common/login-return.mjs'
import { Link as RouterLink, useSearchParams } from '../router'
import { Accounts } from 'meteor/accounts-base'
import { useSetAtom } from 'jotai'
import { useTheme } from '@mui/material/styles'
import InputAdornment from '@mui/material/InputAdornment'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Tab from '@mui/material/Tab'
import { PROFILE_WORDS } from '../common/page-words.mjs'
import confirmService from '../common/confirm'
import { waitingChange } from '../../api/common/confirm-address.mjs'
import CONSTANTS from '../../api/common/constants'
import { forgetDeviceNext } from '../../api/client/offlineDevice'
import TabPanel from '../common/TabPanel'
import AppPage from '../common/AppPage'
import { AccountActions, AccountPanel, AccountSection, AccountTabs, FinePrint, SPACE, dangerZone } from '../common/AccountLayout'
import Credits from '../components/billing/Credits'
import { Avatar, displayName } from '../components/AccountMenu'
import { planName } from '../common/planName.mjs'
import { registrationDetails, globalMessage } from '../jotai/atoms'
import AuthManager from '../../api/common/AuthManager'
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import DeveloperAccess from '../components/profile/DeveloperAccess'
import PhoneDevices from '../components/profile/PhoneDevices'
import AISettings from '../components/profile/AISettings'
import AboutYou from '../components/profile/AboutYou'
import { slateReportsHere } from '../../api/common/slate-reports/offer.mjs'
import { lazyQuiet } from '../common/guarded'
import EarnedBadges from '../components/learn/catalog/EarnedBadges'
import SignInSettings from '../components/profile/SignInSettings'
import { ConfirmDialog } from '../components/profile/ConnectedSignIns'
import { listSignInMethods } from '../../api/client/connect-signin'
import MovedResults from '../components/profile/MovedResults'
import EducationPane from '../components/profile/EducationPane'
import Chip from '@mui/material/Chip'
import { educationActive } from '../../api/education/entitlement.mjs'
import { STAFF_WORDS, isStaffMode } from '../../api/education/staff-mode.mjs'
import { enterpriseState } from '../../api/common/edition.mjs'
import { adminLinksFor } from '../../api/common/server-admin.mjs'
import useServerAdmin from '../common/useServerAdmin'
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { multiTeamHere } from '../components/teams/TeamSwitcher'

// where people can be in several teams, anyone but the owner can leave theirs (teams.leave)
const canLeaveTeam = () => multiTeamHere() && !Meteor.user()?.isOrgOwner

// who this person blocked when they reported a slate (server/slate-reports): nothing while nobody is
const BlockedPeople = lazyQuiet(() => import('../components/report/BlockedPeople'))
BlockedPeople.what = 'Blocked people'

const BASE_DAILY_URL = Meteor.settings.public.dailyBaseUrl
// /profile?tab=developer opens the Developer tab (the instance description links there);
// /profile?tab=credits opens Credits (Slatebox Pro, balance, own keys) on a server with a meter;
// tab=free is where links from before Pro point, so it opens Credits too. /profile?tab=about opens About you;
// /profile?tab=sign-in opens Sign-in (passkeys and the password; the passkey notice email links there).
// /profile?tab=devices opens Devices (phones signed in with the Slatebox phone app, and the QR code that pairs one).
// /profile?tab=badges opens Badges (a course's end card, "See my badge", links there).
const metered = Meteor.settings.public.metered === true
const EDUCATION_BADGE = 'Education'
// /profile?tab=education opens Education (free Slatebox Pro for teachers and staff), on Slatebox Cloud.
const TABS = { profile: 1, about: 'about', badges: 'badges', 'sign-in': 'sign-in', devices: 'devices', developer: 4, ai: 'ai', ...(metered ? { credits: 'credits', free: 'credits', education: 'education' } : {}) }

export default function Profile() {
  const theme = useTheme()
  const setMessage = useSetAtom(globalMessage)
  const setRegistrationDetails = useSetAtom(registrationDetails)
  // Server admin links, for an administrator of this server only (the server checks again on each page)
  const adminLinks = adminLinksFor(useServerAdmin())
  const [currentPassword, setCurrentPassword] = React.useState('')
  const [newPassword1, setNewPassword1] = React.useState('')
  const [newPassword2, setNewPassword2] = React.useState('')
  // the account's address until the person types another (the account can arrive after the page: an empty field in red)
  const accountEmail = useTracker(() => Meteor.user()?.emails?.[0]?.address ?? null, [])
  const [typedEmail, setEmail] = React.useState(null)
  const email = typedEmail ?? accountEmail ?? ''
  const [confirmState, setConfirmState] = React.useState(null)
  const waiting = useTracker(() => waitingChange(Meteor.user()), [])
  const pending = waiting?.address || ''
  const notice = useTracker(() => Meteor.user()?.addressNotice || null, [])
  const videoElement = useRef(undefined)

  const [searchParams, setSearchParams] = useSearchParams()
  // a student account (Slatebox Classes) has nothing to buy: no Credits tab (Pro, top-ups, balances)
  const student = useTracker(() => isStudentAccount(Meteor.user()), [])
  const credits = metered && !student
  const [chosenTab, setTabValue] = React.useState(TABS[searchParams.get('tab')] ?? TABS.profile)
  const tabValue = chosenTab === 'credits' && !credits ? TABS.profile : chosenTab
  // The account menu's "Credits" can be chosen while the profile is already open.
  useEffect(() => {
    const asked = TABS[searchParams.get('tab')]
    if (asked !== undefined) setTabValue(asked)
  }, [searchParams])
  // the plan's name, once the meter has answered (null: not known, so not named)
  const [plan, setPlan] = React.useState(null)
  const [balanceCents, setBalanceCents] = React.useState(0)
  const [refundableCents, setRefundableCents] = React.useState(0)
  useEffect(() => {
    if (!metered) return
    Meteor.callAsync(CONSTANTS.methods.meter.summary).then(summary => {
      setPlan(planName(summary))
      setBalanceCents(summary?.balanceCents || 0)
      setRefundableCents(summary?.refundableCents || 0)
    }).catch(() => {})
  }, [])
  const changeTab = async (event, newValue) => {
    setTabValue(newValue)
    if (searchParams.get('tab') && TABS[searchParams.get('tab')] !== newValue) setSearchParams({}, { replace: true })
  }

  // hack
  if (!window.profilePageLoaded) {
    window.profilePageLoaded = true
    const checkForUser = window.setInterval(() => {
      if (Meteor.user()) {
        window.clearInterval(checkForUser)
        if (Meteor.user().isAnonymous) openRegistration()
      }
    }, 500)
  }

  const openRegistration = () => {
    setRegistrationDetails({
      type: 'registration',
      registrationOpen: true,
      registrationMessage: `Save your work to access your profile on any device.`,
    })
  }

  // The current address stays in use until the new one is confirmed; a session signed in long ago confirms it's you first.
  const changeEmail = async () => {
    try {
      const sent = await Meteor.callAsync(CONSTANTS.methods.users.changeEmail, { email })
      setMessage({
        visible: true,
        text: sent === true ? `Email sent to ${email}. Until you open its link, keep using the address you have.` : 'Your email address was updated. Ask your administrator to configure email delivery for verification.',
        severity: 'info',
        autoHide: 60000,
      })
    } catch (error) {
      if (error?.error === 'confirm-first') setConfirmState(await listSignInMethods().catch(() => ({ password: true })))
      else setMessage({ visible: true, text: error?.reason || 'Your address was not changed. Try again.', severity: 'error', autoHide: 60000 })
    }
  }

  const answerChange = async (name, text) => {
    try {
      await Meteor.callAsync(name)
      setMessage({ visible: true, text, severity: 'info', autoHide: 10000 })
      if (name === CONSTANTS.methods.confirmAddress.cancelChange) setEmail(null)
    } catch (error) {
      setMessage({ visible: true, text: error?.reason || 'That did not work. Try again.', severity: 'error', autoHide: 10000 })
    }
  }

  const closeNotice = () => Meteor.callAsync(CONSTANTS.methods.confirmAddress.closeNotice)
    .catch((error) => setMessage({ visible: true, text: error?.reason || 'That did not work. Try again.', severity: 'error', autoHide: 10000 }))

  const handleNewEmail = async () => {
    if (email.indexOf('@') > -1) {
      if (email === Meteor.user().emails[0].address) {
        setMessage({
          visible: true,
          text: `Your email didn't change! It's still ${email}.`,
          severity: 'error',
          autoHide: 60000,
        })
        return
      }
      const result = await confirmService.show({
        theme,
        title: `Confirm Email Change`,
        message: <>You are changing your email to <strong>{email}</strong>. We send a link to it, and your current address stays in use until you open that link.</>,
        actionItems: [
          { label: 'Change email', return: true },
          { label: 'Cancel', return: false },
        ],
      })
      if (result) await changeEmail()
    } else {
      setMessage({
        visible: true,
        text: `Your email doesn't look right: (${email})`,
        severity: 'error',
        autoHide: 60000,
      })
    }
  }

  const handlePasswordChange = () => {
    if (newPassword1 !== newPassword2) {
      setMessage({
        visible: true,
        text: `Your passwords do not match!`,
        severity: 'error',
        autoHide: 60000,
      })
      return
    }
    Accounts.changePassword(currentPassword, newPassword1, (err) => {
      if (err) {
        console.error(err)
        setMessage({
          visible: true,
          text: `Sorry, there was a problem changing your password: ${err.message}`,
          severity: 'error',
          autoHide: 60000,
        })
      } else {
        setMessage({
          visible: true,
          text: `Your password has been changed!`,
          severity: 'info',
          autoHide: 60000,
        })
        setCurrentPassword('')
        setNewPassword1('')
        setNewPassword2('')
      }
    })
  }

  const handleAccountDeletion = async () => {
    if (!Meteor.user().orgId) {
      const deleteTitle = `Confirm Account Removal`
      const buttonLabel = `Yes, remove my account and delete all my slates.`
      let deleteMessage = `Are you sure you want to remove your account and all your attached slates? This CANNOT be undone. Confirming below will remove your account and all your slates, with the presentations made from them, and log you out.`
      // a teacher's own classes nobody else runs end with the account
      const classesEnd = await Meteor.callAsync(CONSTANTS.methods.users.classesEndWithAccount).catch(() => 0)
      if (classesEnd > 0) deleteMessage += ` ${CLASSES_END}`
      if (balanceCents > 0) {
        // what has a card charge to go back to is refunded; anything else closes with the account
        const back = Math.min(refundableCents, balanceCents)
        const closed = balanceCents - back
        if (back) deleteMessage += ` Removing your account refunds $${(back / 100).toFixed(2)} of your balance to your card.`
        if (closed > 0) deleteMessage += ` The other $${(closed / 100).toFixed(2)} cannot go back to a card, so it closes with your account.`
      }
      const actionItems = [
        { label: buttonLabel, return: true },
        { label: 'Cancel', return: false },
      ]
      // single user -- organzation removals are handled on TeamSettings
      const res = await confirmService.show({
        theme,
        title: deleteTitle,
        message: deleteMessage,
        actionItems,
      })
      if (res) {
        // nobody can save what waits on this device after this: the next page forgets it, unless the account stays
        forgetDeviceNext(true)
        try {
          const removed = await Meteor.callAsync(CONSTANTS.methods.users.delete)
          if (!removed) throw new Error('Account removal was not completed.')
          window.location.replace('/login')
        } catch (error) {
          forgetDeviceNext(false)
          setMessage({
            visible: true,
            severity: 'error',
            text: error.reason || 'Could not remove your account. Please try again.',
          })
        }
      }
    }
  }

  const user = Meteor.user()
  if (user?.isAnonymous) {
    // An agent's update-access link opened signed out (a fresh visit starts a guest): sign in, then back to it.
    const updateLogin = updateAccessLoginPath(searchParams)
    return (
      <AppPage title="Save your work to access your profile on any device.">
        {updateLogin && (
          <Alert
            severity="info"
            data-update-access-sign-in=""
            action={<Button color="inherit" size="small" component={RouterLink} to={updateLogin}>Sign in</Button>}
          >
            {"Sign in to update your agent's access to Slatebox."}
          </Alert>
        )}
        <AccountActions>
          <Button
            color="primary"
            size="large"
            variant="contained"
            onClick={openRegistration}
          >
            Save My Slatebox
          </Button>
          <Button
            onClick={handleAccountDeletion}
            variant="outlined"
            color="error"
          >
            Delete Account
          </Button>
        </AccountActions>
      </AppPage>
    )
  }

  // one column, three fields wide enough to read and no wider
  const field = { maxWidth: 480 }
  // Slatebox staff's educator mode reads as the preview it is, never as the Education badge
  let educationChip = null
  if (user && educationActive(user.education)) {
    educationChip = isStaffMode(user.education)
      ? <Chip label={STAFF_WORDS.chip} color="warning" variant="outlined" data-educator-mode-chip="" />
      : <Chip label={EDUCATION_BADGE} color="secondary" variant="outlined" data-education-badge="" />
  }
  return (
    <AppPage title={user ? PROFILE_WORDS.header : null} actions={educationChip}>
      {user?.accountHold && (
        <Alert severity="info" variant="outlined" sx={{ mb: SPACE.block }}>
          Some things on this account wait until you have looked at them. <Link component={RouterLink} to="/account-review">Look at them now</Link>
        </Alert>
      )}
      {user && (
        <>
          <AccountTabs value={tabValue} onChange={changeTab}>
            {/* each tab names its panel, and each panel (TabPanel) is labelled by its tab */}
            <Tab label="Profile" value={1} id="scrollable-auto-tab-1" aria-controls="scrollable-auto-tabpanel-1" />
            <Tab label="About you" value="about" id="scrollable-auto-tab-about" aria-controls="scrollable-auto-tabpanel-about" />
            <Tab label="Badges" value="badges" id="scrollable-auto-tab-badges" aria-controls="scrollable-auto-tabpanel-badges" />
            <Tab label="Sign-in" value="sign-in" id="scrollable-auto-tab-sign-in" aria-controls="scrollable-auto-tabpanel-sign-in" />
            {credits && <Tab label="Credits" value="credits" id="scrollable-auto-tab-credits" aria-controls="scrollable-auto-tabpanel-credits" />}
            {metered && <Tab label="Education" value="education" id="scrollable-auto-tab-education" aria-controls="scrollable-auto-tabpanel-education" />}
            <Tab label="Models" value="ai" id="scrollable-auto-tab-ai" aria-controls="scrollable-auto-tabpanel-ai" />
            <Tab label="Devices" value="devices" id="scrollable-auto-tab-devices" aria-controls="scrollable-auto-tabpanel-devices" />
            <Tab label="Developer" value={4} id="scrollable-auto-tab-4" aria-controls="scrollable-auto-tabpanel-4" />
          </AccountTabs>
          <TabPanel value={tabValue} index={1}>
            <AccountPanel>
              {/* who is signed in first, then what they have, the rest, and deleting the account last */}
              <AccountSection data-profile-person="">
                <Box sx={{ display: 'flex', alignItems: 'center', gap: SPACE.text, minWidth: 0 }}>
                  <Avatar name={displayName(user)} size={56} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography component="h2" variant="h6" noWrap sx={{ lineHeight: 1.3 }}>{displayName(user)}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{accountEmail}</Typography>
                  </Box>
                </Box>
              </AccountSection>
              {credits && (
                <AccountSection title="Your plan" data-profile-plan="">
                  <Typography sx={{ minHeight: '1.5em' }}>{plan}</Typography>
                  <AccountActions>
                    <Button variant="outlined" onClick={() => changeTab(null, TABS.credits)}>See plan and credits</Button>
                  </AccountActions>
                </AccountSection>
              )}
              <AccountSection title="Change email">
                <TextField
                  autoComplete="email"
                  type="email"
                  name="email"
                  variant="outlined"
                  required
                  color="secondary"
                  fullWidth
                  id="email"
                  label="Email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                  }}
                  error={typedEmail !== null && !email.includes('@')}
                  sx={{ ...field, mt: SPACE.tight }}
                  slotProps={{
                    input: {
                      endAdornment: (
                        <InputAdornment position="end">
                          <Button
                            color="secondary"
                            variant="outlined"
                            size="small"
                            onClick={handleNewEmail}
                          >
                            Update
                          </Button>
                        </InputAdornment>
                      ),
                    },
                  }}
                />
                {notice && !pending && (
                  <Alert severity="warning" variant="outlined" sx={{ mt: SPACE.tight }} data-email-change-declined="" onClose={closeNotice}>
                    {notice.kind === 'admin' ? <>A server administrator took <strong>{notice.address}</strong> off this account. Nobody had confirmed it.</> : notice.kind === 'removed'
                      ? <>The mailbox <strong>{notice.address}</strong> said this account is not theirs, so we took that address off it.</>
                      : <>Your address did not change. The mailbox <strong>{notice.address}</strong> said this account is not theirs. If it is yours, ask for the change again.</>}
                  </Alert>
                )}
                {pending ? (
                  <Alert severity="info" variant="outlined" sx={{ mt: SPACE.tight }} data-email-change-pending="">
                    Waiting for you to open the link we sent to <strong>{pending}</strong>. You sign in with {user?.emails?.[0]?.address} until then. If the link is not opened by {new Date(waiting.endsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}, the change ends by itself.
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
                      <Button size="small" color="inherit" variant="outlined" onClick={() => answerChange(CONSTANTS.methods.confirmAddress.resendChange, `Email sent to ${pending}.`)}>Send it again</Button>
                      <Button size="small" color="inherit" onClick={() => answerChange(CONSTANTS.methods.confirmAddress.cancelChange, 'Your address stays as it was.')}>Cancel the change</Button>
                    </Box>
                  </Alert>
                ) : <FinePrint>{PROFILE_WORDS.reVerificationNote}</FinePrint>}
                <ConfirmDialog
                  open={Boolean(confirmState)}
                  state={confirmState}
                  email={user?.emails?.[0]?.address || ''}
                  say={(text, severity) => setMessage({ visible: true, text, severity, autoHide: 10000 })}
                  onClose={() => setConfirmState(null)}
                  onConfirmed={() => { setConfirmState(null); changeEmail() }}
                />
              </AccountSection>
              {!student && Meteor.settings.public.personalizedTips && <TipPreference />}
              {enterpriseState(Meteor.settings).unlocked && (
                <AccountSection title="Integrations">
                  <Typography variant="body2" sx={{ mb: 1 }}>{isStudentAccount(user) ? STUDENT_LOCKS.mcp : 'Connect outside agents and Google once, then invite them onto any slate.'}</Typography>
                  <Button component={RouterLink} to="/integrations" variant="outlined" data-profile-integrations="">Manage integrations</Button>
                </AccountSection>
              )}
              {slateReportsHere() && <React.Suspense fallback={null}><BlockedPeople /></React.Suspense>}
              {adminLinks.length > 0 && (
                <AccountSection title="Server admin" data-profile-server-admin="">
                  <Typography variant="body2" sx={{ mb: 1 }}>You administer this Slatebox server.</Typography>
                  <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1 }}>
                    {adminLinks.map((section) => (
                      <li key={section.id}>
                        <Link component={RouterLink} to={section.to} underline="hover" sx={{ fontWeight: 650 }} data-profile-admin-link={section.id}>{section.title}</Link>
                        <Typography variant="body2" color="text.secondary" component="span">{` — ${section.detail}`}</Typography>
                      </li>
                    ))}
                  </Box>
                </AccountSection>
              )}
              <MovedResults />
              {user && !user?.orgId ? (
                <AccountSection>
                  <Alert
                    severity="error"
                    variant="outlined"
                    sx={dangerZone}
                    action={
                      <Button
                        color="error"
                        variant="contained"
                        onClick={handleAccountDeletion}
                      >
                        Delete my account &rarr;
                      </Button>
                    }
                  >
                    <AlertTitle>Delete your account</AlertTitle>
                    <Typography>
                      <b>Warning:</b> This action cannot be undone. Once you
                      delete your account, it cannot be recovered.
                    </Typography>
                  </Alert>
                </AccountSection>
              ) : (
                <AccountSection>
                  <FinePrint>
                    Would you like to remove your account?
                    {canLeaveTeam() && (
                      <>&nbsp;Leave the team first, then delete your account here.</>
                    )}
                    {Meteor.user()?.isOrgOwner && (
                      <>&nbsp;Delete your team in Team settings first (your account stays), then delete your account here.</>
                    )}
                    {!canLeaveTeam() && !Meteor.user()?.isOrgOwner && (AuthManager.userHasClaim(Meteor.userId(), [
                      CONSTANTS.claims.admin._id,
                    ]) ? (
                      <>
                        &nbsp;As your organization's admin, you must first
                        remove all of the members on the team page.
                      </>
                    ) : (
                      <>
                        &nbsp;Ask a team admin to remove you from the team,
                        then delete your account here.
                      </>
                    ))}
                  </FinePrint>
                </AccountSection>
              )}
            </AccountPanel>
          </TabPanel>
          <TabPanel value={tabValue} index="badges">
            <AccountPanel>{tabValue === 'badges' && <EarnedBadges empty />}</AccountPanel>
          </TabPanel>
          <TabPanel value={tabValue} index="sign-in">
            <AccountPanel>
              <SignInSettings
                user={user}
                onMessage={setMessage}
                passwordForm={(
                  <>
                    <Tooltip
                      title="Please enter your current password"
                      placement="top"
                    >
                      <TextField
                        variant="outlined"
                        required
                        fullWidth
                        color="secondary"
                        name="currentPassword"
                        label="Current Password"
                        type="password"
                        id="currentPassword"
                        autoComplete="current-password"
                        onChange={(e) => {
                          setCurrentPassword(e.target.value)
                        }}
                        value={currentPassword}
                        sx={{ ...field, mt: SPACE.tight }}
                      />
                    </Tooltip>
                    <Tooltip
                      title="At least 8 characters long"
                      placement="top"
                    >
                      <TextField
                        variant="outlined"
                        required
                        fullWidth
                        color="secondary"
                        name="password"
                        label="New Password"
                        type="password"
                        id="newPassword1"
                        autoComplete="new-password"
                        onChange={(e) => {
                          setNewPassword1(e.target.value)
                        }}
                        value={newPassword1}
                        error={newPassword1 !== newPassword2}
                        sx={field}
                      />
                    </Tooltip>
                    <Tooltip
                      title="Type the same password again, at least 8 characters long"
                      placement="top"
                    >
                      <TextField
                        variant="outlined"
                        required
                        fullWidth
                        color="secondary"
                        name="password"
                        label="New Password Again"
                        type="password"
                        id="newPassword2"
                        autoComplete="new-password"
                        onChange={(e) => {
                          setNewPassword2(e.target.value)
                        }}
                        value={newPassword2}
                        error={newPassword2 !== newPassword1}
                        sx={field}
                      />
                    </Tooltip>
                    <AccountActions>
                      <Button
                        color="secondary"
                        variant="contained"
                        onClick={handlePasswordChange}
                      >
                        Change Password &rarr;
                      </Button>
                    </AccountActions>
                  </>
                )}
              />
            </AccountPanel>
          </TabPanel>
          {metered && (
            <TabPanel value={tabValue} index="education">
              <EducationPane />
            </TabPanel>
          )}
          <TabPanel value={tabValue} index="about">
            <AboutYou />
          </TabPanel>
          <TabPanel value={tabValue} index="devices">
            <PhoneDevices />
          </TabPanel>
          <TabPanel value={tabValue} index={4}>
            <DeveloperAccess />
          </TabPanel>
          <TabPanel value={tabValue} index="ai">
            <AISettings />
            {/* Pause all my recipes (enterprise code, where recipes are on; nothing elsewhere). */}
            <EnterpriseSlot name="profile.recipes" />
            {/* Let the agent listen in my calls (enterprise code, Slatebox Live; nothing elsewhere). */}
            <EnterpriseSlot name="profile.live" />
          </TabPanel>
          {credits && (
            <TabPanel value={tabValue} index="credits">
              <Credits />
            </TabPanel>
          )}
        </>
      )}
    </AppPage>
  )
}
