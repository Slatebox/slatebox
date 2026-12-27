import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { deviceSlates } from '../../api/client/offlineDevice'
import { signOutHere } from '../../api/client/signOut'
import { forgetWordsHere } from '../../api/common/clear-browser-storage.mjs'
import { forgetDrafts } from '../components/comment-drafts.mjs'
import { useNavigate, useParams } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Radio from '@mui/material/Radio'
import TextField from '@mui/material/TextField'
import { LMS_CLASS_ENDS } from '../classes/school-signin.mjs'
import Typography from '@mui/material/Typography'
import { STILL_HERE, createAskNobody, createHandOn, launchedHere, takeBefore } from './hand-on.mjs'

// The pages an LMS launch opens (server/lti): /lti/done trades the launch's one-time ticket for a
// session, /lti/pick/:launchId is the content picker (LTI Deep Linking) and /lti/class/:classId a
// teacher's LMS class with its class list. They run inside the LMS's frame or a new tab.

const failure = (err, fallback) => err?.reason || err?.message || fallback
const samePath = (next) => (typeof next === 'string' && /^\/(?![/\\])[^\s]*$/.test(next) ? next : '/')
/** Once this browser's own session has resumed, or ended. */
const settled = () => new Promise((resolve) => {
  if (!Meteor.loggingIn()) { resolve(); return }
  const timer = setInterval(() => { if (!Meteor.loggingIn()) { clearInterval(timer); resolve() } }, 50)
})
// someone else may go on at this computer: whoever is signed in goes as with a class card (hand-on.mjs)
const handOn = createHandOn({ here: () => Meteor.userId(), settled, signOutHere })
const SAVE_LIMIT_MS = 4000
const saveFirst = (id) => {
  let timer
  const save = async () => {
    if (Meteor.status().connected && (await deviceSlates.waitingFor(id)).length) await (await import('../../api/client/offlineCanvas')).sendAllKept()
  }
  return Promise.race([save().catch(() => {}), new Promise((resolve) => { timer = setTimeout(resolve, SAVE_LIMIT_MS) })]).finally(() => clearTimeout(timer))
}
const askNobody = createAskNobody({ here: () => Meteor.userId(), saveFirst, signOutHere, storage: () => window.localStorage })
/** Somebody new goes on: the words of whoever was here before the question go, and those with no name. */
const forgetBefore = () => {
  const store = (name) => { try { return window[name] } catch { return null } }
  forgetWordsHere({ local: store('localStorage'), session: store('sessionStorage'), userId: takeBefore(() => window.localStorage), everyone: true })
  forgetDrafts()
}
const page = { component: 'main', sx: { p: 3, maxWidth: 760, mx: 'auto' } }

/** /lti/done#ticket=…&v=…&next=… : finish the launch the server checked. */
export function LtiDone() {
  const navigate = useNavigate()
  const [failed, setFailed] = useState('')
  const [stays, setStays] = useState(false)
  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    const ticket = fragment.get('ticket')
    const verifier = fragment.get('v')
    const next = samePath(fragment.get('next'))
    // the ticket works once; keep it out of the history and of anything that reads the address
    window.history.replaceState(null, '', '/lti/done')
    if (!ticket || !verifier) { setFailed('This launch has no sign-in. Open Slatebox again from your LMS.'); return }
    const finish = () => Accounts.callLoginMethod({
      methodArguments: [{ ltiTicket: ticket, ltiVerifier: verifier }],
      userCallback: (error) => (error ? setFailed(failure(error, 'The launch expired. Open Slatebox again from your LMS.')) : navigate(next, { replace: true })),
    })
    // somebody else is signed in here: they go first. Only for a launch this browser made: a link alone signs nobody out.
    const who = launchedHere(document.cookie)
    if (who) handOn(who).then((goesOn) => { if (goesOn) finish(); else setStays(true) })
    else finish()
  }, [navigate])
  if (stays) return <Box {...page} data-lti-done="stays"><Alert severity="warning" sx={{ mb: 2 }}>{STILL_HERE}</Alert><Button variant="outlined" href="/">Back to Slatebox</Button></Box>
  if (failed) return <Box {...page}><Alert severity="warning" data-lti-done="failed">{failed}</Alert></Box>
  return <Box {...page}><Typography role="status">Opening Slatebox…</Typography></Box>
}

const askAgain = async (body) => {
  const response = await fetch('/lti/again', { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: { 'X-Slatebox-Login-Token': Accounts._storedLoginToken() || '' }, ...(body && { body: new URLSearchParams(body) }) }) // eslint-disable-line no-underscore-dangle
  const answer = await response.json()
  if (!response.ok) throw new Error(answer.error)
  return answer
}

