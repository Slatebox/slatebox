/* eslint-disable no-underscore-dangle */
import React, { Suspense, useEffect, useId, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtom } from 'jotai'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Typography from '@mui/material/Typography'
import VpnKeyIcon from '@mui/icons-material/VpnKey'
import HttpsIcon from '@mui/icons-material/Https'
import InsertLinkIcon from '@mui/icons-material/InsertLink'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import PublicIcon from '@mui/icons-material/Public'
import Button from '@mui/material/Button'
import Accordion from '@mui/material/Accordion'
import AccordionSummary from '@mui/material/AccordionSummary'
import AccordionDetails from '@mui/material/AccordionDetails'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import TableContainer from '@mui/material/TableContainer'
import Table from '@mui/material/Table'
import TableRow from '@mui/material/TableRow'
import TableCell from '@mui/material/TableCell'
import { Link as RouterLink, useLocation, useNavigate } from '../../router'
import TableBody from '@mui/material/TableBody'
import Paper from '@mui/material/Paper'
import RadioGroup from '@mui/material/RadioGroup'
import Radio from '@mui/material/Radio'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import { COPY_SWITCH_WORDS, copyAllowed } from '../../../api/common/viewer-copy.mjs'
import Select from '@mui/material/Select'
import MenuItem from '@mui/material/MenuItem'
import NavigateNext from '@mui/icons-material/NavigateNext'
import Box from '@mui/material/Box'
import CONSTANTS from '../../../api/common/constants'
import { keepEqual } from '../../../api/common/keep-equal.mjs'
import { Permissions, SlateAccess, Slates } from '../../../api/common/models'
import { sharedLink, shownVisibility } from '../../../api/common/shared-link.mjs'
import PublishStatus from '../library/PublishStatus'
import { lazyInside } from '../../common/guarded'
import { sharedLinksHere } from '../../../api/common/shared-links/flag.mjs'
import { markShareAttempt } from '../GuestSaveNudge'
import { markOwnUse } from '../../common/ownChange.mjs'
import { publishFormatFor, publishKindFor } from '../library/libraryCopy.mjs'
import { libraryInfographicsHere } from '../../../api/common/infographics/flag.mjs'
import LinkProtection from './LinkProtection'
import { isCourseSlate, protectedNote, whoOpens } from './link-who.mjs'
import NamedOthers from './NamedOthers'
import { CLASSROOM_WORDS, classroomShareUrl, slateClassroomLink } from '../../../api/common/education.mjs'
import { EDUCATION_METHODS } from '../../../api/education/methods.mjs'
import { educationActive } from '../../../api/education/entitlement.mjs'
import { MORE_WAYS_WORDS, classroomPlacement } from '../../../api/education/classroom-scope.mjs'
import ClassroomPostButton from '../../classroom/ClassroomPostButton'
import { keptFeed } from '../../common/kept-feed-meteor'
import usePhoneView from '../../common/usePhoneView'
import { SEND_LABEL, canSendLink, sendLink } from '../../../api/client/send-link.mjs'
import { COPY_LINK_WORDS, COPY_SOURCE, copiedWords } from '../../../api/common/copy-link.mjs'
import { editLinkUrl } from '../../../api/common/teammate-nudge.mjs'
import { TEAM_SOURCE, TEAM_START_WORDS, readTeamRequest, teamStartDue } from '../../../api/common/team-start.mjs'
import { growthOn, privacySignal } from '../../../api/common/growth.mjs'

import { shownName } from '../../../api/common/person-name.mjs'
import { linkGivesMore, linkRoleLabel } from './link-roles.mjs'
import { PICTURE_GOES, REACH_FAILED, addressWords, privateTitle, privateWords } from '../../../api/common/private-words.mjs'
import { CHOICE_WORDS, applyWords, ignoreHeldEnter, leaveStep, openChoice, storedLinkWords } from '../../../api/common/share-choice.mjs'
import {
  isShareDialogOpen,
  shareDialogAsk,
  slatePrivacy,
} from '../../jotai/atoms'

// The slate's link for anyone (server/shared-links): it loads when Share opens.
const LinkForAnyone = lazyInside(() => import('../links/LinkForAnyone'))
LinkForAnyone.what = 'The link for anyone'
// Someone the slate can be shared with by name; label: what the server says for someone without one (share-recipients.mjs).
const recipientName = (member) => shownName(member) || member.label || 'Teammate'

// Share to Google Classroom's placement (imports/api/education/classroom-scope.mjs): the server's
// answer, asked once per person and slate a page, when the dialog opens. null while it is asked.
const classroomHints = new Map()
function useClassroomHint(slateId, open) {
  const userId = useTracker(() => Meteor.userId(), [])
  const key = open && userId ? `${userId}|${slateId || ''}` : null
  const [hint, setHint] = useState(null)
  useEffect(() => {
    setHint(null)
    if (!key) return undefined
    let live = true
    if (!classroomHints.has(key)) {
      classroomHints.set(key, Meteor.callAsync(EDUCATION_METHODS.classroomHint, { slateId: slateId || null })
        .catch(() => { classroomHints.delete(key); return null }))
    }
    classroomHints.get(key).then(next => { if (live) setHint(next) })
    return () => { live = false }
  }, [key])
  return hint
}

