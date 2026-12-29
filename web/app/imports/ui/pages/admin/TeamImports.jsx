// Admin tools › Import a team export: an administrator of this server uploads a team's export
// (from Team settings › Export your team, here or on another Slatebox server). It becomes a new
// hidden team; the report says what came across and what did not, and the administrator confirms
// it (the team goes live) or discards it (everything the import wrote is deleted).
import React from 'react'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { AccountActions, AccountNote, AccountPanel, AccountSection, COLUMN_WIDTH, FinePrint, SPACE } from '../../common/AccountLayout'
import { STAYS_BEHIND, resultsMoved } from '/imports/api/common/team-move-words.mjs'
import LeftOut, { ToFinish } from '../../common/LeftOut'
import { importLeftOut, leftOutLine, toFinish } from '/imports/api/common/import-left-out.mjs'
import { secretInputAttrs } from '/imports/ui/common/secretInput.mjs'

// The passphrase travels as base64url of its UTF-8 bytes: a header cannot carry text that is not
// ASCII, and a plain header loses white space at its ends (server/team-export/routes.mjs).
const base64url = (text) =>
  btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

const SECTION_NAMES = {
  team: 'Team',
  members: 'People',
  files: 'Files',
  slates: 'Slates',
  quizAnswers: 'Quizzes with their answers',
  results: 'Quiz results',
  versions: 'Versions',
  events: 'Event log entries (the log starts again here)',
  comments: 'Comments',
  presentations: 'Presentations',
  heldWords: 'Presentations with lines a board hides',
  presentationChats: 'Presentation conversations',
  links: 'Sharing settings',
  settings: 'Team settings',
  ai: 'AI settings',
  tokens: 'API tokens (to make again)',
  library: 'Library items',
}

const signedBy = (source) => {
  if (!source?.signer) return 'Not signed.'
  if (source.signerKnown) return 'Signed by this server.'
  return `Signed by another server (key ${source.signer.slice(0, 12)}…).`
}