/** /lti/rejoin : a launch that waits. Its account was set up again for its address (its person signs in to it once, then the LMS opens it), or its name is another's than before. */
export function LtiRejoin() {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    // the browser's own session first: whose it is decides what is asked
    let gone = false
    const begin = async () => {
      try {
        const found = await askAgain()
        // (whose name it is nobody knows yet: the question is nobody's page)
        if (found.named) await askNobody()
        if (!gone) setData(found)
      } catch (error) { if (!gone) setProblem(failure(error, 'Open it again from your LMS.')) }
    }
    settled().then(() => { if (!gone) begin() })
    return () => { gone = true }
  }, [])
  const answer = async (choice) => {
    setBusy(true)
    setProblem('')
    try {
      const out = await askAgain({ answer: choice })
      if (out.gone) { setData(out); return }
      if (data.named) forgetBefore()
      Accounts.callLoginMethod({
        methodArguments: [{ ltiTicket: out.ticket, ltiVerifier: out.verifier }],
        userCallback: (error) => (error ? setProblem(failure(error, 'The launch expired. Open Slatebox again from your LMS.')) : navigate(samePath(out.next), { replace: true })),
      })
    } catch (error) { setProblem(failure(error, 'That did not work. Try again.')) } finally { setBusy(false) }
  }
  // whoever is signed in goes first; a no keeps them here
  const signIn = () => handOn().then((goesOn) => { if (goesOn) navigate('/login?to=school') })
  const startNew = () => handOn().then((goesOn) => { if (goesOn) answer('new') })
  const choice = { minHeight: 48, flex: 1 }
  if (!data && !problem) return <Box {...page} data-lti-rejoin="loading"><Typography role="status">Opening Slatebox…</Typography></Box>
  if (data?.named) {
    return (
      <Box {...page} data-lti-rejoin="named">
        <Typography component="h1" variant="h4" sx={{ mb: 2 }}>Is this your first time here?</Typography>
        {problem && <Alert severity="warning" sx={{ mb: 2 }}>{problem}</Alert>}
        <Typography sx={{ mb: 2 }}>{data.school} sent another name than the last time it opened Slatebox for you.</Typography>
        <Typography sx={{ mb: 3 }}>
          If your name changed, ask whoever set up Slatebox in {data.school} to confirm it (Admin › Integration apps). Then open Slatebox from there again, and your slates are back.
        </Typography>
        <Button variant="outlined" disabled={busy} onClick={startNew} sx={{ minHeight: 48, width: { xs: '100%', sm: 'auto' } }} data-lti-new="">I&apos;m new: start with my own account</Button>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>From then on {data.school} opens the new account. Slates from before stay in the other one.</Typography>
      </Box>
    )
  }
  return (
    <Box {...page} data-lti-rejoin={!data ? 'loading' : data.gone ? 'gone' : data.signedIn ? 'join' : 'sign-in'}>
      <Typography component="h1" variant="h4" sx={{ mb: 2 }}>{data?.signedIn ? `Open this account from ${data.school}` : 'Sign in once more'}</Typography>
      {problem && <Alert severity="warning" sx={{ mb: 2 }}>{problem}</Alert>}
      {data?.gone && <Typography>This took too long. Open Slatebox again from your LMS.</Typography>}
      {data?.school && <>
        <Typography sx={{ mb: 3 }}>
          {data.signedIn
            ? `You are signed in to the account ${data.school} used to open. From now on ${data.school} can open it again.`
            : `The account ${data.school} used to open was set up again for its email address. Sign in to it with that address, and ${data.school} opens it again with all its slates.`}
          {data.other && ' You are signed in to a different account now.'}
          {data.earlier && ' You signed in to it here a while ago, so sign in once more.'}
        </Typography>
        <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
          {data.signedIn
            ? <Button variant="contained" disabled={busy} onClick={() => answer('join')} sx={choice} data-lti-join="">Open it from {data.school}</Button>
            : <Button variant="contained" disabled={busy} onClick={signIn} sx={choice} data-lti-sign-in="">Sign in to that account</Button>}
          <Button variant="outlined" disabled={busy} onClick={startNew} sx={choice} data-lti-new="">Start with a new account</Button>
        </Box>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>If you start with a new account, your earlier slates stay in the other account.</Typography>
      </>}
    </Box>
  )
}

// Posts the signed answer to the LMS from this page (the LMS checks it against Slatebox's keys).
function postToLms(url, jwt) {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = url
  const field = document.createElement('input')
  field.type = 'hidden'
  field.name = 'JWT'
  field.value = jwt
  form.appendChild(field)
  document.body.appendChild(form)
  form.submit()
}

const KIND_LABEL = { slate: 'Slate', presentation: 'Presentation', course: 'Course' }

