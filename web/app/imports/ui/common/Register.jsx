/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { useTheme } from '@mui/material/styles'
import Container from '@mui/material/Container'
import Stack from '@mui/material/Stack'
import { useNavigate } from '../router'
import Dialog from '@mui/material/Dialog'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { useAtom } from 'jotai'
import CircularProgress from '@mui/material/CircularProgress'
import Paper from '@mui/material/Paper'
import Slide from '@mui/material/Slide'
import MarkEmailUnreadOutlinedIcon from '@mui/icons-material/MarkEmailUnreadOutlined'
import SlideTransition from '../components/SlideTransition'
import confirmService from './confirm'
import CONSTANTS from '../../api/common/constants'
import {
  registrationDetails,
  globalMessage,
  mainDrawerOpen,
} from '../jotai/atoms'
import {
  AFTER_SAVE_WORDS,
  REGISTRATION_MODES,
  afterGuestSave,
  afterSavePlace,
  answerOrSaved,
  buildRegistrationForm,
  emailCheckDue,
  isClaimFormComplete,
  isValidEmail,
  markClaimFieldsInvalid,
  registrationLayout,
  savedWithoutEmail,
  shownRegistrationMode,
  syncVerificationEmail,
  verificationAddress,
} from './guestRegistration.mjs'
import { registrationCopy } from './accountCopy.mjs'
import { loginQueryFor, rememberLoginReturn } from '../../api/common/login-return.mjs'
import { PASSKEY_WORDS, browserErrorText } from '../passkeys/passkey-copy.mjs'
import { browserHasPasskeys, passkeysAvailable, saveAccountWithPasskey } from '../passkeys/passkeys'
import SocialSignIn from '../social/SocialSignIn'
import AuthTakeOver from './AuthTakeOver'
import { authShell } from '../../api/common/auth-hand-off.mjs'
import { readSignInHint } from '../../api/common/sign-in-hint.mjs'
import { focusOnLoad } from '../passkeys/passkey-request.mjs'
import usePhoneView from './usePhoneView'

// the theme's phone tap query (muiThemes.js PHONE_TAP): a finger's size there
const PHONE_TAP = '@media (pointer: coarse) and (max-width:599.95px)'

let emailCheckTimer = null
// Bumped whenever a pending email check is called off (the form was sent, the dialog closed): a check
// whose answer arrives after that is dropped.
let emailCheckRound = 0
const cancelEmailCheck = () => {
  window.clearTimeout(emailCheckTimer)
  emailCheckTimer = null
  emailCheckRound += 1
}

