/* eslint-disable no-underscore-dangle */
// Team settings (/team/settings): the one home for a team's configuration, in sections with a
// left list (a scrolling row on a phone). Each section shows only what exists on this server:
//   General          the team's name, and facts about it (kind, created, your role, people)
//   Members & roles  the team page (/team) and team slates
//   Sign-in & security  single sign-on (connections, domains, policy; teamSso.*) and SCIM (ScimCard)
//   Plan & billing   Slatebox Business (BusinessPanel, prices from Stripe) and the team balance
//   Agents & AI      the team's own AI connections and choices, outside agents, Integrations
//   Branding         the brand kit editor itself (components/brand/BrandKitEditor; /team/branding redirects here)
//   Data             export everything (team.export)
//   Activity log     who did what on the team's slates (/team/audit, audit.list)
//   Danger zone      delete the team (organizations.deleteTeam), with the team's name typed to confirm
// Which sections a person sees, the name rule and the delete copy live in
// components/teams/team-settings-model.mjs. ?section=<id> opens a section.
import React from 'react'
import { sayAfterReload } from '../common/after-reload-message.mjs'
import { holdTeamReload } from '../common/team-reload'
import { deleteTeam, failedWords, whenDropped } from '../components/teams/delete-team.mjs'
import { forgetDeleting, markDeleting } from '../components/teams/delete-outcome.mjs'
import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import { educationActive } from '../../api/education/entitlement.mjs'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useSearchParams } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import Link from '@mui/material/Link'
import LinearProgress from '@mui/material/LinearProgress'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import TuneOutlined from '@mui/icons-material/TuneOutlined'
import GroupOutlined from '@mui/icons-material/GroupOutlined'
import CreditCardOutlined from '@mui/icons-material/CreditCardOutlined'
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined'
import PaletteOutlined from '@mui/icons-material/PaletteOutlined'
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined'
import ShieldOutlined from '@mui/icons-material/ShieldOutlined'
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined'
import HistoryOutlined from '@mui/icons-material/HistoryOutlined'
import VpnKeyOutlined from '@mui/icons-material/VpnKeyOutlined'
import ChevronRight from '@mui/icons-material/ChevronRight'
import { TEAM_SETTINGS_WORDS } from '../common/page-words.mjs'
import CONSTANTS from '../../api/common/constants'
import { enterpriseState } from '../../api/common/edition.mjs'
import { Organizations } from '../../api/common/models'
import AuthManager from '../../api/common/AuthManager'
import TeamBalance from '../components/billing/TeamBalance'
import BusinessPanel from '../components/teams/BusinessPanel'
import ExportEverything from '../components/teams/ExportEverything'
import SignInSecurity from '../components/teams/security/SignInSecurity'
import ScimCard from '../components/teams/security/ScimCard'
import { Level } from '../components/profile/AISettings'
import { paymentsHere } from '../components/billing/pay/pay-env'
import { PRICING_URL } from '../../api/common/contact.mjs'
import AppPage from '../common/AppPage'
import {
  confirmsName, deleteTeamState, pickSection, settingsIntro, teamNameProblem, teamSettingsSections, TEAM_NAME_MAX,
} from '../components/teams/team-settings-model.mjs'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { lazyInside as lazy } from '../common/guarded'

// The brand kit editor draws a live preview with the engine: it loads when Branding is first opened.
const BrandKitEditor = lazy(() => import('../components/brand/BrandKitEditor'))
BrandKitEditor.what = 'Branding'

const ICONS = {
  general: TuneOutlined,
  members: GroupOutlined,
  security: VpnKeyOutlined,
  billing: CreditCardOutlined,
  ai: AutoAwesomeOutlined,
  branding: PaletteOutlined,
  data: FileDownloadOutlined,
  activity: HistoryOutlined,
  danger: WarningAmberOutlined,
}

// The card the new pages share (Integrations, the invite walkthrough): warm paper, a soft border.
const card = (theme) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 2, sm: 2.5 }, minWidth: 0,
  ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})
