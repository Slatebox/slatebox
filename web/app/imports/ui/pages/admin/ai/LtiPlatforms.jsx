import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { plainInputAttrs } from '/imports/ui/common/secretInput.mjs'
import { callForTeam } from '/imports/ui/common/page-team'

// Admin › Integration apps › LMSs (LTI 1.3): the learning management systems that open Slatebox
// (Canvas, Moodle, Schoology, Blackboard Learn, D2L Brightspace, Sakai). An LMS that supports
// Dynamic Registration takes a one-time link made here; any other is entered by hand with the
// addresses it shows its administrator. Nothing here is secret: an LMS's addresses and ids, and
// Slatebox's own (its public key set). People only (ltiPlatforms.*, server/lti).
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.75rem' }
const failure = (err, fallback) => err?.reason || err?.message || fallback

const TOOL_ROWS = [
  ['loginUrl', 'Login (OIDC initiation) URL'],
  ['launchUrl', 'Launch (redirect) URL'],
  ['deepLinkUrl', 'Deep Linking URL'],
  ['jwksUrl', 'Public key set (JWKS) URL'],
  ['domain', 'Domain'],
]

const EMPTY = { name: '', issuer: '', clientId: '', deploymentIds: '', authLoginUrl: '', authTokenUrl: '', keysetUrl: '' }
const FORM_ROWS = [
  ['name', 'Name (for you)', 'Canvas at your school'],
  ['issuer', 'Issuer (platform id)', 'https://canvas.instructure.com'],
  ['clientId', 'Client id', ''],
  ['deploymentIds', 'Deployment ids (comma-separated; empty takes the first one used)', ''],
  ['authLoginUrl', 'Authorization (OIDC auth) URL', 'https://…/authorize_redirect'],
  ['authTokenUrl', 'Access token URL', 'https://…/token'],
  ['keysetUrl', 'Public key set (JWKS) URL', 'https://…/jwks'],
]

function CopyRow({ label, value }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      <Typography variant="body2" sx={{ minWidth: 220 }}>{label}</Typography>
      <Box component="code" sx={mono}>{value}</Box>
      <Button size="small" onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
    </Box>
  )
}