function Report({ report, state }) {
  if (!report) return null
  const left = importLeftOut(report)
  const scores = resultsMoved(report)
  return (
    <Box data-testid="import-report" sx={{ display: 'grid', gap: SPACE.tight }}>
      <Typography variant="subtitle1">
        {report.team?.name} from {report.source?.instance || 'an unknown server'}
        {report.source?.exportedAt ? `, exported ${report.source.exportedAt}` : ''}
      </Typography>
      <FinePrint>{signedBy(report.source)}</FinePrint>
      {left && (
        <LeftOut left={left} report={report} open
          todo={state === 'pending' ? 'Discard this import, update this server and import the file again.' : 'Update this server and import the file again; it makes a new team.'}>
          <b>{leftOutLine(left, ["wasn't imported", "weren't imported"])}</b>
        </LeftOut>
      )}
      <ToFinish finish={toFinish(report)} />
      {scores && <Typography variant="body2" data-testid="import-results">{scores}</Typography>}
      <Box component="ul" sx={{ m: 0, pl: 3 }}>
        {Object.entries(report.sections || {}).map(([section, count]) => (
          <li key={section}>
            {SECTION_NAMES[section] || section}: {count.created} made{count.skipped ? `, ${count.skipped} not` : ''}
          </li>
        ))}
        <li>Links rewritten: {report.links?.rewritten ?? 0}</li>
        <li>Board rules switched off: {report.rulesSwitchedOff ?? 0}</li>
        {report.leftOut?.length > 0 && (
          <li>Fields this server does not take from a file, left out: {report.leftOut.map(({ name, count }) => `${name} (${count})`).join(', ')}</li>
        )}
      </Box>
      <Box data-testid="import-stays">
        <Typography variant="subtitle2" sx={{ mt: SPACE.tight }}>Still where the team came from (no file holds these)</Typography>
        <Box component="ul" sx={{ m: 0, pl: 3 }}>
          {STAYS_BEHIND.map((item) => <li key={item}>{item}</li>)}
        </Box>
      </Box>
      {report.people?.length > 0 && (
        <>
          <Typography variant="subtitle2" sx={{ mt: SPACE.tight }}>People (placeholders until they accept an invitation)</Typography>
          <Box component="ul" sx={{ m: 0, pl: 3 }}>
            {report.people.map((person) => (
              <li key={`${person.name}|${person.email}`}>
                {person.name || 'Unnamed'} {person.email ? `<${person.email}>` : ''}
                {person.email && person.emailVerified === false ? ' (address not verified by the source)' : ''} {person.owner ? '(owner)' : ''}{' '}
                {person.roles?.length ? `roles: ${person.roles.join(', ')}` : ''}
              </li>
            ))}
          </Box>
        </>
      )}
      {(report.ai?.imported?.length ?? 0) + (report.ai?.skipped?.length ?? 0) > 0 && (
        <>
          <Typography variant="subtitle2" sx={{ mt: SPACE.tight }}>AI connections (keys are never moved)</Typography>
          <Box component="ul" sx={{ m: 0, pl: 3 }}>
            {report.ai.imported.map((c) => (
              <li key={c.name}>{c.name}: imported{c.needsKey ? ', needs its key entered again' : ''}</li>
            ))}
            {report.ai.skipped.map((c) => (
              <li key={c.name}>{c.name}: not imported ({c.reason === 'not_public' ? 'not on a public address' : c.reason})</li>
            ))}
          </Box>
        </>
      )}
      {report.tokens?.length > 0 && (
        <>
          <Typography variant="subtitle2" sx={{ mt: SPACE.tight }}>API tokens to make again</Typography>
          <Box component="ul" sx={{ m: 0, pl: 3 }}>
            {report.tokens.map((token) => (
              <li key={`${token.person}|${token.name}|${token.scopes.join(',')}`}>{token.person}: {token.name} ({token.scopes.join(', ')})</li>
            ))}
          </Box>
        </>
      )}
    </Box>
  )
}

// one whose server stopped in the middle
const STATES = {
  running: 'stopped while the file was read',
  confirming: 'stopped on its way live. Confirm it again: it goes on from where it stopped',
}

const OUTCOMES = {
  sent: 'invitation sent',
  asked: 'asked to join: an account here already uses this address, and that person accepts signed in',
  needs_consent: 'not invited: an account here already uses this address, so that person has to agree to move',
  mail_disabled: 'not invited: this server cannot send email',
  already_invited: 'already invited',
  link: 'this server cannot send email, so send them this invitation yourself (it works once, for 14 days)',
}

function Invited({ invited, last, busy, onInvite }) {
  return (
    <Box data-testid="import-invited" sx={{ display: 'grid', gap: SPACE.tight }}>
      <Typography variant="subtitle2">Invitations</Typography>
      <Box component="ul" sx={{ m: 0, pl: 3 }}>
        <li>Sent: {invited.sent ?? 0}</li>
        {invited.mailDisabled > 0 && <li>Not sent, this server cannot send email: {invited.mailDisabled}</li>}
        {invited.asked?.length > 0 && <li>Asked to join (they already have an account here and accept signed in): {invited.asked.join(', ')}</li>}
        {invited.joined?.length > 0 && <li>Joined: {invited.joined.join(', ')}</li>}
        {invited.needsConsent?.length > 0 && <li>Already have an account here (they must agree to move): {invited.needsConsent.join(', ')}</li>}
      </Box>
      {invited.unverified?.length > 0 && (
        <>
          <FinePrint>
            The source had not verified these addresses, so they were not invited. Check each one with the team before
            you invite it: the invitation carries the role the export gave that person.
          </FinePrint>
          <Box component="ul" sx={{ m: 0, pl: 3 }}>
            {invited.unverified.map((email) => (
              <li key={email}>
                {email}{' '}
                <Button size="small" disabled={busy} onClick={() => onInvite(email)} data-testid="import-invite-unverified">
                  I checked it, invite
                </Button>
              </li>
            ))}
          </Box>
        </>
      )}
      {invited.turnedOff?.length > 0 && (
        <>
          <FinePrint>These people were turned off in the old team, so they were not invited. Their work is in their name.</FinePrint>
          <Box component="ul" sx={{ m: 0, pl: 3 }}>
            {invited.turnedOff.map((email) => (
              <li key={email}>
                {email}{' '}
                <Button size="small" disabled={busy} onClick={() => onInvite(email)} data-testid="import-invite-turned-off">
                  Invite
                </Button>
              </li>
            ))}
          </Box>
        </>
      )}
      {last && (
        <FinePrint data-testid="import-invite-outcome">
          {last.email}: {OUTCOMES[last.outcome] || last.outcome}
          {last.link && <Box component="span" data-testid="import-invite-link" sx={{ display: 'block', overflowWrap: 'anywhere', userSelect: 'all' }}>{last.link}</Box>}
        </FinePrint>
      )}
    </Box>
  )
}