export default function Register({ user = null }) {
  const history = useNavigate()
  const theme = useTheme()
  const [, setGlobalMessage] = useAtom(globalMessage)
  const [, setMainDrawerOpen] = useAtom(mainDrawerOpen)
  const phone = usePhoneView()
  // On the phone's compact sheet the address shows in words; the field opens only to use another one.
  const [editingEmail, setEditingEmail] = React.useState(false)
  const [getRegistrationDetails, setRegistrationDetails] =
    useAtom(registrationDetails)

  // From the press of Save until the form is next opened, unless the save fails: the form stays the guest's
  // (shownRegistrationMode).
  const [claiming, setClaiming] = React.useState(false)
  React.useLayoutEffect(() => {
    if (getRegistrationDetails.registrationOpen) setClaiming(false)
  }, [getRegistrationDetails.registrationOpen])
  const mode = shownRegistrationMode(user, { claiming })
  const isAnon = mode === REGISTRATION_MODES.anonymous
  const accountTypeReady = [
    REGISTRATION_MODES.anonymous,
    REGISTRATION_MODES.identified,
  ].includes(mode)
  // The address a guest is saving with, from the moment it is sent: the page may hold the member before
  // their address arrives, and never shows the guest's stand-in address meanwhile (verificationAddress).
  const [claimedEmail, setClaimedEmail] = React.useState('')
  const emailAddress =
    mode === REGISTRATION_MODES.identified
      ? verificationAddress(user, { claimed: claimedEmail })
      : ''
  const isVerified =
    mode === REGISTRATION_MODES.identified &&
    Boolean(user?.emails?.[0]?.verified)

  const [formVals, setFormVals] = React.useState(() =>
    buildRegistrationForm(null, REGISTRATION_MODES.signedOut)
  )
  const [mailAvailable, setMailAvailable] = React.useState(Meteor.settings.public.env === 'selfhost' ? null : true)
  React.useEffect(() => {
    if (!getRegistrationDetails.registrationOpen || Meteor.settings.public.env !== 'selfhost') return
    let active = true
    Meteor.callAsync(CONSTANTS.methods.users.verificationMailAvailable)
      .then(available => { if (active) setMailAvailable(available) })
      .catch(() => { if (active) setMailAvailable(null) })
    return () => { active = false }
  }, [getRegistrationDetails.registrationOpen])
  const [emailSent, setEmailSent] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  // A guest may save (or sign up) with a passkey instead of a password, where browser and server can.
  // (from the page itself on /signup, then the server's answer, as on the sign-in page)
  const [passkeyOffered, setPasskeyOffered] = React.useState(() => readSignInHint(globalThis.document).passkeys && browserHasPasskeys())
  const [usePasskey, setUsePasskey] = React.useState(false)
  React.useEffect(() => {
    if (!getRegistrationDetails.registrationOpen || !isAnon) return
    let active = true
    passkeysAvailable().then(available => { if (active) setPasskeyOffered(available) })
    return () => { active = false }
  }, [getRegistrationDetails.registrationOpen, isAnon])

  // /signup: the server painted this form before the app was here, so it opens in its place, without its slide.
  const [inPlace] = React.useState(() => Boolean(authShell()))

  const handleClose = React.useCallback(() => {
    cancelEmailCheck()
    setEmailSent(false)
    setIsSubmitting(false)
    setEditingEmail(false)
    setRegistrationDetails((current) => ({
      ...current,
      registrationOpen: false,
    }))
  }, [setRegistrationDetails])

  // The form has its first values (below): what was typed on the page the server painted goes in after them, never under them.
  const [filled, setFilled] = React.useState(false)
  // The address the verification field was last filled with (syncVerificationEmail).
  const filledEmail = React.useRef('')
  React.useEffect(() => {
    if (!getRegistrationDetails.registrationOpen || !accountTypeReady) return
    const form = buildRegistrationForm(user, mode, { claimed: claimedEmail })
    filledEmail.current = form.email.value
    setFormVals(form)
    setIsSubmitting(false)
    setFilled(true)
  }, [
    accountTypeReady,
    getRegistrationDetails.registrationOpen,
    mode,
    user?._id,
  ])
  // The guest flag and the address reach the page separately: when the account's address arrives (or
  // changes) after the step was drawn, the field follows it, unless the person typed another address.
  React.useEffect(() => {
    if (!getRegistrationDetails.registrationOpen || mode !== REGISTRATION_MODES.identified) return
    const previous = filledEmail.current
    filledEmail.current = emailAddress
    setFormVals((current) => {
      const email = syncVerificationEmail(current.email, { address: emailAddress, previous })
      return email === current.email ? current : { ...current, email }
    })
  }, [emailAddress, getRegistrationDetails.registrationOpen, mode])

  React.useEffect(
    () => () => {
      cancelEmailCheck()
    },
    []
  )
  // Once this account is no longer a guest (saved here, or in another tab), no check is left to run.
  React.useEffect(() => {
    if (!isAnon) cancelEmailCheck()
  }, [isAnon])

  React.useEffect(() => {
    if (
      isVerified &&
      emailAddress !== '' &&
      getRegistrationDetails.registrationOpen
    ) {
      handleClose()
      setGlobalMessage({
        visible: true,
        title: 'Email verified',
        text: `${emailAddress} is verified. Your Slatebox is saved and ready wherever you sign in.`,
        severity: 'info',
        autoHide: 60000,
      })
    }
  }, [
    emailAddress,
    getRegistrationDetails.registrationOpen,
    handleClose,
    isVerified,
    setGlobalMessage,
  ])

  const showError = (err) => {
    setGlobalMessage({
      visible: true,
      text: err?.reason || err?.message || 'Unable to save your account.',
      severity: 'error',
      autoHide: 60000,
    })
  }

  // An account already there: sign in to it, or reset its password, then back to what opened this (a
  // recipe setup's address rides along on the sign-in page and is remembered for the reset link).
  const handleExistingUser = async (email) => {
    const back = getRegistrationDetails.loginReturn || getRegistrationDetails.signInReturn || ''
    // Made from the sign-in page's Create an account (SignUp.jsx): the query it came with, so any place it was going
    // (the pay sheet, a room, a device sign-in) survives; otherwise only a recipe setup or a consent page rides along.
    const backQuery = (back && getRegistrationDetails.loginQuery) || loginQueryFor(back)
    if (backQuery) rememberLoginReturn(globalThis.localStorage, back, Date.now(), email)
    const nextPath = await confirmService.show({
      theme,
      title: 'Account already exists',
      message: `There is already an account for ${email}. Sign in to keep working with that account, or reset its password.`,
      actionItems: [
        { label: 'Sign in', return: `/login/${email}${backQuery ? `?${backQuery}` : ''}` },
        { label: 'Reset password', return: `/recover/${email}` },
        { label: 'Cancel', return: false },
      ],
    })
    if (nextPath) {
      setMainDrawerOpen(false)
      handleClose()
      // Straight to the sign-in page as the guest: it signs a guest in (and brings the guest's slates along), and
      // keeps the query (the pay sheet, a room, a consent page). Signing out first made the root route redirect a
      // signed-out visitor to the start page before the navigation ran, so the sign-in form and the pay sheet were
      // lost (launch sweep, 2026-12-03).
      history(nextPath)
    } else {
      setFormVals((current) => ({
        ...current,
        email: { value: '', valid: false },
      }))
    }
  }

  // Saved before the check of the address answered, and another account has it: what the check itself shows
  // (handleExistingUser), over the form, which is the guest's again.
  const addressRefused = (err) => {
    if (!isAnon || err?.error !== 'email-taken') return false
    handleExistingUser(formVals.email.value.trim())
    return true
  }

  // The same end as identifyUser, with a passkey made on this device instead of a password.
  async function identifyWithPasskey() {
    try {
      const identify = await saveAccountWithPasskey({
        email: formVals.email.value.trim(),
        firstName: formVals.firstName.value.trim(),
        lastName: formVals.lastName.value.trim(),
      })
      setEmailSent(identify === true)
      if (identify?.verificationEmailSent === false) setMailAvailable(false)
      return identify
    } catch (err) {
      if (addressRefused(err)) return false
      // the passkey's claim saves the account before the confirmation email too (server/passkeys/core.mjs)
      const saved = savedWithoutEmail(err)
      if (saved) return saved
      const text = browserErrorText(err)
      if (text) showError({ reason: text })
      return false
    }
  }

  async function identifyUser() {
    try {
      // A guest saves its account by choosing a password in the same call.
      const identify = await Meteor.callAsync(
        CONSTANTS.methods.users.identify,
        {
          firstName: formVals.firstName.value.trim(),
          lastName: formVals.lastName.value.trim(),
          email: formVals.email.value.trim(),
          ...(isAnon && { password: formVals.password.value }),
        }
      )
      setEmailSent(identify === true)
      if (identify?.verificationEmailSent === false) setMailAvailable(false)
      return identify
    } catch (err) {
      if (addressRefused(err)) return false
      // saved, only the confirmation email failed: go on as saved (savedWithoutEmail)
      const saved = savedWithoutEmail(err)
      if (saved) return saved
      showError(err)
      return false
    }
  }

  async function sendVerificationEmail() {
    setIsSubmitting(true)
    const identified = await identifyUser()
    if (identified) {
      let text = identified === true ? `Verification email sent to ${formVals.email.value.trim()}` : 'Email verification requires a mail server on this instance.'
      if (identified?.deliveryFailed) text = identified.text
      setGlobalMessage({
        visible: true,
        text,
        severity: identified?.deliveryFailed ? 'warning' : 'info',
        autoHide: 60000,
      })
    }
    setIsSubmitting(false)
  }

  async function anyOtherUsersWithEmail(email) {
    try {
      const others = await Meteor.callAsync(CONSTANTS.methods.users.get, {
        email,
        count: true,
      })
      return others > 0
    } catch (err) {
      showError(err)
      return false
    }
  }

  // The toast's Resend, after the form has closed: the same users.sendVerification as Profile › Credits.
  async function resendVerification(address) {
    try {
      const result = await Meteor.callAsync(CONSTANTS.methods.users.sendVerification)
      if (result?.alreadyConfirmed) {
        setGlobalMessage({ visible: true, text: `${address} is already confirmed.`, severity: 'success', autoHide: 10000 })
        return
      }
      setGlobalMessage({
        visible: true,
        text: result?.sent ? AFTER_SAVE_WORDS.resent(result.address || address) : 'Email verification requires a mail server on this instance.',
        severity: 'info',
        autoHide: 30000,
      })
    } catch (err) {
      showError(err)
    }
  }

  async function claimGuestAccount() {
    const passkey = passkeyOffered && usePasskey
    if (!isClaimFormComplete(formVals, { passkey })) {
      setFormVals(markClaimFieldsInvalid(formVals, { passkey }))
      return
    }

    // The address is being saved as this account's own: the existence check still waiting on the typing would find it.
    cancelEmailCheck()
    setIsSubmitting(true)
    // Known before the save's answer: the account turns member on the page before the call returns.
    setClaimedEmail(formVals.email.value.trim())
    setClaiming(true)
    try {
      const answer = passkey ? identifyWithPasskey() : identifyUser()
      const identified = await answerOrSaved(answer, { isMember: () => Meteor.user()?.isAnonymous === false })
      if (!identified) setClaimedEmail('')
      if (!identified) setClaiming(false)
      if (identified) {
        // Saved: the form closes and the person stays on their slate (or goes back to a refused request, where it
        // runs now). Confirming the email waits in the toast, with Resend beside it; nothing covers the canvas
        // (afterGuestSave, HN walk 2026-12-06).
        const email = formVals.email.value.trim()
        // what opened it says what was saved (a recipe setup: the account itself, its work still ahead)
        const after = afterGuestSave({ sent: identified === true, email, saved: getRegistrationDetails.savedNote, passkey })
        if (after.close) handleClose()
        // Made from a page that sent the person to make an account (SignUp.jsx: an MCP app's consent, the pay
        // sheet): back to it now that there is an account. Already there (a recipe setup): stay.
        const back = getRegistrationDetails.returnAfterSave ? getRegistrationDetails.loginReturn : null
        if (back && back !== `${window.location.pathname}${window.location.search}`) history(back)
        // on a course being played the toast keeps clear of the course's title (afterSavePlace)
        const place = afterSavePlace(back || window.location.pathname)
        const say = (outcome, { text, resend }) => setGlobalMessage({
          visible: true,
          text: outcome?.deliveryFailed ? outcome.text : text,
          severity: outcome?.deliveryFailed ? 'warning' : 'info',
          autoHide: 60000,
          ...(place && { place }),
          ...(resend && { action: { label: AFTER_SAVE_WORDS.resend, run: () => resendVerification(email) } }),
        })
        say(identified, after)
        // Saved, with the email still being sent (answerOrSaved): where the link went is said when the answer comes.
        if (identified.stillWaiting) answer.then((late) => {
          if (late === true || late?.deliveryFailed) say(late, afterGuestSave({ sent: late === true, email, saved: getRegistrationDetails.savedNote, passkey }))
        })
      }
    } catch (err) {
      setClaimedEmail('')
      setClaiming(false)
      showError(err)
    } finally {
      setIsSubmitting(false)
    }
  }

  const invokeRegistration = async (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (isAnon) await claimGuestAccount()
    else if (formVals.email.valid) await sendVerificationEmail()
    else {
      setFormVals((current) => ({
        ...current,
        email: { ...current.email, valid: false },
      }))
    }
  }

  const set = (prop, value) => {
    const trimmedValue = value.trim()
    setFormVals((current) => {
      const { valid: currentValidity } = current[prop]
      let valid = currentValidity
      if (prop === 'email') valid = isValidEmail(value)
      if (prop === 'password') valid = value.length >= 8
      if (prop === 'firstName' || prop === 'lastName') valid = true
      return {
        ...current,
        [prop]: { value, valid },
      }
    })

    if (prop === 'email' && isAnon) {
      cancelEmailCheck()
      const round = emailCheckRound
      // Asked again when the answer comes: the guest may have saved this very address meanwhile.
      const due = () => round === emailCheckRound && emailCheckDue({ user: Meteor.user(), email: trimmedValue })
      emailCheckTimer = window.setTimeout(async () => {
        if (due() && (await anyOtherUsersWithEmail(trimmedValue)) && due()) {
          await handleExistingUser(trimmedValue)
        }
      }, 500)
    }
  }

  // A guest who chose Create an account is signing up; any other guest is saving their work.
  const passkeyChosen = isAnon && passkeyOffered && usePasskey
  const copy = registrationCopy({ guest: isAnon, intent: getRegistrationDetails.intent, emailSent, passkey: passkeyChosen })
  const actionLabel = copy.action
  const verifyLede = mailAvailable === false
    ? 'Ask your administrator to configure email delivery to verify this address.'
    : `Send a verification link to ${emailAddress || 'your email address'} to finish securing your Slatebox.`
  const layout = registrationLayout({ guest: isAnon || !accountTypeReady, phone })
  // (claiming: saved and closing, the guest's form takes no second press)
  const verifyDisabled = isSubmitting || claiming || (!isAnon && mailAvailable !== true)

  // A phone, right after saving: a compact sheet at the foot of the screen, not a modal. The slate stays in
  // view and usable above it, the X (or Escape) closes it, and the same verification sends from it.
  React.useEffect(() => {
    if (layout !== 'sheet' || !getRegistrationDetails.registrationOpen) return undefined
    const onKey = (event) => { if (event.key === 'Escape') handleClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [layout, getRegistrationDetails.registrationOpen, handleClose])

  if (layout === 'sheet') {
    return (
      <Slide direction="up" in={getRegistrationDetails.registrationOpen} mountOnEnter unmountOnExit>
        <Paper
          elevation={8}
          role="dialog"
          aria-modal="false"
          aria-labelledby="account-claim-title"
          data-testid="email-verification"
          data-verify-layout="sheet"
          sx={{
            position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: (t) => t.zIndex.modal,
            maxHeight: '45vh', overflowY: 'auto',
            borderTopLeftRadius: 16, borderTopRightRadius: 16,
            bgcolor: 'shell.background', backgroundImage: 'none',
            pt: 1.5, px: 2, pb: 'calc(12px + env(safe-area-inset-bottom))',
            '& .MuiButton-root': { minHeight: 44 },
          }}
        >
          <Stack direction="row" alignItems="center" spacing={1}>
            <MarkEmailUnreadOutlinedIcon color="primary" fontSize="small" aria-hidden="true" />
            <Typography component="h2" variant="subtitle1" id="account-claim-title" sx={{ fontWeight: 700, flex: 1 }}>
              {copy.heading}
            </Typography>
            <IconButton onClick={handleClose} aria-label="Close" sx={{ width: 44, height: 44, mr: -1 }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Typography variant="body2" color="text.secondary" data-verify-address={emailAddress}>
            {verifyLede}
          </Typography>
          <Box component="form" onSubmit={invokeRegistration} noValidate sx={{ mt: 1.5 }}>
            {editingEmail && (
              <TextField
                variant="outlined"
                size="small"
                required
                fullWidth
                id="email"
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                value={formVals.email.value}
                onChange={(event) => set('email', event.target.value)}
                error={formVals.email.valid === false}
                helperText={formVals.email.valid === false ? 'Enter a valid email address.' : copy.emailHelper}
                autoFocus
                sx={{ mb: 1.5 }}
              />
            )}
            <Stack direction="row" spacing={1} alignItems="center">
              <Button type="submit" variant="contained" color="primary" disabled={verifyDisabled} sx={{ flex: 1 }}>
                {isSubmitting ? <CircularProgress size={22} color="inherit" /> : actionLabel}
              </Button>
              {!editingEmail && (
                <Button type="button" color="inherit" onClick={() => setEditingEmail(true)} sx={{ textTransform: 'none' }}>
                  Use another email
                </Button>
              )}
            </Stack>
            {!isVerified && emailSent && (
              <Typography variant="caption" color="text.secondary" role="status" sx={{ display: 'block', mt: 1 }}>
                Check your inbox. This closes after verification.
              </Typography>
            )}
          </Box>
        </Paper>
      </Slide>
    )
  }

  return (
    <Dialog
      fullScreen
      open={getRegistrationDetails.registrationOpen}
      onClose={handleClose}
      slots={{ transition: SlideTransition }}
      {...(inPlace && { transitionDuration: { enter: 0, exit: theme.transitions.duration.leavingScreen } })}
      slotProps={{
        paper: {
          sx: {
            bgcolor: 'shell.background',
            backgroundImage: 'none',
          },
        },
      }}
      aria-labelledby="account-claim-title"
    >
      {/* The sign-in page's look (pages/Login.jsx, BrandBar.jsx): the same bar, heading, fields and buttons, with Close
          where that page has its light or dark switch. Not a link here: it would leave the slate being saved. */}
      <Box component="header" sx={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        borderBottom: 1, borderColor: 'divider', px: { xs: 2.5, md: 6 }, py: 1.5, bgcolor: 'background.paper' }}>
        <Box sx={{ display: 'inline-flex', gap: 1, alignItems: 'center', color: 'text.primary', fontSize: 23, fontWeight: 800, letterSpacing: '-.055em' }}>
          <img src="/brand/slatebox.svg" width="31" height="31" alt="" />Slatebox
        </Box>
        <IconButton onClick={handleClose} aria-label="Close" data-auth="close"
          sx={{ color: 'text.primary', width: 40, height: 40, my: '-6px', mr: '-8px', [PHONE_TAP]: { width: 44, height: 44, my: 0 } }}>
          <CloseIcon />
        </IconButton>
      </Box>

      <Container component="main" maxWidth="xs">
        {!accountTypeReady ? (
          <Stack
            alignItems="center"
            justifyContent="center"
            spacing={2}
            sx={{ minHeight: '60vh' }}
          >
            <CircularProgress color="primary" />
            <Typography color="text.secondary">
              Preparing your workspace…
            </Typography>
          </Stack>
        ) : (
          <Box
            data-testid={isAnon ? 'guest-account-claim' : 'email-verification'}
            data-verify-layout="full"
            sx={{
              pt: { xs: 5, md: 8 },
              pb: 6,
              width: '100%',
            }}
          >
            <Typography
              component="h1"
              id="account-claim-title"
              sx={{ fontFamily: '"Archivo Narrow", "Archivo Narrow Wait", Arial, sans-serif', fontWeight: 700,
                fontSize: { xs: 44, md: 56 }, lineHeight: 1.02, letterSpacing: '-.01em', mb: 1.5, textAlign: 'center' }}
            >
              {copy.heading}
            </Typography>
            <Typography sx={{ color: 'text.secondary', textAlign: 'center', fontSize: 17, lineHeight: 1.45, mb: 3 }}>
              {isAnon ? copy.lede : verifyLede}
            </Typography>
            {getRegistrationDetails.registrationMessage && (
              <Typography
                variant="body2"
                color="primary.main"
                sx={{ mb: 3, fontWeight: 600, textAlign: 'center' }}
              >
                {getRegistrationDetails.registrationMessage}
              </Typography>
            )}

            {/* A guest saves with Google, GitHub or Microsoft too: a new account (or theirs, by its verified
                address), and their slates come with them (imports/api/client/social-signin.js). */}
            {isAnon && (
              <SocialSignIn
                next={getRegistrationDetails.loginReturn || (window.location.pathname === '/signup' ? '/' : `${window.location.pathname}${window.location.search}`)}
                divider="or with email"
                email={formVals.email.value}
              />
            )}
            <Box
              component="form"
              onSubmit={invokeRegistration}
              sx={{ display: 'flex', flexDirection: 'column' }}
              noValidate
            >
                <TextField
                  variant="outlined"
                  margin="normal"
                  size="small"
                  required
                  fullWidth
                  id="email"
                  label="Email address"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={formVals.email.value}
                  onChange={(event) => set('email', event.target.value)}
                  error={formVals.email.valid === false}
                  helperText={
                    formVals.email.valid === false
                      ? 'Enter a valid email address.'
                      : copy.emailHelper
                  }
                  // signing up by touch: the tap opens the keyboard, as on the sign-in page
                  autoFocus={getRegistrationDetails.intent !== 'signup' || focusOnLoad()}
                />
                {isAnon && !passkeyChosen && (
                  <TextField
                    variant="outlined"
                    margin="normal"
                    size="small"
                    required
                    fullWidth
                    name="password"
                    label="Password"
                    type="password"
                    id="password"
                    autoComplete="new-password"
                    value={formVals.password.value}
                    onChange={(event) => set('password', event.target.value)}
                    error={formVals.password.valid === false}
                    helperText={
                      formVals.password.valid === false
                        ? 'Use at least 8 characters.'
                        : 'At least 8 characters.'
                    }
                  />
                )}
                {isAnon && passkeyOffered && (
                  <Box sx={{ display: 'flex', mt: 0.5 }}>
                    <Button
                      id="registerPasskeyChoice"
                      type="button"
                      variant="text"
                      color="primary"
                      onClick={() => setUsePasskey((current) => !current)}
                      sx={{ textTransform: 'none', fontWeight: 600 }}
                    >
                      {passkeyChosen ? PASSKEY_WORDS.usePassword : PASSKEY_WORDS.useInstead}
                    </Button>
                  </Box>
                )}

              <Button
                type="submit"
                fullWidth
                variant="contained"
                color="primary"
                disableElevation
                size="large"
                disabled={verifyDisabled}
                sx={{ mt: 2, mb: 1, borderRadius: 6 }}
              >
                {isSubmitting ? (
                  <CircularProgress size={24} color="inherit" />
                ) : (
                  actionLabel
                )}
              </Button>
              {isAnon && (
                <Button
                  type="button"
                  fullWidth
                  variant="text"
                  color="primary"
                  onClick={handleClose}
                  data-auth="dismiss"
                  sx={{ mt: 1, borderRadius: 6, fontWeight: 600 }}
                >
                  {copy.dismiss}
                </Button>
              )}

              {!isAnon && !isVerified && emailSent && (
                <Stack
                  direction="row"
                  alignItems="center"
                  spacing={2}
                  sx={{ mt: 3 }}
                >
                  <CircularProgress size={20} color="secondary" />
                  <Typography variant="body2" color="text.secondary">
                    Check your inbox. This window will close after verification.
                  </Typography>
                </Stack>
              )}
            </Box>
            {/* The server painted this same form first (server/first-load/auth-shell.mjs): what was typed and pressed there comes here */}
            {isAnon && filled && <AuthTakeOver page="signup" within="[role=dialog]" />}
          </Box>
        )}
      </Container>
    </Dialog>
  )
}