function ManualForm({ onSaved, onCancel }) {
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const save = async () => {
    setBusy(true)
    setProblem('')
    try {
      const deploymentIds = form.deploymentIds.split(',').map((s) => s.trim()).filter(Boolean)
      const input = { ...form, deploymentIds }
      if (!input.name.trim()) delete input.name
      await onSaved(await callForTeam('ltiPlatforms.save', input))
    } catch (err) {
      setProblem(failure(err, 'The LMS could not be saved.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, mt: 1.5, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }} data-lti-manual="">
      {FORM_ROWS.map(([key, label, placeholder]) => (
        <TextField key={key} size="small" label={label} placeholder={placeholder} value={form[key]}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          inputProps={{ spellCheck: false, ...plainInputAttrs(`lti ${key}`), 'data-lti-field': key }} />
      ))}
      <Box sx={{ gridColumn: '1 / -1', display: 'flex', gap: 1 }}>
        <Button variant="contained" size="small" onClick={save} disabled={busy}>Save</Button>
        <Button size="small" onClick={onCancel} disabled={busy}>Cancel</Button>
      </Box>
      {problem && <Alert severity="warning" sx={{ gridColumn: '1 / -1' }}>{problem}</Alert>}
    </Box>
  )
}

function PlatformRow({ platform, onChanged }) {
  const [removing, setRemoving] = useState(false)
  const [problem, setProblem] = useState('')
  const toggle = async () => {
    setProblem('')
    try {
      const { id, name, issuer, clientId, deploymentIds, authLoginUrl, authTokenUrl, keysetUrl } = platform
      onChanged(await callForTeam('ltiPlatforms.save', { id, name, issuer, clientId, deploymentIds, authLoginUrl, authTokenUrl, keysetUrl, enabled: !platform.enabled }))
    } catch (err) {
      setProblem(failure(err, 'That did not work.'))
    }
  }
  const remove = async () => {
    setProblem('')
    try {
      onChanged(await Meteor.callAsync('ltiPlatforms.remove', { platformId: platform.id }))
    } catch (err) {
      setProblem(failure(err, 'That did not work.'))
    }
    setRemoving(false)
  }
  return (
    <Box data-lti-platform={platform.id} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, mb: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle2" sx={{ flex: '1 1 160px' }}>{platform.name}</Typography>
        <Chip size="small" variant="outlined" label={platform.via === 'dynamic' ? 'Registered by the LMS' : 'Entered by hand'} />
        <Chip size="small" color={platform.enabled ? 'success' : 'default'} variant="outlined" label={platform.enabled ? 'On' : 'Off'} />
        <Button size="small" onClick={toggle}>{platform.enabled ? 'Turn off' : 'Turn on'}</Button>
        <Button size="small" color="error" onClick={() => setRemoving(true)}>Remove</Button>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Issuer <Box component="span" sx={mono}>{platform.issuer}</Box> · client id <Box component="span" sx={mono}>{platform.clientId}</Box>
        {platform.deploymentIds.length ? <> · deployments <Box component="span" sx={mono}>{platform.deploymentIds.join(', ')}</Box></> : ''}
        {platform.lastLaunchAt ? ` · last opened ${new Date(platform.lastLaunchAt).toLocaleString()}` : ' · not opened yet'}
      </Typography>
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
      {removing && (
        <Alert severity="warning" sx={{ mt: 1 }} data-lti-remove-confirm=""
          action={<><Button color="inherit" size="small" onClick={remove}>Remove</Button><Button color="inherit" size="small" onClick={() => setRemoving(false)}>Keep</Button></>}>
          Remove {platform.name}? Its launches stop at once, and its classes, class lists and grade links here are deleted. Accounts its people signed in with stay.
        </Alert>
      )}
    </Box>
  )
}

/** People an LMS sends under another name than before: the same person, or a new one. Nothing shows when nobody waits. */
function RenamedPeople() {
  const [asks, setAsks] = useState([])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const load = () => Meteor.callAsync('ltiPlatforms.names', {}).then((view) => setAsks(view.asks), (err) => setProblem(failure(err, 'The people who wait could not be read.')))
  useEffect(() => { load() }, [])
  const answer = async (one, same) => {
    if (!same && !window.confirm(`Is ${one.now} a new person? ${one.lms} no longer opens ${one.was}'s account.`)) return
    setBusy(true)
    setProblem('')
    try {
      setAsks((await Meteor.callAsync('ltiPlatforms.setPerson', { ask: one.ask, same })).asks)
    } catch (err) {
      setProblem(failure(err, 'That did not work.'))
      await load()
    }
    setBusy(false)
  }
  return (
    <>
      {asks.map((one) => (
        <Alert key={one.ask} severity="warning" sx={{ mb: 2, '& .MuiAlert-message': { flex: 1, minWidth: 0 } }} data-lti-renamed={one.ask}>
          <Typography variant="body2">{one.lms} opened Slatebox for {one.was} before, and now sends the name {one.now}. Are they the same person? Until you answer, {one.lms} doesn&apos;t open {one.was}&apos;s account.</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mt: 1.5 }}>
            <Box>
              <Button size="small" variant="contained" disabled={busy} onClick={() => answer(one, true)}>Same person, new name</Button>
              <Typography variant="body2" sx={{ mt: 0.5 }}>Opens the account again, with all its slates.</Typography>
            </Box>
            <Box>
              <Button size="small" variant="outlined" color="inherit" disabled={busy} onClick={() => answer(one, false)}>This is a new person</Button>
              <Typography variant="body2" sx={{ mt: 0.5 }}>{one.now} gets an account of their own. {one.was}&apos;s account and slates stay, but {one.lms} no longer opens them.</Typography>
            </Box>
          </Box>
        </Alert>
      ))}
      {problem && <Alert severity="warning" sx={{ mb: 2 }}>{problem}</Alert>}
    </>
  )
}

export default function LtiPlatforms() {
  const [view, setView] = useState(null)
  const [problem, setProblem] = useState('')
  const [link, setLink] = useState(null)
  const [adding, setAdding] = useState(false)
  const load = async () => {
    try {
      setView(await Meteor.callAsync('ltiPlatforms.get', {}))
    } catch (err) {
      setProblem(failure(err, 'The LMSs could not be read.'))
    }
  }
  useEffect(() => { load() }, [])
  const makeLink = async () => {
    setProblem('')
    try {
      setLink(await callForTeam('ltiPlatforms.makeLink', {}))
      await load()
    } catch (err) {
      setProblem(failure(err, 'The link could not be made.'))
    }
  }
  if (!view) return problem ? <Alert severity="warning" sx={{ mt: 3 }}>{problem}</Alert> : null
  return (
    <Box data-lti-platforms="" sx={{ mt: 4 }}>
      <Typography variant="h6" sx={{ mb: 0.5 }}>Learning management systems (LTI 1.3)</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Let Canvas, Moodle, Schoology, Blackboard Learn, D2L Brightspace or Sakai open Slatebox. Teachers add slates and
        presentations to a course, bring in the class list and get grades back. The LMS you register belongs to your current team.
      </Typography>
      {!view.available && <Alert severity="warning" sx={{ mb: 2 }}>{view.unavailableReason}</Alert>}
      {view.available && (
        <>
          {view.platforms.length > 0 && <RenamedPeople />}
          <Typography variant="subtitle2">If your LMS supports Dynamic Registration</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
            Make a one-time link and paste it into your LMS where it asks for a tool&apos;s registration URL. It works once, within 7 days.
          </Typography>
          {link
            ? <Box data-lti-link=""><CopyRow label="Registration link" value={link.url} /></Box>
            : <Button size="small" variant="outlined" onClick={makeLink} data-lti-make-link="">Make a registration link</Button>}
          <Typography variant="subtitle2" sx={{ mt: 2.5 }}>Otherwise, enter Slatebox in your LMS by hand</Typography>
          <Box sx={{ display: 'grid', gap: 0.5, my: 1 }}>
            {TOOL_ROWS.map(([key, label]) => <CopyRow key={key} label={label} value={view.tool[key]} />)}
          </Box>
          <Typography variant="body2" color="text.secondary">
            Then add the LMS here with the values it shows you. Allow the class list (Names and Role Provisioning) and grades
            (Assignment and Grade Services) for Slatebox in the LMS.
          </Typography>
          {adding
            ? <ManualForm onSaved={(next) => { setView(next); setAdding(false) }} onCancel={() => setAdding(false)} />
            : <Button size="small" sx={{ mt: 1 }} onClick={() => setAdding(true)} data-lti-add="">Add an LMS by hand</Button>}
          <Box sx={{ mt: 2 }}>
            {view.platforms.map((platform) => <PlatformRow key={platform.id} platform={platform} onChanged={setView} />)}
          </Box>
        </>
      )}
      {problem && <Alert severity="warning" sx={{ mt: 1 }}>{problem}</Alert>}
    </Box>
  )
}