/** /lti/pick/:launchId : a teacher picks what to add to the course. */
export function LtiPick() {
  const { launchId } = useParams()
  const [data, setData] = useState(null)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const timer = useRef(null)
  const load = async (query) => {
    try {
      setData(await Meteor.callAsync('ltiPicker.choices', { launchId, ...(query && { q: query }) }))
    } catch (err) {
      setProblem(failure(err, 'The content picker could not open.'))
    }
  }
  useEffect(() => { load('') }, [launchId])
  const search = (value) => {
    setQ(value)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => load(value.trim()), 300)
  }
  const key = (choice) => `${choice.kind}:${choice.id}`
  const toggle = (choice) => {
    const k = key(choice)
    if (!data.multiple) return setPicked([k])
    return setPicked(picked.includes(k) ? picked.filter((p) => p !== k) : [...picked, k])
  }
  const add = async () => {
    setBusy(true)
    setProblem('')
    try {
      const picks = picked.map((k) => { const [kind, id] = k.split(':'); return { kind, id } })
      const answer = await Meteor.callAsync('ltiPicker.respond', { launchId, picks })
      postToLms(answer.url, answer.jwt)
    } catch (err) {
      setProblem(failure(err, 'That could not be added.'))
      setBusy(false)
    }
  }
  if (!data) return <Box {...page}>{problem ? <Alert severity="warning">{problem}</Alert> : <Typography role="status">Opening the content picker…</Typography>}</Box>
  const Pick = data.multiple ? Checkbox : Radio
  return (
    <Box {...page} data-lti-pick="">
      <Typography variant="h5" sx={{ mb: 0.5 }}>Add from Slatebox</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {data.course ? `To ${data.course} in ${data.lms}.` : `To ${data.lms}.`} Students open it from the course.
      </Typography>
      <TextField size="small" fullWidth label="Find by name" value={q} onChange={(e) => search(e.target.value)} sx={{ mb: 1 }} />
      {!data.choices.length && (
        <Typography variant="body2" sx={{ my: 2 }}>
          {q ? 'Nothing matches.' : 'You have no slates yet. Make one in Slatebox, then add it here.'}
        </Typography>
      )}
      <Box sx={{ display: 'grid', maxHeight: 420, overflow: 'auto' }}>
        {data.choices.map((choice) => (
          <FormControlLabel key={key(choice)} data-lti-choice={key(choice)}
            control={<Pick checked={picked.includes(key(choice))} onChange={() => toggle(choice)} />}
            label={<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <span>{choice.title}</span>
              <Chip size="small" variant="outlined" label={KIND_LABEL[choice.kind] || choice.kind} />
              {choice.gradable && <Chip size="small" color="primary" variant="outlined" label="Graded" />}
            </Box>} />
        ))}
      </Box>
      <Box sx={{ mt: 2 }}>
        <Button variant="contained" onClick={add} disabled={busy || !picked.length} data-lti-add-picks="">
          {picked.length > 1 ? `Add ${picked.length} to the course` : 'Add to the course'}
        </Button>
      </Box>
      {problem && <Alert severity="warning" sx={{ mt: 2 }}>{problem}</Alert>}
    </Box>
  )
}

/** /lti/class/:classId : a teacher's LMS class and its class list. */
export function LtiClass() {
  const { classId } = useParams()
  const [data, setData] = useState(null)
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    Meteor.callAsync('ltiClasses.get', { classId }).then(setData, (err) => setProblem(failure(err, 'The class could not be read.')))
  }, [classId])
  const sync = async () => {
    setBusy(true)
    setProblem('')
    setNote('')
    try {
      const next = await Meteor.callAsync('ltiClasses.sync', { classId })
      setData(next)
      setNote(next.added || next.updated || next.removed
        ? `Class list brought in: ${next.added} added, ${next.updated} updated, ${next.removed} removed.`
        : 'The class list is up to date.')
    } catch (err) {
      setProblem(failure(err, 'The class list could not be brought in.'))
    } finally {
      setBusy(false)
    }
  }
  if (!data) return <Box {...page}>{problem ? <Alert severity="warning">{problem}</Alert> : <Typography role="status">Opening the class…</Typography>}</Box>
  return (
    <Box {...page} data-lti-class={data.classId}>
      <Typography variant="h5">{data.title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {data.lms ? `From ${data.lms}. ` : ''}{data.members ? `${data.members} ${data.members === 1 ? 'person' : 'people'} in the class list here.` : 'No class list here yet.'}
        {data.syncedAt ? ` Brought in ${new Date(data.syncedAt).toLocaleString()}.` : ''}
      </Typography>
      {!data.classroomReady && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Students can open Slatebox from your LMS once classroom mode is on for this Slatebox server. Until then, add slates to the course for yourself and other teachers.
        </Alert>
      )}
      {data.canReadList
        ? <Button variant="outlined" onClick={sync} disabled={busy} data-lti-sync="">Bring in the class list</Button>
        : <Typography variant="body2">Your LMS does not share this class&apos;s list with Slatebox. Your LMS administrator can allow it (Names and Role Provisioning).</Typography>}
      {note && <Alert severity="success" sx={{ mt: 2 }}>{note}</Alert>}
      {problem && <Alert severity="warning" sx={{ mt: 2 }}>{problem}</Alert>}
      {data.list.length > 0 && (
        <Box component="ul" sx={{ mt: 2, pl: 2 }} data-lti-class-list="">
          {data.list.map((person, i) => <li key={i}>{person.name}{person.role !== 'student' ? ' (teacher)' : ''}</li>)}
        </Box>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }} data-lti-class-ends="">{LMS_CLASS_ENDS}</Typography>
      <Box sx={{ mt: 3 }}><Button href="/">Open my slates</Button></Box>
    </Box>
  )
}