// choice: the picked level that isn't stored yet (share-choice.mjs), kept by the window: leaving it asks. The link, its
// Copy and the line under Unlisted or Public stay what is stored; a level that changes keeps the same link.
function LinkSettings({ type, active, grant, currentPermission, busy, configure, shareId, slateName = '', justMade = false, slate = null, choice, setChoice, held, draft, onDraft, more = null }) {
  const [copyState, setCopyState] = useState('')
  const urlField = React.useRef(null)
  const copyButton = React.useRef(null)
  const permission = choice?.type === type ? choice.permission : currentPermission
  const url = active && grant?.type === type && grant.accessKey
    ? new URL('/canvas/' + grant.accessKey, window.location.origin).href : ''
  const picked = !url || permission !== currentPermission
  useEffect(() => { setCopyState('') }, [url, permission])
  // The next thing after making a link is to copy it: once it is here, Copy link has the keyboard.
  const ready = justMade && Boolean(url)
  const given = React.useRef(false)
  useEffect(() => {
    if (busy) given.current = false
    else if (ready && !given.current) { given.current = true; copyButton.current?.focus() }
  }, [ready, busy])
  // who a password or an end date never stops
  const where = { team: Boolean(slate?.orgId), project: Boolean(slate?.projectId) }
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopyState('Link copied.')
    } catch {
      urlField.current?.focus()
      urlField.current?.select()
      setCopyState('Select and copy the invitation link.')
    }
  }
  return <Box sx={{ display: 'grid', gap: 1.5, justifyItems: 'start' }}>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', maxWidth: '100%' }}>
      Link permission{' '}
      <Select size="small" disabled={busy} value={permission} inputProps={{ 'aria-label': 'Link permission' }}
        onChange={event => setChoice({ type, permission: event.target.value })}>
        {Object.values(CONSTANTS.slateAccessPermissions).filter(item => item.id !== 'NONE').map(item =>
          <MenuItem key={item.id} value={item.id}>{linkRoleLabel(item.id, item.description)}</MenuItem>)}
      </Select>
    </Box>
    {permission === CONSTANTS.slateAccessPermissions.read.id && <Typography variant="body2" color="text.secondary" data-share-view-comments="">{CHOICE_WORDS.viewComments}</Typography>}
    {active && more && <Typography variant="body2" role="note" data-share-link-more="">{more}</Typography>}
    {/* while the window is held, the same button stands at its foot, and only there */}
    {picked && !held && <Button variant="contained" disabled={busy} sx={GRAYED} data-share-apply="" onClick={() => configure(type, permission, 'dialog-link')}>{applyWords({ type, make: !(active && url) })}</Button>}
    {url && <>
      <Box component="input" ref={urlField} aria-label="Invitation link" readOnly value={url}
        sx={{ width: '100%', boxSizing: 'border-box', color: 'text.primary', bgcolor: 'background.paper',
          border: 1, borderColor: 'divider', borderRadius: 1, font: 'inherit', p: 1 }} />
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button ref={copyButton} variant={picked ? 'outlined' : 'contained'} disabled={busy} data-share-copy="" onClick={copyLink}>Copy link</Button>
        {/* the device's own share sheet (Slack, Teams, Mail, Messages…), only where the browser has one */}
        {canSendLink() && <Button variant="outlined" disabled={busy} data-share-send="" onClick={async () => {
          const sent = await sendLink({ url, title: slateName })
          if (sent === 'failed') setCopyState('Could not open sharing. Copy the link instead.')
        }}>{SEND_LABEL}</Button>}
      </Box>
      {copyState && <Typography role="status">{copyState}</Typography>}
      <Typography variant="body2" data-share-who="">{whoOpens({ type, permission: currentPermission, guard: grant?.guard, course: isCourseSlate(slate), ...where })}</Typography>
      {type === 'unlisted' && <LinkProtection shareId={shareId} grant={grant} busy={busy} note={protectedNote(where)} draft={draft} onDraft={onDraft} />}
    </>}
  </Box>
}

const HELD_PAUSE_MS = 600

// A button grayed while a change is on its way still says what it does: its words stay readable (4.5:1 and more).
const GRAYED = { '&.Mui-disabled': { color: 'text.primary' } }
// The four ways to share: each name on one line, also on a phone.
const WAY = { px: { xs: 0, sm: 2 }, '& .MuiListItemIcon-root': { minWidth: { xs: 32, sm: 56 } } }

// On a phone the sheet fills the screen, inside the safe area, with thumb-sized controls (phoneView.mjs).
const PHONE_SHEET = {
  pt: 'env(safe-area-inset-top)', pb: 'env(safe-area-inset-bottom)', pl: 'env(safe-area-inset-left)', pr: 'env(safe-area-inset-right)',
  '& .MuiButton-root, & .MuiAccordionSummary-root, & .MuiSelect-select, & .MuiRadio-root': { minHeight: 44 },
  '& .MuiSelect-select': { display: 'flex', alignItems: 'center' },
  // narrower sides: "People you add and the project (chosen)" stands on one line at 390 px
  '& .MuiDialogTitle-root, & .MuiDialogContent-root, & .MuiDialogActions-root': { px: 2 },
  '& .MuiAccordionSummary-root, & .MuiAccordionDetails-root': { px: 1.5 },
}