export default function TeamImports() {
  const [file, setFile] = React.useState(null)
  const [passphrase, setPassphrase] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  useReleaseHold(busy || file || passphrase)
  const [error, setError] = React.useState(null)
  const [imports, setImports] = React.useState([])
  const [open, setOpen] = React.useState(null) // { importId, report }
  const [invite, setInvite] = React.useState(false)

  const refresh = React.useCallback(async () => {
    try {
      setImports((await Meteor.callAsync('teamImports.list', {})).imports)
    } catch (failure) {
      setError(failure.reason || failure.message)
    }
  }, [])
  React.useEffect(() => {
    refresh()
  }, [refresh])

  const upload = async () => {
    setBusy(true)
    setError(null)
    try {
      const start = await Meteor.callAsync('teamImports.start', {})
      const response = await fetch(new URL(start.uploadUrl).pathname, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', ...(passphrase && { 'slatebox-export-passphrase-base64': base64url(passphrase) }) },
        body: file,
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body?.error?.message || 'The import failed.')
      setOpen({ importId: body.importId, report: body.report, state: body.state })
      setFile(null)
      setPassphrase('')
      await refresh()
    } catch (failure) {
      setError(failure.reason || failure.message)
    } finally {
      setBusy(false)
    }
  }

  const view = async (importId) => {
    setError(null)
    try {
      const found = await Meteor.callAsync('teamImports.get', { importId })
      setOpen({ importId, report: found.report, state: found.state, stopped: found.stopped, invited: found.invited })
    } catch (failure) {
      setError(failure.reason || failure.message)
    }
  }

  const decide = async (importId, verb) => {
    setBusy(true)
    setError(null)
    try {
      const answer = await Meteor.callAsync(verb === 'confirm' ? 'teamImports.confirm' : 'teamImports.discard', verb === 'confirm' ? { importId, invite } : { importId })
      // A confirm with invitations stays open: it lists who was not invited and why.
      setOpen(verb === 'confirm' && invite ? { ...open, state: 'confirmed', stopped: false, invited: answer.invited } : null)
      await refresh()
    } catch (failure) {
      setError(failure.reason || failure.message)
    } finally {
      setBusy(false)
    }
  }

  // An address the source had not verified is invited only once the administrator has checked it.
  const inviteChecked = async (importId, email) => {
    setBusy(true)
    setError(null)
    try {
      const answer = await Meteor.callAsync('teamImports.invite', { importId, email })
      const found = await Meteor.callAsync('teamImports.get', { importId })
      setOpen((current) => (current?.importId === importId ? { ...current, invited: found.invited, lastInvite: answer } : current))
    } catch (failure) {
      setError(failure.reason || failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountPanel sx={{ maxWidth: COLUMN_WIDTH }}>
      <AccountSection title="Import a team export" data-testid="team-imports">
        <Typography>
          Upload a file from Team settings › Export your team. It becomes a new team that only administrators can
          see, with new addresses for everything. Confirm it to make the team live, or discard it.
        </Typography>
        <FinePrint>
          People arrive as placeholders who cannot sign in until invited, slates arrive private, board rules arrive
          switched off, and keys and tokens never move. Unconfirmed imports are discarded after 14 days.
        </FinePrint>
        <Box sx={{ display: 'grid', gap: SPACE.group, justifyItems: 'start', pt: SPACE.tight, width: '100%', maxWidth: 480 }}>
          <Button variant="outlined" component="label">
            {file ? file.name : 'Choose export file'}
            <input hidden type="file" accept=".sbxteam,.gz,application/octet-stream" data-testid="import-file" onChange={(event) => setFile(event.target.files?.[0] || null)} />
          </Button>
          <TextField
            type="password"
            label="Passphrase"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            inputProps={{ ...secretInputAttrs('import phrase'), 'data-testid': 'import-passphrase' }}
            sx={{ width: '100%' }}
          />
        </Box>
        <AccountActions>
          <Button variant="contained" disabled={!file || busy} onClick={upload} data-testid="import-start">
            {busy ? 'Importing…' : 'Import'}
          </Button>
        </AccountActions>
        {error && <Alert severity="error">{error}</Alert>}
        {open && (
          <AccountNote data-testid="import-open" sx={{ display: 'grid', gap: SPACE.text, mt: SPACE.tight }}>
            <Typography variant="h6" component="h3">
              Import {STATES[open.state] && open.stopped ? STATES[open.state] : open.state === 'pending' ? 'waiting for you' : open.state}
            </Typography>
            <Report report={open.report} state={open.state} />
            {open.invited && <Invited invited={open.invited} last={open.lastInvite} busy={busy} onInvite={(email) => inviteChecked(open.importId, email)} />}
            {(open.state === 'pending' || (open.state === 'confirming' && open.stopped)) && (
              <>
                <FormControlLabel control={<Checkbox checked={invite} onChange={(event) => setInvite(event.target.checked)} />} label="Invite the people by email" />
                <AccountActions sx={{ pt: 0 }}>
                  <Button variant="contained" disabled={busy} onClick={() => decide(open.importId, 'confirm')} data-testid="import-confirm">
                    {open.stopped ? 'Confirm again' : 'Confirm'}
                  </Button>
                  {!open.stopped && (
                    <Button variant="outlined" color="error" disabled={busy} onClick={() => decide(open.importId, 'discard')} data-testid="import-discard">
                      Discard
                    </Button>
                  )}
                </AccountActions>
              </>
            )}
          </AccountNote>
        )}
      </AccountSection>
      {imports.length > 0 && (
        <AccountSection title="Recent imports">
          <Box component="ul" sx={{ m: 0, pl: 3 }}>
            {imports.map((row) => (
              <li key={row.importId}>
                {row.teamName || 'Unnamed team'}: {row.stopped ? STATES[row.state] : row.state}
                {row.kind === 'move' ? ` (moved here by ${row.movedBy || 'its owner'}, no review needed)` : ''}
                {row.expiresAt ? ` (discarded ${row.expiresAt.slice(0, 10)} unless confirmed)` : ''}
                {row.failure ? ` (${row.failure.message})` : ''}{' '}
                {row.stopped && row.state === 'running' && !row.kind && <Button size="small" disabled={busy} onClick={() => decide(row.importId, 'discard')}>Discard</Button>}
                {(['pending', 'confirmed'].includes(row.state) || (row.stopped && row.state === 'confirming' && !row.kind)) && (
                  <Button size="small" onClick={() => view(row.importId)}>
                    Report
                  </Button>
                )}
              </li>
            ))}
          </Box>
        </AccountSection>
      )}
    </AccountPanel>
  )
}