// AA in both schemes: MUI's dark error red is 4.3:1 on the dark page, and white on it 3.7:1
const dangerInk = (theme) => ({ color: 'error.main', ...theme.applyStyles('dark', { color: '#ff9e94' }) })
const dangerButton = (theme) => theme.applyStyles('dark', { bgcolor: '#c62828', color: '#fff', '&:hover': { bgcolor: '#b71c1c' } })
const dangerCard = (theme) => ({
  ...card(theme), borderColor: '#e3b4ae',
  ...theme.applyStyles('dark', { bgcolor: '#3a2624', borderColor: '#7a3d36' }),
})

function Card({ title = null, icon: Icon = null, children = null, danger = false, ...props }) {
  return (
    // eslint-disable-next-line react/jsx-props-no-spreading
    <Box component="section" sx={danger ? dangerCard : card} {...props}>
      {title && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          {Icon && <Icon fontSize="small" aria-hidden sx={danger ? dangerInk : { color: 'text.secondary' }} />}
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
        </Box>
      )}
      <Box sx={{ display: 'grid', gap: 1.25, minWidth: 0 }}>{children}</Box>
    </Box>
  )
}

function SectionHeader({ id, title, intro = null }) {
  return (
    <Box sx={{ mb: 0.5 }}>
      {/* tabIndex -1: choosing a section moves focus here, so keyboard and screen-reader users land on it */}
      <Typography variant="h6" component="h2" id={`team-settings-${id}`} tabIndex={-1} sx={{ fontWeight: 750, '&:focus': { outline: 'none' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>{title}</Typography>
      {intro && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{intro}</Typography>}
    </Box>
  )
}

function Fact({ label, value }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 1, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 0, pt: 0 } }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right' }}>{value}</Typography>
    </Box>
  )
}