export default function SlateSharing({ slate }) {
  const panelId = useId()
  const phone = usePhoneView()
  // The slate as stored (published to its owner only): its visibility, and what the library publishes.
  const ownSlate = useTracker(() => Slates.findOne({ _id: slate?.options?.id }) || null)
  const visibility = useTracker(() => {
    if (!Meteor.subscribe(CONSTANTS.publications.shareableSlate, slate?.options?.id).ready()) return null
    const s = Slates.findOne({ _id: slate?.options?.id })
    if (!s) return null
    return shownVisibility(s)
  })
  const [openShareDialog, setOpenShareDialog] = useAtom(isShareDialogOpen)
  const [, setSlatePrivacy] = useAtom(slatePrivacy)
  const slateId = slate?.options?.id
  // the header's word follows what is stored, wherever the link was made: here, in the chat or on another device
  useEffect(() => {
    if (visibility) setSlatePrivacy(keepEqual({ isPublic: visibility === 'public', isPrivate: visibility === 'private', isUnlisted: visibility === 'unlisted' }))
  }, [slateId, visibility])
  const [recipients, setRecipients] = useState(null)
  const [recipientError, setRecipientError] = useState(false)
  useEffect(() => {
    let current = true
    setRecipients(null)
    setRecipientError(false)
    if (openShareDialog && slateId) {
      Meteor.callAsync(CONSTANTS.methods.slateAccess.recipients, slateId)
        .then(rows => { if (current) setRecipients(rows) })
        .catch(() => { if (current) setRecipientError(true) })
    }
    return () => { current = false }
  }, [slateId, openShareDialog])
  const members = (recipients || []).filter(one => !one.onlyTakeOff)
  const others = (recipients || []).filter(one => one.onlyTakeOff)
  // who else opens the slate through its project (private-words.mjs): asked each time Share opens; undefined while it is asked
  const [reach, setReach] = useState(undefined)
  useEffect(() => {
    let current = true
    setReach(undefined)
    if (openShareDialog && slateId) {
      Meteor.callAsync(CONSTANTS.methods.slateAccess.projectReach, slateId)
        .then(answer => { if (current) setReach(answer || null) })
        .catch(() => { if (current) setReach(REACH_FAILED) })
    }
    return () => { current = false }
  }, [slateId, openShareDialog])
  // whether there is a line about the slate's stored picture
  const [pictureGoes, setPictureGoes] = useState(false)
  useEffect(() => {
    let current = true
    setPictureGoes(false)
    if (openShareDialog && slateId && visibility === 'public') {
      Meteor.callAsync(CONSTANTS.methods.slateAccess.pictureGoes, slateId).then(goes => { if (current) setPictureGoes(goes === true) }).catch(() => {})
    }
    return () => { current = false }
  }, [slateId, openShareDialog, visibility])
  const pictureSaid = visibility === 'public' && pictureGoes && <Typography data-share-picture-goes="" sx={{ mb: 1 }}>{PICTURE_GOES}</Typography>
  // Share to Google Classroom: open for a verified educator (known here at once), a school address, a
  // classroom team or classroom mode (the server says); behind More ways to share for everyone else
  const educatorHere = useTracker(() => educationActive(Meteor.user()?.education), [])
  const classroomHint = useClassroomHint(slateId, Boolean(openShareDialog))
  const classroomOpen = classroomPlacement({ educatorHere, hint: classroomHint }) === 'open'
  const [moreWays, setMoreWays] = useState(false)
  const classroomShown = classroomOpen || moreWays
  const classroomId = useId()
  const memberPermissions = useTracker(() => {
    const orgId = Meteor.user()?.orgId
    if (!orgId) return { ready: true, admins: new Set(), canInvite: false }
    const ready = keptFeed(CONSTANTS.publications.permissions)
    const { admin, canAddUsers } = CONSTANTS.claims
    const claims = Permissions.find({ orgId, claimId: { $in: [admin._id, canAddUsers._id] } }).fetch()
    return {
      ready,
      admins: new Set(claims.filter(claim => claim.claimId === admin._id).map(claim => claim.userId)),
      canInvite: claims.some(claim => claim.userId === Meteor.userId()),
    }
  })
  // every open row of this slate, for someone who may manage its sharing (server/publications.js): what its visitors are
  // given, whoever's id a row carries. No row of the slate's own link: "can view", as the server gives (methods/slate-role.mjs).
  const { accessReady, slateAccess } = useTracker(() => ({
    accessReady: Meteor.subscribe(CONSTANTS.publications.slateAccess, { slateId: slate?.options?.id }).ready(),
    slateAccess: SlateAccess.find({ slateId: slate?.options?.id }).fetch(),
  }))

  const { link, permission } = sharedLink({ rows: slateAccess, slateId, visibility })
  // nothing is said before both answers are in: without the rows, someone who was added would be left out
  // said to whoever shares, where the link is: whom it gives more than they were added with. A course's slate is only viewed.
  const linkMore = accessReady && memberPermissions.ready && !ownSlate?.options?.learn?.compiled
    ? linkGivesMore({ link, permission, rows: slateAccess, people: members.map(member => ({ id: member._id, name: recipientName(member) })), admins: memberPermissions.admins }) : null
  const privateSaid = privateWords({
    reach: accessReady ? reach : undefined,
    team: Boolean(Meteor.user()?.orgId),
    added: slateAccess.some(row => row.type === 'private' && row.userId && row.userId !== Meteor.userId() && row.slateAccessPermissionId !== CONSTANTS.slateAccessPermissions.none.id),
  })
  // (undefined: not known yet, or it could not be looked up)
  const [anyoneLink, setAnyoneLink] = useState(undefined)
  const privateSays = <>
    {privateSaid.who}
    {privateSaid.link && <Box component="span" data-share-project-link="" sx={{ display: 'block', mt: .5 }}>{privateSaid.link}</Box>}
    {visibility === 'private' && anyoneLink && <Box component="span" sx={{ display: 'block', mt: .5 }}>{anyoneLink.paused ? 'Its link for anyone, below, is paused and opens nothing now.' : 'Its link for anyone, below, still opens too.'}</Box>}
  </>
  const [panel, setPanel] = useState(null)
  const expandedPanel = panel ?? visibility
  const panelPermission = link?.type === expandedPanel ? permission : CONSTANTS.slateAccessPermissions.read.id
  const [linkError, setLinkError] = useState('')
  const [savingLink, setSavingLink] = useState(false)
  // the part whose link a press in this window made: its Copy link takes the keyboard
  const [justMade, setJustMade] = useState(null)
  // Two presses in one moment are one change (the state above is read a moment later).
  const sending = React.useRef(false)
  // Picked and not applied yet (share-choice.mjs): a level here, a password or an end date in Link safety.
  const [choice, setChoice] = useState(null)
  const draft = React.useRef(null)
  const [safetyOpen, setSafetyOpen] = useState(false)
  // Set while the window stays because of it: { to } the part they were going to, or none; why: what was refused.
  const [held, setHeld] = useState(null)
  const [savingMember, setSavingMember] = useState(false)
  const unapplied = accessReady && visibility ? openChoice({ choice, visibility, permission }) : null
  const holding = Boolean(held && (unapplied || safetyOpen))
  const applyButton = React.useRef(null)
  const heldAt = React.useRef(0)
  useEffect(() => { if (holding) applyButton.current?.focus() }, [holding])
  // a button that was grayed or went away while a change was saved lets go of the focus: the window's own button has it then
  const doneButton = React.useRef(null)
  const wasSaving = React.useRef(false)
  useEffect(() => {
    const over = wasSaving.current && !savingLink
    wasSaving.current = savingLink
    if (!over || !openShareDialog) return
    const at = document.activeElement
    if (!at || at === document.body || at.matches('[role="dialog"], [role="presentation"], [tabindex="-1"]')) (applyButton.current || doneButton.current)?.focus()
  }, [savingLink])
  // source: which control asked (growth.mjs SHARE_SOURCES), counted with a first share
  async function configureLink(type, nextPermission = permission, source = null) {
    if (sending.current) return
    if (!Meteor.status().connected) { setLinkError(CHOICE_WORDS.offline); return }
    sending.current = true
    setSavingLink(true)
    setLinkError('')
    try {
      const answer = await Meteor.callAsync(CONSTANTS.methods.slateAccess.configureLink, { slateId, type, permission: nextPermission, source })
      setPanel(type)
      setJustMade(visibility !== type ? type : null)
      setChoice(null)
      setSlatePrivacy({ isPublic: type === 'public', isPrivate: type === 'private', isUnlisted: type === 'unlisted' })
      return answer || true
    } catch (error) {
      setLinkError(error.reason || 'Could not update sharing.')
    } finally {
      sending.current = false
      setSavingLink(false)
    }
  }

  // Whether people who only view the public slate may make their own copy (options.allowCopy, slateAccess.setCopy): on
  // unless the owner turns it off; the server keeps it (a page's save never writes it) and slates.copy follows it.
  const [copyOn, setCopyOn] = useState(null)
  const [savingCopy, setSavingCopy] = useState(false)
  const copyShown = copyOn ?? copyAllowed(ownSlate?.options ?? slate?.options)
  useEffect(() => { setCopyOn(null) }, [slateId, ownSlate?.options?.allowCopy])
  async function changeCopy(next) {
    if (savingCopy) return
    setSavingCopy(true)
    setLinkError('')
    setCopyOn(next)
    try {
      await Meteor.callAsync(CONSTANTS.methods.slateAccess.setCopy, { slateId, allowCopy: next })
    } catch (error) {
      setCopyOn(null)
      setLinkError(error.reason || 'Could not update sharing.')
    } finally {
      setSavingCopy(false)
    }
  }

  // Opened from the Private chip beside the owner's slate name (copy-link.mjs): its copy step first. One press makes the slate's link
  // (unlisted, edit or view) and copies it, in the press itself where the browser can wait for the link (a promised
  // clipboard item), and says the slate is now unlisted. Counted as a share from 'menu-copy'.
  const [shareAsk, setShareAsk] = useAtom(shareDialogAsk)
  const copyAsked = shareAsk === COPY_SOURCE
  // after a press: { words, url, manual }
  const [copied, setCopied] = useState(null)
  // however Share was closed, the next opening starts plain
  useEffect(() => { if (!openShareDialog) { setShareAsk(null); setCopied(null) } }, [openShareDialog])
  // A guest who opened Share on their own slate and closed it tried to share it: the save nudge may ask once more then
  // (GuestSaveNudge markShareAttempt, guest-save.mjs nudgeReason 'share'). Members are never told.
  const shareWasOpen = React.useRef(false)
  useEffect(() => {
    if (openShareDialog) { shareWasOpen.current = true; return }
    if (!shareWasOpen.current) return
    shareWasOpen.current = false
    if (!ownSlate || ownSlate.userId !== Meteor.userId()) return
    markShareAttempt(slate?.shareId)
    markOwnUse(slate?.shareId)
  }, [openShareDialog])

  // "Run it with your team" (team-start.mjs): a copy opened from slatebox.com's team link (?team=1) opens with Share at
  // its team step, once: the flag leaves the address first, so a reload or Back never asks again. The person's own slate
  // only (ownSlate is published to its owner), never for a student. Counted as teammate-shown, kind team-start (Slatebox
  // Cloud only, never with Do Not Track or Global Privacy Control); a link made there as a share from team-start.
  const location = useLocation()
  const navigate = useNavigate()
  const person = useTracker(() => {
    const u = Meteor.user()
    return u ? { id: u._id, student: Boolean(u.classroom?.student) } : null
  }, [])
  const teamRequested = readTeamRequest(location.search).team
  const teamAsked = shareAsk === TEAM_SOURCE
  useEffect(() => {
    if (!teamRequested || !ownSlate || !person) return
    navigate({ search: readTeamRequest(location.search).rest }, { replace: true })
    if (!teamStartDue({ asked: true, signedIn: true, own: ownSlate.userId === person.id, student: person.student })) return
    setShareAsk(TEAM_SOURCE)
    setOpenShareDialog(true)
    if (growthOn(Meteor.settings) && !privacySignal()) {
      Meteor.callAsync(CONSTANTS.methods.growth.teammate, { step: 'shown', reason: TEAM_SOURCE }).catch(() => {})
    }
  }, [teamRequested, ownSlate?._id, person?.id])
  // source: COPY_SOURCE from Copy link, TEAM_SOURCE from the team step (below), counted with a first share
  async function copyNewLink(nextPermission, source = COPY_SOURCE) {
    if (savingLink) return
    const made = configureLink('unlisted', nextPermission, source).then(answer => {
      const url = editLinkUrl(answer?.accessKey, window.location.origin)
      if (!url) throw new Error('no link')
      return url
    })
    try {
      if (typeof window.ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function') {
        try {
          await navigator.clipboard.write([new window.ClipboardItem({ 'text/plain': made.then(url => new Blob([url], { type: 'text/plain' })) })])
          setCopied({ words: copiedWords(nextPermission), url: await made })
          return
        } catch { /* below: copy it the plain way, or show it */ }
      }
      const url = await made
      try { await navigator.clipboard.writeText(url); setCopied({ words: copiedWords(nextPermission), url }) }
      catch { setCopied({ words: copiedWords(nextPermission, false), url, manual: true }) }
    } catch { /* configureLink says why (linkError) */ }
  }

  const closeShareDialog = () => {
    setPanel(null)
    setJustMade(null)
    setChoice(null)
    setHeld(null)
    setLinkError('')
    setShareAsk(null)
    setCopied(null)
    setOpenShareDialog(false)
  }

  // Every way out of the window, or into another part of it (to): what is picked and not applied is applied, or said.
  const leave = (how, to = null) => {
    if (how === 'done') ignoreHeldEnter(window)
    const step = leaveStep({ how, choice: unapplied, safety: safetyOpen, saving: savingLink || savingMember || savingCopy })
    if (step === 'wait') return
    if (step === 'hold') { if (how === 'done') heldAt.current = Date.now(); setLinkError(''); setHeld({ to }) }
    else if (step === 'apply') applyOpen(null)
    else if (to) setPanel(to)
    else closeShareDialog()
  }
  const openPart = (part) => () => { if (part !== expandedPanel) leave('away', part) }
  // Everything picked is applied, then the person goes where they were going; refused, the window stays and says why.
  async function applyOpen(to) {
    if (sending.current) return
    const made = Boolean(unapplied?.make)
    if (unapplied && !await configureLink(unapplied.type, unapplied.permission, 'dialog-link')) { setHeld({ to }); return }
    if (draft.current) {
      if (!Meteor.status().connected) { setLinkError(CHOICE_WORDS.offline); setHeld({ to }); return }
      sending.current = true
      setSavingLink(true)
      const why = await draft.current.apply()
      sending.current = false
      setSavingLink(false)
      if (why) { setLinkError(why); setHeld({ to }); return }
    }
    setHeld(null)
    if (to) setPanel(to)
    else if (!made) closeShareDialog() // (a new link is there to be copied)
  }
  const discardOpen = () => {
    draft.current?.discard()
    setChoice(null)
    setLinkError('')
    if (held?.to) setPanel(held.to)
    else closeShareDialog()
    setHeld(null)
  }

  const grantOf = (id) => slateAccess.find(sa => sa.type === 'private' && sa.userId === id)?.slateAccessPermissionId || null
  const isChecked = (member, slateAccessPermissionId) => (grantOf(member._id) || CONSTANTS.slateAccessPermissions.none.id) === slateAccessPermissionId

  async function handlePermission(member, slateAccessPermissionId) {
    setLinkError('')
    if (!Meteor.status().connected) { setLinkError(CHOICE_WORDS.offline); return false }
    setSavingMember(true)
    try {
      await Meteor.callAsync(CONSTANTS.methods.slateAccess.configureMember, {
        slateId, memberId: member._id, permission: slateAccessPermissionId,
      })
      return true
    } catch (error) {
      setLinkError(error.reason || 'Could not update the team member’s access.')
      return false
    } finally {
      setSavingMember(false)
    }
  }

  // Publishing to the library: the owner, or an admin of the slate's team. A guest is asked to sign up.
  const me = Meteor.user()
  const guest = Boolean(me?.isAnonymous)
  const teamAdmin = Boolean(me?.orgId && me.orgId === (ownSlate?.orgId ?? slate?.orgId) && memberPermissions.admins.has(me._id))
  const canPublish = Boolean(ownSlate && ownSlate.userId === Meteor.userId()) || teamAdmin
  const showLibrary = (guest || canPublish) && !ownSlate?.library?.mode
  // Share to Google Classroom: a plain link to classroom.google.com/share with the slate's own link,
  // offered only once the slate has a link students can open (imports/api/common/education.mjs).
  const classLink = slateClassroomLink({ visibility, grant: link, origin: window.location.origin })
  const classroomUrl = classLink ? classroomShareUrl({ link: classLink, title: slate?.options?.name || '' }) : null
  // An infographic is published as one where infographics are on (its own tab in the library); otherwise as a slate.
  const libraryKind = publishKindFor(ownSlate, libraryInfographicsHere())
  const libraryFormat = publishFormatFor(ownSlate)

  // The link for anyone is a thing of its own: making the slate private leaves it on unless it is turned off here too.
  const [alsoLink, setAlsoLink] = useState(true)
  const [linkTurn, setLinkTurn] = useState(0)
  const heardLink = React.useCallback((answer) => setAnyoneLink(answer?.link ?? null), [])
  const [askedLate, setAskedLate] = useState('')
  useEffect(() => { setAnyoneLink(undefined); setAlsoLink(true); setAskedLate('') }, [slateId, openShareDialog])
  async function makeItPrivate() {
    let done
    try {
      const { goPrivate } = await import('../links/goPrivate')
      done = await goPrivate({
        shareId: slate.shareId, link: anyoneLink,
        // a link found only now: its question is on the page, and the next press answers it
        ask: (found, words) => {
          if (anyoneLink) return { off: alsoLink }
          setAnyoneLink(found)
          setAskedLate(words)
          return null
        },
        close: async () => Boolean(await configureLink('private')),
      })
    } catch (error) {
      setLinkError(error.reason || 'Could not update sharing.')
    }
    if (!done) return
    setAnyoneLink(done.link)
    if (done.failed) setLinkError(done.said)
    if (!done.link) setLinkTurn(turn => turn + 1)
  }
  const makePrivate = <Box sx={{ mb: 2 }}>
    <Typography sx={{ mb: 1 }}>This will turn off the current invitation link.</Typography>
    {pictureSaid}
    {askedLate && <Typography role="status" sx={{ mb: 1 }}>{askedLate}</Typography>}
    {anyoneLink && <FormControlLabel sx={{ display: 'flex', mb: 1 }} label="Also turn off the link for anyone"
      control={<Checkbox checked={alsoLink} disabled={savingLink} onChange={event => setAlsoLink(event.target.checked)} slotProps={{ input: { 'data-share-also-link': '' } }} />} />}
    <Button variant="outlined" disabled={savingLink} onClick={makeItPrivate}>Make private</Button>
  </Box>
  // people named on the slate who are not in the team its owner is in now: listed in every form of the private choice
  const namedOthers = others.length > 0 && <NamedOthers people={others} roleOf={grantOf} busy={savingMember}
    onTakeOff={one => handlePermission(one, CONSTANTS.slateAccessPermissions.none.id)} />
  const getAccordionBorderStyle = (type) => {
    if (visibility !== type) {
      // as thick as the chosen row's, unseen, so the rows' icons and words stay in one column
      return { border: '2px solid transparent' }
    }
    return {
      border: '2px solid',
      borderColor: 'primary.main',
      borderRadius: 2,
    }
  }
  return (
    <Dialog
      fullWidth
      fullScreen={phone}
      maxWidth="md"
      slotProps={phone ? { paper: { sx: PHONE_SHEET } } : undefined}
      onClose={() => leave('away')}
      aria-labelledby="share-slate"
      open={openShareDialog || false}
      sx={{ m: 0, p: { xs: 0, sm: 2 } }}
    >
      <DialogTitle id="share-slate">
        Share this slate
      </DialogTitle>
      <DialogContent>
        {teamAsked && <Box sx={{ mb: 2 }} data-share-team-step={copied ? 'copied' : ''}>
          {!copied ? <>
            <Typography component="h3" sx={{ fontWeight: 700, mb: .5 }}>{TEAM_START_WORDS.heading}</Typography>
            <Typography sx={{ mb: 1 }}>{TEAM_START_WORDS.body}</Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button variant="contained" disabled={savingLink || !accessReady} data-share-team-edit="" onClick={() => copyNewLink('EDIT', TEAM_SOURCE)}>{TEAM_START_WORDS.edit}</Button>
              <Button variant="outlined" disabled={savingLink || !accessReady} data-share-team-view="" onClick={() => copyNewLink('READ', TEAM_SOURCE)}>{TEAM_START_WORDS.view}</Button>
            </Box>
          </> : <>
            <Typography role="status">{copied.words}</Typography>
            {!copied.manual && <Typography sx={{ mt: .5 }}>{TEAM_START_WORDS.after}</Typography>}
            {copied.manual && <Box component="input" aria-label="Slate link" readOnly value={copied.url} onFocus={e => e.target.select()}
              sx={{ mt: 1, width: '100%', boxSizing: 'border-box', color: 'text.primary', bgcolor: 'background.paper',
                border: 1, borderColor: 'divider', borderRadius: 1, font: 'inherit', p: 1 }} />}
          </>}
        </Box>}
        {copyAsked && (copied || visibility === 'private') && <Box sx={{ mb: 2 }} data-share-copy-step={copied ? 'copied' : ''}>
          {!copied ? <>
            <Typography component="h3" sx={{ fontWeight: 700, mb: .5 }}>{COPY_LINK_WORDS.heading}</Typography>
            <Typography sx={{ mb: 1 }}>{addressWords(reach)} {COPY_LINK_WORDS.body}</Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Button variant="contained" disabled={savingLink || !accessReady} data-share-copy-edit="" onClick={() => copyNewLink('EDIT')}>{COPY_LINK_WORDS.edit}</Button>
              <Button variant="outlined" disabled={savingLink || !accessReady} data-share-copy-view="" onClick={() => copyNewLink('READ')}>{COPY_LINK_WORDS.view}</Button>
            </Box>
          </> : <>
            <Typography role="status">{copied.words}</Typography>
            {copied.manual && <Box component="input" aria-label="Slate link" readOnly value={copied.url} onFocus={e => e.target.select()}
              sx={{ mt: 1, width: '100%', boxSizing: 'border-box', color: 'text.primary', bgcolor: 'background.paper',
                border: 1, borderColor: 'divider', borderRadius: 1, font: 'inherit', p: 1 }} />}
          </>}
        </Box>}
        {!copyAsked && !teamAsked && visibility === 'private' && expandedPanel === 'private' && <Box sx={{ mb: 2 }}>
          <Typography sx={{ mb: 1 }}>Invite a teammate. Anyone with the edit link can change this slate.</Typography>
          <Button variant="contained" disabled={savingLink || !accessReady} onClick={() => configureLink('unlisted', 'EDIT', 'dialog-quick')}>Create edit link</Button>
        </Box>}
        {linkError && !holding && <Typography role="alert" color="error">{linkError}</Typography>}
        {Meteor.user() && Meteor.user().orgId && (
          <Accordion
            expanded={expandedPanel === 'private'}
            onChange={openPart('private')}
            sx={getAccordionBorderStyle('private')}
          >
            <AccordionSummary
              expandIcon={<ExpandMoreIcon />}
              aria-controls={`${panelId}-private-content`}
              id={`${panelId}-private-header`}
            >
              <List dense>
                <ListItem sx={WAY}>
                  <ListItemIcon>
                    <VpnKeyIcon />
                  </ListItemIcon>
                  <ListItemText
                    primary={visibility === 'private' ? `${privateTitle(reach)} (chosen)` : privateTitle(reach)}
                    secondary={privateSays}
                  />
                </ListItem>
              </List>
            </AccordionSummary>
            <AccordionDetails>
              {visibility !== 'private' ? makePrivate : <TableContainer component={Paper}>
                <Table size="small">
                  <TableBody>
                    {!recipients && <TableRow><TableCell role="status">{recipientError ? 'Could not load teammates. Reopen sharing to try again.' : 'Loading teammates…'}</TableCell></TableRow>}
                    {recipients && members.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6} align="center">
                          <Typography>
                            No one on your team yet.
                            {memberPermissions.canInvite ? (
                              <Button
                                component={RouterLink}
                                to="/team"
                                endIcon={<NavigateNext />}
                                sx={{ ml: 1 }}
                              >
                                Invite someone
                              </Button>
                            ) : (
                              <> Ask your team&apos;s admin to add people.</>
                            )}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    )}
                    {members.map((member, index) => (
                      <TableRow
                        key={member._id}
                        sx={{
                          bgcolor: index % 2 ? 'shell.offset' : '',
                        }}
                      >
                        <TableCell sx={{ minWidth: 96, overflowWrap: 'anywhere' }}>
                          {recipientName(member)}
                        </TableCell>
                        <TableCell>
                          {!memberPermissions.ready ? <Typography>Loading permissions…</Typography> : !memberPermissions.admins.has(member._id) ? (
                            <RadioGroup
                              row
                              aria-label={`Access for ${recipientName(member)}`}
                              name={'slateAccessPermission-' + member._id}
                            >
                              {Object.keys(
                                CONSTANTS.slateAccessPermissions
                              ).map((perm) => (
                                <FormControlLabel
                                  key={
                                    CONSTANTS.slateAccessPermissions[perm].id
                                  }
                                  value={
                                    CONSTANTS.slateAccessPermissions[perm].id
                                  }
                                  control={
                                    <Radio
                                      color="secondary"
                                      checked={isChecked(
                                        member,
                                        CONSTANTS.slateAccessPermissions[perm]
                                          .id
                                      )}
                                      onClick={async () => {
                                        await handlePermission(
                                          member,
                                          CONSTANTS.slateAccessPermissions[perm]
                                            .id
                                        )
                                      }}
                                    />
                                  }
                                  label={
                                    CONSTANTS.slateAccessPermissions[perm]
                                      .description
                                  }
                                  labelPlacement="end"
                                />
                              ))}
                            </RadioGroup>
                          ) : (
                            <Typography variant="body1" color="primary">
                              Admin users have full access to every team slate
                            </Typography>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                    {members.length > 0 && (
                      <TableRow>
                        <TableCell colSpan={6} align="right">
                          <Button
                            variant="outlined"
                            component={RouterLink}
                            to="/team"
                          >
                            Invite more members
                          </Button>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>}
              {namedOthers}
            </AccordionDetails>
          </Accordion>
        )}
        {Meteor.user() && !Meteor.user().orgId && (
          <Accordion
            expanded={expandedPanel === 'private'}
            onChange={openPart('private')}
            sx={getAccordionBorderStyle('private')}
          >
            <AccordionSummary
              expandIcon={<ExpandMoreIcon />}
              aria-controls={`${panelId}-private-content`}
              id={`${panelId}-private-header`}
            >
              <List dense>
                <ListItem sx={WAY}>
                  <ListItemIcon>
                    <HttpsIcon />
                  </ListItemIcon>
                  <ListItemText
                    primary={visibility === 'private' ? 'Private (chosen)' : 'Private'}
                    secondary={privateSays}
                  />
                </ListItem>
              </List>
            </AccordionSummary>
            {(visibility !== 'private' || namedOthers) && <AccordionDetails>{visibility !== 'private' && makePrivate}{namedOthers}</AccordionDetails>}
          </Accordion>
        )}
        <Accordion
          expanded={expandedPanel === 'unlisted'}
          onChange={openPart('unlisted')}
          sx={getAccordionBorderStyle('unlisted')}
        >
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls={`${panelId}-unlisted-content`}
            id={`${panelId}-unlisted-header`}
          >
            <List dense>
              <ListItem sx={WAY}>
                <ListItemIcon>
                  <InsertLinkIcon />
                </ListItemIcon>
                <ListItemText
                  primary={visibility === 'unlisted' ? 'Unlisted (chosen)' : 'Unlisted'}
                  secondary={(visibility === 'unlisted' && accessReady && storedLinkWords({ visibility, permission })) || 'Anyone with this link can join.'}
                />
              </ListItem>
            </List>
          </AccordionSummary>
          <AccordionDetails>
            {expandedPanel === 'unlisted' && pictureSaid}
            {expandedPanel === 'unlisted' && <LinkSettings type="unlisted" justMade={justMade === 'unlisted'} slate={ownSlate} active={visibility === 'unlisted'} grant={link} shareId={slate?.shareId} slateName={slate?.options?.name || ''}
              currentPermission={panelPermission} busy={savingLink || !visibility || !accessReady} configure={configureLink}
              choice={choice} setChoice={setChoice} held={holding} draft={draft} onDraft={setSafetyOpen} more={linkMore} />}
          </AccordionDetails>
        </Accordion>
        <Accordion
          expanded={expandedPanel === 'public'}
          onChange={openPart('public')}
          sx={getAccordionBorderStyle('public')}
        >
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            aria-controls={`${panelId}-public-content`}
            id={`${panelId}-public-header`}
          >
            <List dense>
              <ListItem sx={WAY}>
                <ListItemIcon>
                  <PublicIcon />
                </ListItemIcon>
                <ListItemText
                  primary={visibility === 'public' ? 'Public (chosen)' : 'Public'}
                  secondary={(visibility === 'public' && accessReady && storedLinkWords({ visibility, permission })) || 'Make the slate publicly accessible'}
                />
              </ListItem>
            </List>
          </AccordionSummary>
          <AccordionDetails>
            {expandedPanel === 'public' && <LinkSettings type="public" justMade={justMade === 'public'} slate={ownSlate} active={visibility === 'public'} grant={link} slateName={slate?.options?.name || ''}
              currentPermission={panelPermission} busy={savingLink || !visibility || !accessReady} configure={configureLink}
              choice={choice} setChoice={setChoice} held={holding} draft={draft} onDraft={setSafetyOpen} more={linkMore} />}
            {expandedPanel === 'public' && visibility === 'public' && <Box sx={{ mt: 1.5 }}>
              <FormControlLabel data-share-allow-copy=""
                control={<Switch checked={copyShown} disabled={savingCopy} onChange={(event) => changeCopy(event.target.checked)} />}
                label={COPY_SWITCH_WORDS.label} />
              <Typography variant="body2" color="text.secondary">{copyShown ? COPY_SWITCH_WORDS.on : COPY_SWITCH_WORDS.off}</Typography>
            </Box>}
          </AccordionDetails>
        </Accordion>
        {sharedLinksHere() && openShareDialog && slate?.shareId && <Box sx={{ mt: 2, '&:empty': { display: 'none' } }}>
          <Suspense fallback={null}>
            <LinkForAnyone key={linkTurn} shareId={slate.shareId} engine={slate.v2 ?? slate} allowCopy={copyShown} onAnswer={heardLink} />
          </Suspense>
        </Box>}
        {visibility && !classroomOpen && (
          <Box sx={{ mt: 2 }}>
            <Button size="small" color="inherit" onClick={() => setMoreWays(open => !open)} aria-expanded={moreWays} aria-controls={classroomId}
              data-share-more-ways="" endIcon={<ExpandMoreIcon sx={{ transition: 'transform .15s', transform: moreWays ? 'rotate(180deg)' : 'none' }} />}
              sx={{ color: 'text.secondary', fontWeight: 600 }}>
              {moreWays ? MORE_WAYS_WORDS.hide : MORE_WAYS_WORDS.show}
            </Button>
          </Box>
        )}
        {visibility && classroomShown && (
          <Box id={classroomId} data-testid="share-classroom" sx={{ mt: classroomOpen ? 3 : 1, display: 'grid', gap: 1, justifyItems: 'start' }}>
            <Typography variant="subtitle1" component="h3">{CLASSROOM_WORDS.heading}</Typography>
            {classroomUrl ? <>
              <Typography variant="body2" color="text.secondary">{CLASSROOM_WORDS.lede}</Typography>
              {permission === CONSTANTS.slateAccessPermissions.edit.id && <Typography variant="body2" color="warning.main">{CLASSROOM_WORDS.editWarning}</Typography>}
              <Button variant="outlined" component="a" href={classroomUrl} target="_blank" rel="noopener noreferrer" data-share-classroom="">
                {CLASSROOM_WORDS.button}
              </Button>
              {/* Google Classroom connected: post it as an assignment (shows only where Classroom is set up, for a teacher) */}
              <ClassroomPostButton active={Boolean(openShareDialog)} kind="slate" shareId={slate?.shareId} title={slate?.options?.name || ''} />
            </> : <Typography variant="body2" color="text.secondary" data-share-classroom-needs-link="">{CLASSROOM_WORDS.needsLink}</Typography>}
          </Box>
        )}
        {showLibrary && (
          <Box data-testid="share-library" sx={{ mt: 3, display: 'grid', gap: 1 }}>
            <Typography variant="subtitle1" component="h3">Library</Typography>
            <Typography variant="body2" color="text.secondary">
              {libraryFormat === 'infographic'
                ? 'Share this infographic with everyone who uses Slatebox. It is public as soon as you publish it: people can open a copy, with its facts and sources, and make it their own.'
                : 'Share this slate with everyone who uses Slatebox. After a review, people can open a copy and make it their own.'}
            </Typography>
            <PublishStatus kind={libraryKind} format={libraryFormat} shareId={slate?.shareId} guest={guest} name={slate?.options?.name}
              description={slate?.options?.description} libraryOrigin={ownSlate?.libraryOrigin} previewSlate={ownSlate} />
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap', gap: 1, px: 3, pb: 2 }}>
        {holding && <Box data-share-held="" sx={{ flex: '1 1 260px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography role="alert" sx={{ flex: { xs: '1 1 100%', sm: '1 1 0' } }}>
            {linkError && <Box component="span" sx={{ display: 'block', color: 'error.main' }}>{linkError}</Box>}
            {unapplied?.make ? CHOICE_WORDS.noLink : CHOICE_WORDS.open}
          </Typography>
          <Button variant="outlined" sx={{ ml: 'auto', px: { xs: 1.5, sm: 2 } }} disabled={savingLink} data-share-held-discard="" onClick={discardOpen}>{CHOICE_WORDS.discard}</Button>
          {/* it stands where Done stood: the second press of a double one on Done is not a yes to "Make public" */}
          <Button ref={applyButton} variant="contained" sx={{ px: { xs: 1.5, sm: 2 }, ...GRAYED }} disabled={savingLink} data-share-held-apply=""
            onKeyDown={(event) => { if (event.repeat) event.preventDefault() }} // an Enter still held down from Done is no press here
            onClick={() => { if (Date.now() - heldAt.current > HELD_PAUSE_MS) { ignoreHeldEnter(window); applyOpen(held.to) } }}>
            {savingLink ? CHOICE_WORDS.applying : unapplied ? applyWords(unapplied) : 'Apply'}
          </Button>
        </Box>}
        {!holding && <Button
          ref={doneButton}
          variant="contained"
          color="primary"
          disabled={savingLink || savingMember}
          onClick={() => leave('done')}
          sx={{ ml: 'auto', ...GRAYED }}
        >
          {savingLink ? CHOICE_WORDS.applying : 'Done'}
        </Button>}
      </DialogActions>
    </Dialog>
  )
}