// A row that opens another page: what it is, one line on what is there, and a chevron.
function LinkRow({ to, title, detail, testId }) {
  return (
    <Box component={RouterLink} to={to} data-testid={testId}
      sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1.5, mx: -1.5, borderRadius: '10px', color: 'inherit', textDecoration: 'none',
        '&:hover': { bgcolor: 'action.hover' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body1" sx={{ fontWeight: 650 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary">{detail}</Typography>
      </Box>
      <ChevronRight aria-hidden sx={{ color: 'text.secondary' }} />
    </Box>
  )
}

function TeamName({ org = null, admin, noun }) {
  const [name, setName] = React.useState(org?.name ?? '')
  const [note, setNote] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  React.useEffect(() => { setName(org?.name ?? '') }, [org?.name])
  const problem = teamNameProblem(name, noun)
  const changed = name !== (org?.name ?? '')
  const save = async (event) => {
    event.preventDefault()
    if (problem || !changed || !admin) return
    setBusy(true)
    setNote(null)
    try {
      // the same write as before: the Organizations allow rule lets a team admin change the name only
      await Organizations.updateAsync({ _id: org._id }, { $set: { name } })
      setNote({ severity: 'success', text: 'Saved.' })
    } catch (err) {
      setNote({ severity: 'error', text: err?.reason || 'The name was not saved. Try again.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title={`${noun === 'classroom' ? 'Classroom' : 'Team'} name`} data-testid="team-name">
      <Box component="form" onSubmit={save} noValidate sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start', flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
        <TextField id="orgName" name="orgName" label="Name" size="small" fullWidth value={name} disabled={!admin}
          onChange={(e) => { setName(e.target.value); setNote(null) }}
          error={changed && Boolean(problem)} helperText={changed && problem ? problem : `Shown to everyone in the ${noun}, in invitations and emails.`}
          inputProps={{ maxLength: TEAM_NAME_MAX + 1, 'data-testid': 'team-name-input' }} />
        {admin && (
          <Button type="submit" variant="contained" disableElevation disabled={busy || !changed || Boolean(problem)} sx={{ flexShrink: 0, minHeight: 40 }}>
            Save
          </Button>
        )}
      </Box>
      {!admin && <Typography variant="body2" color="text.secondary">Only {noun} admins can change the name.</Typography>}
      {note && <Typography role="status" variant="body2" color={note.severity === 'error' ? 'error' : 'success.main'}>{note.text}</Typography>}
    </Card>
  )
}

function DeleteTeam({ org = null, owner, implications = null, failed = false, onRetry, noun, people }) {
  const [open, setOpen] = React.useState(false)
  const [typed, setTyped] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const teamName = org?.name ?? ''
  const plan = deleteTeamState({ implications, failed, owner, teamName, noun, people })
  const ready = confirmsName(typed, teamName)
  const close = () => { if (!busy) { setOpen(false); setTyped(''); setError('') } }
  const remove = async (event) => {
    event?.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError('')
    try {
      // the team goes from this page before the answer is here: its reload waits for it (components/teams/delete-team.mjs)
      const out = await deleteTeam({
        // sent once: a dropped connection never sends it again by itself. returnServerResultPromise: without it Meteor's
        // applyAsync answers nothing, at once, and the page would call a team that is being deleted "not deleted"
        remove: () => Meteor.applyAsync(CONSTANTS.methods.organizations.deleteTeam, [org?._id], { noRetry: true, returnServerResultPromise: true }),
        hold: holdTeamReload,
        say: (words) => sayAfterReload(window.sessionStorage, words),
        // signed in with the team's own sign-on: that session ends now, and the next page says how to sign in
        signOut: () => new Promise((resolve) => { Meteor.logout(() => resolve()) }),
        go: () => { window.location.href = '/' },
        // no answer heard: which team and whose, so a load signed in as them says what is true (Main.jsx)
        mark: () => markDeleting(window.sessionStorage, { orgId: org?._id, name: teamName, userId: Meteor.userId() }),
        forget: () => forgetDeleting(window.sessionStorage),
        show: (words) => setError(words),
        reload: () => window.location.reload(),
        dropped: () => whenDropped({ connected: () => Meteor.status().connected, watch: (look) => Tracker.autorun(look) }),
        connected: () => new Promise((resolve) => { Tracker.autorun((run) => { if (Meteor.status().connected) { run.stop(); resolve() } }) }),
      })
      if (out?.success || out?.unknown) return
      setError(out?.reason || 'The team was not deleted. Try again.')
    } catch (err) {
      setError(failedWords(err, teamName))
    }
    setBusy(false)
  }
  return (
    <Card danger title={`Delete this ${noun}`} icon={WarningAmberOutlined} data-testid="danger-zone" data-delete-state={plan.state}>
      {plan.state === 'loading' && <Typography variant="body2" color="text.secondary">Checking who and what is still in the {noun}…</Typography>}
      {plan.state === 'failed' && (
        <Alert severity="warning" action={<Button color="inherit" size="small" onClick={onRetry}>Try again</Button>}>
          We could not check who and what is still in the {noun}, so it cannot be deleted right now.
        </Alert>
      )}
      {plan.lines.map((line) => <Typography key={line} variant="body2">{line}</Typography>)}
      {plan.state === 'members-left' && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button component={RouterLink} to="/team" variant="outlined">Go to the {noun} page</Button>
          {plan.classes && <Button component={RouterLink} to="/classes" variant="outlined" data-team-classes="">Go to Classes</Button>}
        </Box>
      )}
      {plan.state === 'ready' && (
        <Box>
          <Button color="error" variant="contained" disableElevation sx={dangerButton} onClick={() => setOpen(true)} data-team-delete-open="">
            Delete {teamName}
          </Button>
        </Box>
      )}
      {/* a form, so Enter deletes too, but only once the name is typed (remove checks it) */}
      <Dialog open={open} onClose={close} maxWidth="sm" fullWidth aria-labelledby="delete-team-title" aria-describedby="delete-team-body"
        PaperProps={{ component: 'form', onSubmit: remove, noValidate: true }}>
        <DialogTitle id="delete-team-title">Delete {teamName}?</DialogTitle>
        <DialogContent id="delete-team-body">
          {plan.state === 'ready' && (
            <Box sx={{ display: 'grid', gap: 1.5 }}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>Removed for good</Typography>
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>{plan.removed.map((l) => <Typography component="li" variant="body2" key={l}>{l}</Typography>)}</Box>
              </Box>
              {plan.kept && <Typography variant="body2" data-delete-kept="">{plan.kept}</Typography>}
              {plan.signIn && <Typography variant="body2" data-delete-sign-in="">{plan.signIn}</Typography>}
              {plan.account && <Typography variant="body2" color="text.secondary" data-delete-account-where="">{plan.account}</Typography>}
              {plan.first.length > 0 && (
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>Before anything is removed</Typography>
                  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>{plan.first.map((l) => <Typography component="li" variant="body2" key={l}>{l}</Typography>)}</Box>
                  {plan.safety && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{plan.safety}</Typography>}
                </Box>
              )}
              <TextField autoFocus fullWidth size="small" label={`Type the ${noun} name, ${teamName}, to confirm`} value={typed}
                onChange={(e) => setTyped(e.target.value)} autoComplete="off" inputProps={{ 'data-testid': 'delete-team-typed', spellCheck: false }} />
              {busy && !error && <Typography variant="body2" role="status" sx={{ overflowWrap: 'anywhere' }} data-team-deleting="">Deleting {teamName}…</Typography>}
              {error && <Alert severity="error">{error}</Alert>}
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button color="error" variant="contained" disableElevation sx={dangerButton} type="submit" disabled={busy || !ready} data-team-delete-confirm="">
            {busy ? 'Deleting…' : `Delete ${noun}`}
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  )
}

function TeamAI({ noun }) {
  const [settings, setSettings] = React.useState(null)
  const [error, setError] = React.useState('')
  React.useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.ai.get).then((s) => live && setSettings(s)).catch((err) => live && setError(err?.reason || 'The model settings could not be read.'))
    return () => { live = false }
  }, [])
  let body
  if (error) body = <Alert severity="warning">{error}</Alert>
  else if (!settings) body = <Typography variant="body2" color="text.secondary">Reading the {noun}&apos;s models…</Typography>
  else if (!settings.team) {
    body = <Typography variant="body2">The agent here runs on the models this server&apos;s administrator set up. Own model providers are turned off, so the {noun} cannot connect its own.</Typography>
  } else {
    body = (
      <>
        <Typography variant="body2" color="text.secondary">
          {settings.hosted
            ? `Use the ${noun}'s own key: connections the ${noun} adds here are used by every member who has not chosen their own. It is optional and free to use, and requests on the ${noun}'s key spend no Slatebox credits. A member's own choice wins, then the ${noun}'s, then Slatebox's models.`
            : `Agent features run on the models this server's administrator set up, or on the ${noun}'s own: connections the ${noun} adds here are used by every member who has not chosen their own. A member's own choice wins, then the ${noun}'s, then this server's.`}
        </Typography>
        <Level settings={settings} level="team" holder={settings.team} editable={settings.team.editable} onChange={setSettings} />
      </>
    )
  }
  return (
    <Card title={`${noun === 'classroom' ? 'Classroom' : 'Team'} models`} icon={AutoAwesomeOutlined} data-testid="team-ai">
      {body}
      <Typography variant="body2"><Link component={RouterLink} to="/profile?tab=ai">See which model each feature uses for you</Link></Typography>
    </Card>
  )
}

export default function TeamSettings() {
  const theme = useTheme()
  const wide = useMediaQuery(theme.breakpoints.up('md'))
  const [searchParams, setSearchParams] = useSearchParams()
  const [isTeamAdmin, setIsTeamAdmin] = React.useState(false)
  // the orgId whose admin check has answered: until then an admin-only section asked for by
  // ?section= is held, instead of flashing General and the members' list
  const [adminCheckedFor, setAdminCheckedFor] = React.useState(null)
  const [implications, setImplications] = React.useState(null)
  const [implicationsFailed, setImplicationsFailed] = React.useState(false)
  const [implicationsTry, setImplicationsTry] = React.useState(0)
  const user = useTracker(() => Meteor.user())
  const userId = user?._id
  const orgId = user?.orgId
  const owner = Boolean(user?.isOrgOwner)
  const org = useTracker(() => Organizations.findOne(), [])
  // a verified teacher or staff member's team is a classroom (free Slatebox Pro for education)
  const education = educationActive(user?.education)
  const noun = education ? 'classroom' : 'team'
  const people = education ? 'students' : 'members'

  React.useEffect(() => {
    let live = true
    if (userId && orgId) {
      AuthManager.userHasClaim(userId, [CONSTANTS.claims.admin._id])
        .then((yes) => live && setIsTeamAdmin(Boolean(yes)))
        .catch(() => live && setIsTeamAdmin(false))
        .finally(() => live && setAdminCheckedFor(orgId))
    }
    return () => { live = false }
  }, [userId, orgId])

  // who and what is in the team: the people count, and whether it can be deleted
  React.useEffect(() => {
    let live = true
    if (orgId) {
      setImplicationsFailed(false)
      Meteor.callAsync(CONSTANTS.methods.organizations.getCancellationImplications)
        .then((x) => live && setImplications(x))
        .catch(() => live && setImplicationsFailed(true))
    }
    return () => { live = false }
  }, [orgId, implicationsTry])
  // a deletion of it is running: asked again until it is over (the page loads itself again once the team is gone)
  React.useEffect(() => {
    if (implications?.deletion !== 'running') return undefined
    const again = setTimeout(() => setImplicationsTry((n) => n + 1), 5000)
    return () => clearTimeout(again)
  }, [implications])

  const metered = Meteor.settings.public.metered === true
  const payments = paymentsHere()
  const sections = teamSettingsSections({ inTeam: Boolean(orgId), admin: isTeamAdmin, owner, billing: metered || payments })
  const asked = searchParams.get('section')
  const adminChecked = adminCheckedFor === orgId
  // an asked section this person may not see yet: wait for the admin check before falling back
  const holding = !adminChecked && Boolean(asked) && !sections.some((s) => s.id === asked)
  const active = holding ? null : pickSection(sections, asked)
  const focusHeading = React.useRef(false)
  const open = (id) => {
    focusHeading.current = true
    setSearchParams(id === sections[0]?.id ? {} : { section: id }, { replace: true })
  }
  React.useEffect(() => {
    if (!focusHeading.current || !active) return
    focusHeading.current = false
    document.getElementById(`team-settings-${active}`)?.focus({ preventScroll: !wide })
  }, [active, wide])
  const integrationsHere = enterpriseState(Meteor.settings).unlocked
  const memberCount = implications?.inTeam ?? null
  let role = 'Member'
  if (owner) role = 'Owner'
  else if (isTeamAdmin) role = 'Admin'
  const Team = noun === 'classroom' ? 'Classroom' : 'Team'

  // on a phone the list is a row that scrolls: keep the open section's pill in view
  const navRef = React.useRef(null)
  React.useEffect(() => {
    if (wide) return
    navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [wide, active, sections.length])

  const title = education ? TEAM_SETTINGS_WORDS.educationHeader : TEAM_SETTINGS_WORDS.header
  const intro = !holding ? settingsIntro(sections, org?.name) : null

  if (user && !orgId) {
    return (
      <AppPage title="Team settings">
        <Box sx={card}>
          <Typography variant="body1" sx={{ mb: 1.5 }}>You are not in a team yet. Make one to share slates, a brand kit and a balance with the people you work with.</Typography>
          <Button component={RouterLink} to="/team" variant="contained" disableElevation>Create a team</Button>
        </Box>
      </AppPage>
    )
  }

  const nav = (
    <Box component="nav" ref={navRef} aria-label={`${Team} settings sections`} data-team-settings-nav=""
      sx={wide
        ? { position: 'sticky', top: 16, alignSelf: 'start', display: 'grid', gap: 0.25 }
        : { display: 'flex', gap: 1, overflowX: 'auto', pb: 1, mb: 2, mx: -1, px: 1, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } }}>
      {sections.map((s) => {
        const Icon = ICONS[s.id]
        const current = s.id === active
        return (
          <Box key={s.id} component="a" href={`?section=${s.id}`} data-section={s.id} aria-current={current ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); open(s.id) }}
            sx={(th) => ({
              display: 'flex', alignItems: 'center', gap: 1.25, textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
              color: current ? 'shell.selectedInk' : 'text.primary',
              ...(!current && s.id === 'danger' && dangerInk(th)),
              bgcolor: current ? 'shell.selected' : 'transparent',
              fontWeight: current ? 700 : 500, fontSize: 15,
              ...(wide
                ? { px: 1.5, py: 1, borderRadius: '10px' }
                : { px: 1.5, py: 0.75, borderRadius: 999, border: '1px solid', borderColor: current ? 'transparent' : 'divider', minHeight: 40 }),
              '&:hover': { bgcolor: current ? 'shell.selected' : 'action.hover' },
              '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            })}>
            <Icon fontSize="small" aria-hidden />
            {s.label}
          </Box>
        )
      })}
    </Box>
  )

  let panel = null
  if (active === 'general') {
    panel = (
      <>
        <SectionHeader id="general" title="General" intro={`The ${noun}'s name and the basics.`} />
        <TeamName org={org} admin={isTeamAdmin} noun={noun} />
        <Card title={`About this ${noun}`}>
          <Box>
            <Fact label="Kind" value={education ? 'Classroom (education)' : 'Team'} />
            {org?.createdOn && <Fact label="Created" value={new Date(org.createdOn).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })} />}
            {memberCount !== null && <Fact label={people === 'students' ? 'People' : 'Members'} value={`${memberCount}`} />}
            <Fact label="Your role" value={role} />
          </Box>
        </Card>
      </>
    )
  } else if (active === 'members') {
    panel = (
      <>
        <SectionHeader id="members" title="Members & roles" intro={`Who is in the ${noun} and what each person may do.`} />
        <Card>
          <LinkRow to="/team" testId="link-team" title={`Manage ${noun}`}
            detail={`${memberCount !== null ? `${memberCount} ${memberCount === 1 ? 'person' : 'people'}. ` : ''}Invite people, choose each person's role and remove ${people}.`} />
          <LinkRow to="/team/slates" testId="link-team-slates" title={`${Team} slates`} detail={`Every slate the ${noun}'s ${people} made, in one list.`} />
        </Card>
      </>
    )
  } else if (active === 'security') {
    panel = (
      <>
        <SectionHeader id="security" title="Sign-in & security"
          intro={`Single sign-on for the ${noun}: your identity provider, the email domains it signs in, and whether it is required.`} />
        <SignInSecurity noun={noun} />
        <Card title="SCIM provisioning" icon={ShieldOutlined}>
          <ScimCard noun={noun} />
        </Card>
      </>
    )
  } else if (active === 'billing') {
    panel = (
      <>
        <SectionHeader id="billing" title="Plan & billing"
          intro={payments ? <>What the {noun} pays for, and its balance. <Link href={PRICING_URL} target="_blank" rel="noopener noreferrer">See pricing</Link></> : null} />
        {payments && (
          // BusinessPanel is shared with the team page: here it takes the same card as the sections around it
          <Box sx={(th) => ({ '& [data-business-panel]': card(th) })}><BusinessPanel /></Box>
        )}
        {metered && (
          <Card title="Team balance" icon={CreditCardOutlined}>
            <TeamBalance />
          </Card>
        )}
      </>
    )
  } else if (active === 'ai') {
    panel = (
      <>
        <SectionHeader id="ai" title="Agents & AI" intro={`The models the agent runs on for the ${noun}, and the outside agents ${people} bring onto slates.`} />
        <TeamAI noun={noun} />
        {/* What agents may do for the team's members: its agent policy (enterprise code; nothing elsewhere). */}
        <EnterpriseSlot name="team.agentPolicy" />
        {integrationsHere && (
          <Card title="Outside agents and integrations" icon={GroupOutlined} data-testid="team-agents">
            <Typography variant="body2">
              Each slate&apos;s owner chooses who may bring outside agents onto it: its editors, only the owner, or no one. They change it from the slate&apos;s <b>+ Invite agent</b>.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Agents and Google accounts are connected by each person, once, on Integrations. Connections shared by the whole {noun} are not available yet.
            </Typography>
            <LinkRow to="/integrations" testId="link-integrations" title="Integrations" detail="Your connected agents and Google account." />
          </Card>
        )}
        {/* Allow recipes for this team (enterprise code, where recipes are on; nothing elsewhere). */}
        <EnterpriseSlot name="team.recipes" />
        {/* Whether the agent may listen to this team's calls, and for how long transcripts are kept (enterprise code; nothing elsewhere). */}
        <EnterpriseSlot name="team.live" />
      </>
    )
  } else if (active === 'branding') {
    panel = (
      <>
        <SectionHeader id="branding" title="Branding" intro={adminChecked && !isTeamAdmin ? `How the ${noun}'s slates and presentations look.` : `How the ${noun}'s slates and presentations look: the style new slates start with, the ${noun}'s logos and the colors of presentation mode.`} />
        <React.Suspense fallback={<LinearProgress aria-label="Loading the brand kit" />}>
          <BrandKitEditor />
        </React.Suspense>
      </>
    )
  } else if (active === 'data') {
    panel = (
      <>
        <SectionHeader id="data" title="Data" intro={`Take everything the ${noun} owns with you.`} />
        <Box sx={card}><ExportEverything /></Box>
        {/* Every course of the team: who is assigned, started and finished, and their scores (enterprise code; nothing elsewhere). */}
        <EnterpriseSlot name="team.learningReport" />
      </>
    )
  } else if (active === 'activity') {
    panel = (
      <>
        <SectionHeader id="activity" title="Activity log" intro={`Who did what on the ${noun}'s slates, and when.`} />
        <Card>
          <LinkRow to="/team/audit" testId="link-team-audit" title="Open the activity log"
            detail={`Slates made, renamed, edited, shared, exported and deleted; ${people} joining and leaving; sign-ins; and every change an agent or a script made. Names and ids only, never what a note says. Export it as CSV or JSON, or pull it from the API with an audit:read token.`} />
        </Card>
      </>
    )
  } else if (active === 'danger') {
    panel = (
      <>
        <SectionHeader id="danger" title="Danger zone" intro="Changes here cannot be undone." />
        <DeleteTeam org={org} owner={owner} implications={implications} failed={implicationsFailed}
          onRetry={() => setImplicationsTry((n) => n + 1)} noun={noun} people={people} />
      </>
    )
  }

  return (
    <AppPage data-team-settings="" title={title} subtitle={intro || null}>
      <Box sx={wide ? { display: 'grid', gridTemplateColumns: '220px minmax(0, 1fr)', gap: 4 } : { minWidth: 0 }}>
        {holding ? <Box /> : nav}
        <Box sx={{ display: 'grid', gap: 2, alignContent: 'start', minWidth: 0 }} data-team-settings-panel={active || ''}
          role="region" aria-labelledby={active ? `team-settings-${active}` : undefined}>
          {holding ? <Typography variant="body2" color="text.secondary" data-team-settings-holding="">Opening…</Typography> : panel}
        </Box>
      </Box>
    </AppPage>
  )
}
