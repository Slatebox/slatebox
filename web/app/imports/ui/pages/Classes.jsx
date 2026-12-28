// /classes — Slatebox Classes (server/roster). A teacher's classes, each a project in their own
// team: add one from a picture of the roster, typed or pasted names, a OneRoster file or a school
// connection; students (first name and last initial), sign-in cards, the class code, group work.
// Whoever oversees a school roster sees it below: status, last run, Sync now, its students (and Delete for
// one of them), Export, Disconnect, the classroom policy and a note for IT. A student sees the classes they are in.
// The page calls classes.* and rosters.*, the actions an agent calls too.
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useReleaseHold } from '../../api/client/release-hold.mjs'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Link as RouterLink } from '../router'
import { CLOUD_HOST, CONTACT } from '../common/supportLinks.mjs'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import { signedInName } from '../classes/signed-in-name.mjs'
import { lazyInside } from '../common/guarded'
import { qrSvg } from '../../api/common/qr-svg.mjs'
import { presentationsLine, JOINING_NOTE, bothTookNote, deleteBothNote, saidNewNote, CARD_STOPPED_LINE, LINK_RENAMED, renumberedStaffNote, sameStaffNote, CONFIRM_GONE_QUESTION, DISCONNECT_QUESTION, REMOVE_STOPPED_QUESTION, WORK_GOES_FOR_ALL, classNameTyped, endClassAll, endClassLines, endedNote, endsElsewhereNote, removeFromClassQuestion, studentSlatesLine, deletingNote, missingNote, partialNote, unplacedNote, unsureNote, waitingNote, removeStoppedLabel, stoppedNote, SCHOOL_AGES, movedNote, schoolAgesNote, unattendedNote, cardsBeforeNote, goneNote, notPrintedNote, printQuestion, printOpenNote, PRINT_OPEN_RELOAD, heldSlatesNote, namesWaitLine, namesWaitNote, renumberedNote, sameStudentNote, madePrivateNote, PRINT_BLOCKED, PRINT_STOPPED, teachersFullNote, LINK_KEY, classLine, copyTargets, itNote, linkQuestion, mayUseCode, noCodeNote, ownAccountNote, rosterStudentLine, schoolLink } from '../classes/school-signin.mjs'
import { plainInputAttrs, secretInputAttrs } from '/imports/ui/common/secretInput.mjs'
import { slateReportsHere } from '../../api/common/slate-reports/offer.mjs'

// reports of slates in the classes they teach (server/slate-reports): nothing until the setting is on and one waits
const ClassReports = lazyInside(() => import('../components/report/ClassReports'))
ClassReports.what = 'Reported slates'
const ATTEST = 'My school has authorized using Slatebox for my class.'
const reasonOf = (error, fallback) => error?.reason || error?.message || fallback
const loginToken = () => Accounts._storedLoginToken() || ''
// A roster picture the agent did not read that trying again can help with: the server says so with retryAfter, or the
// call never reached it (a dropped connection, a timeout).
export const photoRetryable = (error) => Number.isFinite(error?.details?.retryAfter) || Number.isFinite(error?.retryAfter) ||
  error?.error === 'timeout' || /network|timed? ?out|disconnected/i.test(String(error?.message || ''))
const card = { border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 2, mb: 2 }
// a class card's actions: one line each; on a phone, no minimum width, so three fit on one row
const actionSx = { whiteSpace: 'nowrap', minWidth: { xs: 0, sm: 80 }, px: { xs: 0.75, sm: 1 } }

const toBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
  reader.onerror = () => reject(new Error('The file could not be read.'))
  reader.readAsDataURL(file)
})

function Qr({ text, size = 120 }) {
  const { size: n, path } = qrSvg(text)
  return <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label="QR code"><rect width={n} height={n} fill="#fff" /><path d={path} fill="#000" /></svg>
}

// A printable sheet of sign-in cards, one per student (no email needed).
/** The print window, opened on the click itself (a window opened after a server call is blocked); null when the browser blocks it. */
function openPrintWindow() {
  const win = window.open('', '_blank')
  if (!win) return null
  // plain text until the cards are written (printCards)
  win.document.title = 'Sign-in cards'
  if (win.document.body) {
    win.document.body.style.fontFamily = 'system-ui, sans-serif'
    win.document.body.textContent = 'Making the cards…'
  }
  return win
}

/** Writes the cards into the window opened for them and prints. True once the whole print is in the window. */
function printCards(win, { className, cards }) {
  if (!win || win.closed) return false
  win.document.open()
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const cell = (c) => {
    const { size, path } = qrSvg(c.link)
    return `<div class="c"><svg viewBox="0 0 ${size} ${size}" width="140" height="140"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}"/></svg><div class="n">${esc(c.name)}</div><div class="k">${esc(className)}</div></div>`
  }
  win.document.write(`<!doctype html><title>Sign-in cards</title><style>body{font-family:system-ui,sans-serif;margin:16px}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.c{border:1px dashed #999;border-radius:8px;padding:12px;text-align:center;break-inside:avoid}.n{font-size:20px;font-weight:600;margin-top:6px}.k{color:#555;font-size:12px}</style><p>Cut out each card. A student scans theirs to sign in. Printing again makes new cards, and then these stop working.</p><div class="g">${cards.map(cell).join('')}</div>`)
  win.document.close()
  win.focus()
  win.print()
  return true
}

/**
 * One print: the window first (on the click), then the cards. Nothing is replaced here: a print dialog closes the same
 * way printed or cancelled, so the class asks whether the cards printed (PrintQuestion), and only a yes replaces the old
 * ones (classes.cardsPrinted). Blocked or stopped half way, the new cards go and the person is told.
 */
async function printRun(ask, classId) {
  const win = openPrintWindow()
  if (!win) return { problem: PRINT_BLOCKED }
  let out
  try {
    out = await ask()
  } catch (error) {
    win.close()
    throw error
  }
  if (!out.cards.length) {
    win.close()
    return { out }
  }
  if (!printCards(win, out)) {
    // the window closed before the cards were in it: nothing printed, so its new cards go (if this fails, the class asks)
    if (out.printId) await Meteor.callAsync('classes.cardsPrinted', { classId, printId: out.printId, answer: 'no' }).catch(() => {})
    return { out, problem: PRINT_STOPPED }
  }
  return { out, win }
}

/**
 * Did a print of new cards come back? Asked on the class until it is answered, after a reload too; it takes focus only
 * straight after the print. Yes: the new cards work and the old ones stop. No: the old ones keep working.
 */
function PrintQuestion({ print, focus, onAnswer }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (focus) ref.current?.focus() }, [focus])
  const words = printQuestion(print)
  const answer = async (printed) => {
    setBusy(true)
    try {
      await onAnswer(printed)
    } finally {
      setBusy(false)
    }
  }
  const titleId = `print-question-${print.printId}`
  return (
    <Alert severity="info" role="status" ref={ref} tabIndex={-1} aria-labelledby={words.title ? titleId : undefined} sx={{ mt: 1, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }} data-print-question={print.printId}>
      {words.title && <Typography id={titleId} variant="body2" component="p" sx={{ fontWeight: 600, m: 0 }}>{words.title}</Typography>}
      {words.text && <Typography variant="body2" component="p" sx={{ m: 0 }}>{words.text}</Typography>}
      {words.gone && <Typography variant="body2" component="p" sx={{ m: 0, mt: words.title ? 1 : 0 }}>{words.gone}</Typography>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
        {words.yes ? (
          <>
            <Button size="small" color="inherit" variant="outlined" disabled={busy} onClick={() => answer(true)}>{words.yes}</Button>
            <Button size="small" color="inherit" disabled={busy} onClick={() => answer(false)}>{words.no}</Button>
          </>
        ) : <Button size="small" color="inherit" variant="outlined" disabled={busy} onClick={() => answer(false)}>Got it</Button>}
      </Box>
    </Alert>
  )
}

function AddClassDialog({ open, onClose, onMade }) {
  const [name, setName] = useState('')
  const [period, setPeriod] = useState('')
  const [ages, setAges] = useState('under13')
  const [attest, setAttest] = useState(false)
  const [text, setText] = useState('')
  const [people, setPeople] = useState([])
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  // the picture the last read failed on, kept for Try again (its words say whether trying again can help)
  const [retryPhoto, setRetryPhoto] = useState(null)

  const readPicture = async (file) => {
    if (!file) return
    setBusy('photo')
    setProblem('')
    setRetryPhoto(null)
    try {
      const draft = await Meteor.callAsync('classes.readPhoto', { data: await toBase64(file) })
      setPeople(draft.people || [])
      if (draft.className && !name) setName(draft.className)
      if (draft.period && !period) setPeriod(draft.period)
    } catch (error) {
      setProblem(reasonOf(error, 'The picture could not be read. Try a clearer one, or type the names.'))
      if (photoRetryable(error)) setRetryPhoto(file)
    } finally {
      setBusy('')
    }
  }
  const save = async () => {
    setBusy('save')
    setProblem('')
    try {
      const made = await Meteor.callAsync('classes.create', { name, period, people, namesText: text, ages, attest })
      onMade(made)
    } catch (error) {
      setProblem(reasonOf(error, 'The class could not be added.'))
    } finally {
      setBusy('')
    }
  }
  const update = (i, field, value) => setPeople(people.map((p, j) => (j === i ? { ...p, [field]: value } : p)))
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth data-classes-add="">
      <DialogTitle>Add a class</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
          <TextField label="Class name" value={name} onChange={(e) => setName(e.target.value)} fullWidth size="small" />
          <TextField label="Period" value={period} onChange={(e) => setPeriod(e.target.value)} size="small" sx={{ width: 120 }} />
        </Box>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>Students</Typography>
        <Button component="label" variant="outlined" size="small" sx={{ mt: 1 }} disabled={busy === 'photo'} data-classes-photo="">
          {busy === 'photo' ? 'Reading the picture…' : 'Take or upload a picture of your roster'}
          <input hidden type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => readPicture(e.target.files?.[0])} />
        </Button>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
          The agent reads the names once. The picture is not kept, and only first names and last initials are saved.
        </Typography>
        {people.map((p, i) => (
          <Box key={i} sx={{ display: 'flex', gap: 1, mt: 1 }}>
            <TextField size="small" label="First name" value={p.first} onChange={(e) => update(i, 'first', e.target.value)} />
            <TextField size="small" label="Last initial" value={p.last || ''} onChange={(e) => update(i, 'last', e.target.value.slice(0, 1))} sx={{ width: 110 }} />
            <Button size="small" onClick={() => setPeople(people.filter((_, j) => j !== i))}>Remove</Button>
          </Box>
        ))}
        <TextField label="Type or paste names, one a line" value={text} onChange={(e) => setText(e.target.value)} multiline minRows={3} fullWidth size="small" sx={{ mt: 2 }} />
        <Typography variant="subtitle2" sx={{ mt: 2 }}>How old are your students?</Typography>
        <RadioGroup row value={ages} onChange={(e) => setAges(e.target.value)}>
          <FormControlLabel value="under13" control={<Radio size="small" />} label="Under 13 (or not sure)" />
          <FormControlLabel value="13+" control={<Radio size="small" />} label="13 and over" />
        </RadioGroup>
        {ages === 'under13' && (
          <FormControlLabel control={<Checkbox checked={attest} onChange={(e) => setAttest(e.target.checked)} />} label={ATTEST} data-classes-attest="" />
        )}
        {ages === 'under13' && <Typography variant="caption" color="text.secondary" display="block">Students under 13 sign in with a printed card. Until your district connects, the strictest classroom settings apply.</Typography>}
        {problem && (
          <Alert severity="error" sx={{ mt: 2 }} data-classes-photo-problem=""
            action={retryPhoto ? <Button color="inherit" size="small" disabled={busy === 'photo'} onClick={() => readPicture(retryPhoto)} data-classes-photo-retry="">Try again</Button> : null}>
            {problem}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!name.trim() || busy === 'save' || (ages === 'under13' && !attest)}>Add the class</Button>
      </DialogActions>
    </Dialog>
  )
}

function ConnectSchoolDialog({ open, onClose, onDone }) {
  const [form, setForm] = useState({ baseUrl: '', clientId: '', clientSecret: '', tokenUrl: '', auth: 'oauth2' })
  const [scope, setScope] = useState('teacher')
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const [providers, setProviders] = useState([])
  useEffect(() => { if (open) Meteor.callAsync('classes.signInOptions').then((r) => setProviders(r.providers || []), () => {}) }, [open])
  const upload = async (file) => {
    if (!file) return
    setBusy('csv')
    setProblem('')
    try {
      const out = await Meteor.callAsync('rosters.importCsv', { data: await toBase64(file), scope })
      if (!out.ok) throw new Error(`The file could not be read (${out.error}).`)
      onDone()
    } catch (error) {
      setProblem(reasonOf(error, 'The file could not be read.'))
    } finally {
      setBusy('')
    }
  }
  const connect = async () => {
    setBusy('feed')
    setProblem('')
    try {
      const input = { baseUrl: form.baseUrl.trim(), clientId: form.clientId.trim(), clientSecret: form.clientSecret, auth: form.auth, ...(form.tokenUrl.trim() && { tokenUrl: form.tokenUrl.trim() }) }
      await Meteor.callAsync('rosters.connectOneRoster', input)
      onDone()
    } catch (error) {
      setProblem(reasonOf(error, 'The OneRoster server could not be reached.'))
    } finally {
      setBusy('')
    }
  }
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth data-classes-connect="">
      <DialogTitle>Connect your school</DialogTitle>
      <DialogContent>
        {providers.length > 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {providers.map((p) => (p === 'clever' ? 'Clever' : 'ClassLink')).join(' or ')}: ask your district to add Slatebox in its {providers.length > 1 ? 'portals' : 'portal'}. Your classes then appear here on their own.
          </Alert>
        )}
        <Typography variant="subtitle2">Upload a OneRoster file</Typography>
        <Typography variant="body2" color="text.secondary">A OneRoster CSV zip exported from your student information system. Parents, guardians and demographics are never read.</Typography>
        <RadioGroup row value={scope} onChange={(e) => setScope(e.target.value)}>
          <FormControlLabel value="teacher" control={<Radio size="small" />} label="My classes" />
          <FormControlLabel value="district" control={<Radio size="small" />} label="My whole school or district (verified school admins)" />
        </RadioGroup>
        <Button component="label" variant="outlined" size="small" disabled={busy === 'csv'}>
          {busy === 'csv' ? 'Reading the file…' : 'Choose the zip'}
          <input hidden type="file" accept=".zip,application/zip" onChange={(e) => upload(e.target.files?.[0])} />
        </Button>
        <Typography variant="subtitle2" sx={{ mt: 3 }}>Or connect a OneRoster feed (verified school admins)</Typography>
        <Typography variant="body2" color="text.secondary">PowerSchool, Infinite Campus, Skyward, Aeries, Ed-Fi or any OneRoster 1.1 or 1.2 server. Slatebox asks for the roster core only and syncs every day.</Typography>
        <TextField label="Server address (https://…)" value={form.baseUrl} onChange={set('baseUrl')} fullWidth size="small" sx={{ mt: 1 }} slotProps={{ htmlInput: plainInputAttrs('roster address') }} />
        <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
          <TextField label="Client ID" value={form.clientId} onChange={set('clientId')} fullWidth size="small" slotProps={{ htmlInput: plainInputAttrs('roster client id') }} />
          <TextField label="Client secret" type="password" value={form.clientSecret} onChange={set('clientSecret')} fullWidth size="small" slotProps={{ htmlInput: secretInputAttrs('roster client secret') }} />
        </Box>
        <TextField label="Token address (if your server gave one)" value={form.tokenUrl} onChange={set('tokenUrl')} fullWidth size="small" sx={{ mt: 1 }} slotProps={{ htmlInput: plainInputAttrs('roster token address') }} />
        <FormControlLabel control={<Switch size="small" checked={form.auth === 'oauth1'} onChange={(e) => setForm({ ...form, auth: e.target.checked ? 'oauth1' : 'oauth2' })} />} label="My server uses OAuth 1.0a (older Aeries)" />
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" onClick={connect} disabled={busy === 'feed' || !form.baseUrl || !form.clientId || !form.clientSecret}>{busy === 'feed' ? 'Connecting…' : 'Connect'}</Button>
      </DialogActions>
    </Dialog>
  )
}

// Copy forward: the teacher's slates in this class (not students' work) into another class of theirs, usually
// this term's (classes.copyForward). Only offered when there is a class to copy into.
/** Ending a class: what ends is the server's count at this moment, its name is typed, and a count that changed meanwhile is shown first. */
function EndClassDialog({ cls, onClose, onDone }) {
  const [said, setSaid] = useState(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const read = useCallback(async () => {
    try {
      setSaid(await Meteor.callAsync('classes.ending', { classId: cls.classId }))
    } catch (error) {
      setSaid(null)
      setProblem(reasonOf(error, 'What ends with this class could not be read. Nothing has ended.'))
    }
  }, [cls.classId])
  useEffect(() => { read() }, [read])
  const ready = Boolean(said) && !busy && classNameTyped(typed, said.name)
  const end = async (event) => {
    event.preventDefault()
    if (!ready) return
    setBusy(true)
    setProblem('')
    try {
      await Meteor.callAsync('classes.end', { classId: cls.classId, name: typed, key: said.key })
      onDone()
    } catch (error) {
      setProblem(reasonOf(error, 'That did not work.'))
      setTyped('')
      await read()
      setBusy(false)
    }
  }
  const lines = said && endClassLines(said)
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="end-class-title" PaperProps={{ component: 'form', onSubmit: end, noValidate: true }}>
      <DialogTitle id="end-class-title">End {cls.name}?</DialogTitle>
      <DialogContent data-end-class={cls.classId}>
        {problem && <Alert severity="warning" sx={{ mb: 2 }}>{problem}</Alert>}
        {!said && !problem && <CircularProgress size={20} />}
        {lines && [lines.now, lines.links, lines.shared, lines.later, lines.own, lines.course, lines.steps, lines.others, lines.slates, lines.presentations, lines.last].filter(Boolean).map((line) => <Typography key={line} variant="body2" sx={{ mb: 1 }}>{line}</Typography>)}
        {said && endClassAll(said).map((list) => <ShowAll key={list.what} {...list} />)}
        {said && <TextField label="Type the class's name to end it" helperText={said.name} value={typed} onChange={(e) => setTyped(e.target.value)} fullWidth size="small" sx={{ mt: 1 }} disabled={busy} inputProps={plainInputAttrs} />}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Keep the class</Button>
        <Button type="submit" color="error" variant="contained" disabled={!ready}>{busy ? 'Ending…' : 'End class'}</Button>
      </DialogActions>
    </Dialog>
  )
}

/** Every name of a list the window said only the first of. */
function ShowAll({ what, names }) {
  const [open, setOpen] = useState(false)
  return (
    <Box sx={{ mb: 1 }} data-show-all={what}>
      <Button size="small" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? `Show fewer ${what}` : `Show all ${names.length} ${what}`}</Button>
      {open && <Box component="ul" sx={{ m: 0, pl: 3, maxHeight: 200, overflow: 'auto', typography: 'body2', overflowWrap: 'anywhere' }} tabIndex={0} aria-label={`All ${names.length} ${what}`}>{names.map((name, i) => <li key={i}>{name}</li>)}</Box>}
    </Box>
  )
}

function CopyForwardDialog({ cls, targets, onClose, onDone }) {
  const [to, setTo] = useState(targets[0]?.classId || '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const copy = async () => {
    setBusy(true)
    setProblem('')
    try {
      onDone(await Meteor.callAsync('classes.copyForward', { fromClassId: cls.classId, toClassId: to }), targets.find((t) => t.classId === to))
    } catch (error) {
      setProblem(reasonOf(error, 'The class could not be copied.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Copy {cls.name} forward</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 1 }}>Your slates and folders in this class are copied into the class you pick. Students&apos; work stays here, and this class stays as it is.</Typography>
        <RadioGroup value={to} onChange={(e) => setTo(e.target.value)}>
          {targets.map((t) => <FormControlLabel key={t.classId} value={t.classId} control={<Radio size="small" />} label={[t.name, t.term?.title].filter(Boolean).join(' · ')} />)}
        </RadioGroup>
        {problem && <Alert severity="error" sx={{ mt: 1 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" onClick={copy} disabled={busy || !to}>{busy ? 'Copying…' : 'Copy'}</Button>
      </DialogActions>
    </Dialog>
  )
}

/** A student whose school id was another student's before: whether they are the same one. where: the class, off its own card. */
function SameStudent({ now, was, studentId, where = '', busy = false, onAnswer }) {
  const mark = { 'data-same-student': studentId }
  return <SamePerson note={sameStudentNote({ now, was })} labels={['Same student', 'New student']} mark={mark} where={where} busy={busy} onAnswer={onAnswer} />
}
/** Who a school id is now, as a question with two answers, each saying what it does. In place of the first: where to ask, when it is about the reader. */
function SamePerson({ note, labels, mark, where = '', busy = false, onAnswer }) {
  const answers = [
    note.same && [labels[0], note.same, 'contained', () => onAnswer(true)],
    [labels[1], note.fresh, 'outlined', () => { if (window.confirm(note.sure)) onAnswer(false) }],
  ].filter(Boolean)
  return (
    <Alert severity="warning" sx={{ mt: 1, '& .MuiAlert-message': { flex: 1, minWidth: 0 } }} {...mark}>
      {where && <Typography variant="subtitle2" component="p" sx={{ m: 0 }}>{where}</Typography>}
      <Typography variant="body2">{note.text}</Typography>
      {note.contact && <Link href={CONTACT} target="_blank" rel="noopener noreferrer" variant="body2">{note.contact}</Link>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mt: 1.5 }}>
        {answers.map(([label, says, variant, answer]) => (
          <Box key={label}>
            <Button size="small" color={variant === 'contained' ? 'primary' : 'inherit'} variant={variant} disabled={busy} onClick={answer}>{label}</Button>
            <Typography variant="body2" sx={{ mt: 0.5 }}>{says}</Typography>
          </Box>
        ))}
      </Box>
    </Alert>
  )
}

/** A student, or many, said to be new: a quiet line while it can be taken back, and the question before it is. */
function SaidNew({ group, id, where = '', busy = false, onAnswer }) {
  const [asking, setAsking] = useState(false)
  const note = saidNewNote(group)
  const titleId = `said-new-${id}`
  return (
    <Alert severity="info" sx={{ mt: 1, '& .MuiAlert-message': { flex: 1, minWidth: 0 } }} data-said-new={id}>
      {where && <Typography variant="subtitle2" component="p" sx={{ m: 0 }}>{where}</Typography>}
      <Typography variant="body2">{note.text}</Typography>
      <Button size="small" color="inherit" variant="outlined" sx={{ mt: 1 }} disabled={busy} onClick={() => setAsking(true)}>{note.action}</Button>
      <Dialog open={asking} onClose={() => setAsking(false)} fullWidth maxWidth="xs" aria-labelledby={titleId}>
        <DialogTitle id={titleId}>{note.title}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{note.sure}</Typography>
          {note.names.length > 0 && <Box component="ul" tabIndex={0} aria-label="Students" sx={{ my: 1, pl: 2.5, maxHeight: 240, overflow: 'auto' }}>{note.names.map((line, i) => <li key={`${i}-${line}`}>{line}</li>)}</Box>}
        </DialogContent>
        <DialogActions>
          <Button autoFocus onClick={() => setAsking(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => { setAsking(false); onAnswer() }}>{note.action}</Button>
        </DialogActions>
      </Dialog>
    </Alert>
  )
}

function ClassCard({ cls, classes = [], onChanged }) {
  const [open, setOpen] = useState(false)
  const [copying, setCopying] = useState(false)
  const [ending, setEnding] = useState(false)
  const [copied, setCopied] = useState(null)
  const [detail, setDetail] = useState(null)
  const [shown, setShown] = useState(null)
  const [note, setNote] = useState('')
  const [problem, setProblem] = useState('')
  const load = useCallback(async () => {
    try {
      setDetail(await Meteor.callAsync('classes.get', { classId: cls.classId }))
    } catch (error) {
      setProblem(reasonOf(error, 'The class could not be read.'))
    }
  }, [cls.classId])
  useEffect(() => { if (open) load() }, [open, load])
  const [asked, setAsked] = useState(null)
  // a print refused because the last one is unanswered: which print (the class read again shows its question)
  const [refused, setRefused] = useState(null)
  const run = async (fn) => {
    setProblem('')
    setRefused(null)
    let refusal = null
    try {
      await fn()
    } catch (error) {
      if (error?.error === 'print_open') {
        refusal = { printId: error.details?.details?.printId || error.details?.printId || '' }
        setAsked(refusal.printId || null)
      } else setProblem(reasonOf(error, 'That did not work.'))
    }
    // read the class again either way: a print refused or stopped may have a question to show (another tab's print,
    // or a "no" that did not reach the server). The refusal shows once it is read, so its words match what is on screen
    if (open) await load()
    await onChanged()
    if (refusal) setRefused(refusal)
  }
  // the print just made, whose question takes focus; each print's window, closed on "No" so nobody prints dead cards
  const [answered, setAnswered] = useState('')
  const windows = useRef(new Map())
  const print = async (args = {}) => {
    setAnswered('')
    const { out, win, problem: stopped } = await printRun(() => Meteor.callAsync('classes.cards', { classId: cls.classId, answerFirst: true, ...args }), cls.classId)
    if (out && !args.studentId) setNote([ownAccountNote(out.skipped), namesWaitNote(out.waits)].filter(Boolean).join(' '))
    if (stopped) throw new Error(stopped)
    if (out?.asks) {
      windows.current.set(out.printId, win)
      setAsked(out.printId)
    }
  }
  const answerPrint = (printId, printed) => run(async () => {
    if (printed) {
      const back = await Meteor.callAsync('classes.cardsPrinted', { classId: cls.classId, printId })
      setAnswered(back.gone?.length ? goneNote(back.gone) : '')
    } else {
      const back = await Meteor.callAsync('classes.cardsPrinted', { classId: cls.classId, printId, answer: 'no' })
      const win = windows.current.get(printId)
      if (win && !win.closed) win.close()
      setAnswered(back.dropped ? notPrintedNote(back.dropped) : '')
    }
    windows.current.delete(printId)
    setAsked(null)
    setRefused(null)
  })
  // one print at a time: the one before is answered first
  const asking = (cls.openPrints || []).some((p) => p.waiting.length > 0)
  const teacher = cls.role !== 'student'
  const targets = copyTargets(classes, cls)
  return (
    <Box sx={card} data-class={cls.classId}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" sx={{ flex: '1 1 200px', fontWeight: 600 }}>{cls.name}</Typography>
        {cls.sourceLabel && <Chip size="small" label={cls.sourceLabel} />}
        {cls.role === 'coteacher' && <Chip size="small" variant="outlined" label="Co-teacher" />}
        {cls.lastTerm && <Chip size="small" variant="outlined" label="Last term" />}
        {/* on a phone the actions take their own row, spread evenly, each on one line */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'nowrap', ml: 'auto', flex: { xs: '1 1 100%', sm: '0 0 auto' }, justifyContent: { xs: 'space-between', sm: 'flex-end' } }} data-class-actions="">
          {cls.projectId && <Button size="small" sx={actionSx} component={RouterLink} to={`/projects/${cls.projectId}`}>Open</Button>}
          {targets.length > 0 && <Button size="small" sx={actionSx} onClick={() => setCopying(true)}>Copy forward</Button>}
          {teacher && !cls.ended && <Button size="small" sx={actionSx} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Students'}</Button>}
        </Box>
      </Box>
      {cls.role === 'teacher' && cls.cardsBefore > 0 && (
        <Alert severity="info" sx={{ mt: 1 }} data-cards-before="">
          {cardsBeforeNote(cls.cardsBefore)}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
            <Button size="small" color="inherit" variant="outlined" disabled={asking} onClick={() => run(() => print({ before: true }))}>{cls.cardsBefore === 1 ? 'Print a new card' : 'Print new cards'}</Button>
            <Button size="small" color="inherit" onClick={() => run(() => Meteor.callAsync('classes.cardsSafe', { classId: cls.classId }))}>{cls.cardsBefore === 1 ? 'Keep the old card' : 'Keep the old cards'}</Button>
          </Box>
        </Alert>
      )}
      {cls.namesWait > 0 && <Alert severity="warning" sx={{ mt: 1 }} data-names-wait="">{namesWaitLine(cls.namesWait)}</Alert>}
      {(cls.students || []).filter((s) => s.wasNamed).map((s) => (
        <SameStudent key={s.studentId} now={s.name} was={s.wasNamed} studentId={s.studentId} onAnswer={(same) => run(() => Meteor.callAsync('classes.sameStudent', cls.classId, s.studentId, same))} />
      ))}
      {(cls.students || []).filter((s) => s.joining).map((s) => <Alert key={`joining ${s.studentId}`} severity="info" sx={{ mt: 1 }} data-joining={s.studentId}>{JOINING_NOTE(s.name)}</Alert>)}
      {(cls.students || []).filter((s) => s.saidNew).map((s) => (
        <SaidNew key={`new ${s.studentId}`} id={s.studentId} group={{ on: s.saidNew.on, people: [{ now: s.name, was: s.saidNew.was }] }} onAnswer={() => run(() => Meteor.callAsync('classes.sameAfterAll', cls.classId, s.studentId))} />
      ))}
      {(cls.students || []).filter((s) => s.bothTook).map((s) => <Alert key={`both ${s.studentId}`} severity="info" sx={{ mt: 1 }} data-both-took={s.studentId}>{bothTookNote(s.name, s.bothTook)}</Alert>)}
      {(cls.openPrints || []).map((p) => <PrintQuestion key={p.printId} print={p} focus={asked === p.printId} onAnswer={(printed) => answerPrint(p.printId, printed)} />)}
      {answered && <Alert severity="info" sx={{ mt: 1 }} onClose={() => setAnswered('')} data-print-answered="">{answered}</Alert>}
      {cls.role === 'teacher' && (cls.heldSlates > 0 || cls.madePrivate > 0) && (
        <Alert severity="info" sx={{ mt: 1 }} data-class-from-before="">
          {cls.heldSlates > 0 && <Typography variant="body2" component="p" sx={{ m: 0 }} data-class-held-slates="">{heldSlatesNote(cls.heldSlates)}</Typography>}
          {cls.madePrivate > 0 && <Typography variant="body2" component="p" sx={{ m: 0, mt: cls.heldSlates > 0 ? 1 : 0 }} data-class-made-private="">{madePrivateNote(cls.madePrivate)}</Typography>}
        </Alert>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }} data-class-line="">{classLine(cls)}</Typography>
      {cls.lastTerm && teacher && <Typography variant="body2" color="text.secondary" data-class-archive="">This class is from a past term and is read-only.{targets.length ? ' Copy it forward to keep using your slates.' : ' Add this term\'s class, then copy this one forward to keep using your slates.'}</Typography>}
      {copied && <Alert severity="success" sx={{ mt: 1 }} onClose={() => setCopied(null)}>Copied {copied.copied} {copied.copied === 1 ? 'slate' : 'slates'} into {copied.name}.</Alert>}
      {copying && <CopyForwardDialog cls={cls} targets={targets} onClose={() => setCopying(false)} onDone={(out, target) => { setCopying(false); setCopied({ copied: out.copied, name: target?.name || 'the class' }); onChanged() }} />}
      {cls.ended && teacher && <Typography variant="body2" color="text.secondary" data-class-ended="">{endedNote(cls.ended)}</Typography>}
      {ending && <EndClassDialog cls={cls} onClose={() => setEnding(false)} onDone={() => { setEnding(false); setOpen(false); onChanged() }} />}
      {open && detail && !cls.ended && (
        <Box sx={{ mt: 1.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Button size="small" variant="outlined" disabled={asking} onClick={() => run(() => print())}>Print sign-in cards</Button>
            {mayUseCode(detail.ageBand) && <Button size="small" variant="outlined" onClick={() => run(async () => setShown(await Meteor.callAsync('classes.rotateCode', { classId: cls.classId })))}>{detail.hasCode ? 'New class code' : 'Make a class code'}</Button>}
            <FormControlLabel sx={{ mx: 0 }} control={<Switch size="small" checked={detail.groupWork} onChange={(e) => run(() => Meteor.callAsync('classes.setGroupWork', { classId: cls.classId, on: e.target.checked }))} />} label="Group work (classmates see each other's first name)" />
          </Box>
          {!mayUseCode(detail.ageBand) && <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-class-no-code="">{noCodeNote(detail)}</Typography>}
          {shown && mayUseCode(detail.ageBand) && (
            <Alert severity="info" icon={false} sx={{ mb: 1 }}>
              <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                <Qr text={shown.link} />
                <Box>
                  <Typography variant="h5" sx={{ fontFamily: 'monospace' }}>{shown.code}</Typography>
                  <Typography variant="body2">Students open the link or scan the code, then pick their name. Copy it now: it is not shown again.</Typography>
                  <Typography variant="caption" sx={{ wordBreak: 'break-all' }}>{shown.link}</Typography>
                </Box>
              </Box>
            </Alert>
          )}
          {note && <Alert severity="info" sx={{ mb: 1 }} onClose={() => setNote('')}>{note}</Alert>}
          {detail.students.map((s) => (
            <Box key={s.studentId} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2">{s.name}</Typography>
                {s.cardStopped && <Typography variant="caption" component="p" color="text.secondary" sx={{ m: 0 }} data-card-stopped={s.studentId}>{CARD_STOPPED_LINE}</Typography>}
              </Box>
              <Typography variant="caption" color="text.secondary">{s.ownAccount ? 'Has their own account' : s.joined ? 'Joined' : 'Not joined yet'}</Typography>
              {!s.ownAccount && <Button size="small" disabled={asking} onClick={() => run(() => print({ studentId: s.studentId }))}>Card</Button>}
              {detail.source === 'manual' && <Button size="small" color="error" onClick={() => { if (window.confirm(removeFromClassQuestion(s.name, s))) run(() => Meteor.callAsync('classes.removeStudent', { classId: cls.classId, studentId: s.studentId })) }}>Remove</Button>}
            </Box>
          ))}
          {detail.source === 'manual' && <AddNames classId={cls.classId} onAdded={() => run(async () => {})} />}
          {detail.source === 'manual' && cls.role === 'teacher' && <Button size="small" color="error" sx={{ mt: 1.5 }} onClick={() => setEnding(true)} data-end-class-open="">End this class…</Button>}
          {detail.source !== 'manual' && cls.role === 'teacher' && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }} data-class-ends-elsewhere="">{endsElsewhereNote(cls.sourceLabel)}</Typography>}
        </Box>
      )}
      {problem && <Alert severity="error" sx={{ mt: 1 }}>{problem}</Alert>}
      {refused && (
        <Alert severity="warning" sx={{ mt: 1 }} data-print-open="">
          {(cls.openPrints || []).some((p) => p.waiting.length > 0 && (!refused.printId || p.printId === refused.printId)) ? printOpenNote('above') : PRINT_OPEN_RELOAD}
        </Alert>
      )}
    </Box>
  )
}

function AddNames({ classId, onAdded }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const add = async () => {
    try {
      await Meteor.callAsync('classes.addStudents', { classId, namesText: text })
      setText('')
      onAdded()
    } catch (error) {
      setProblem(reasonOf(error, 'The names could not be added.'))
    }
  }
  return (
    <Box sx={{ display: 'flex', gap: 1, mt: 1, alignItems: 'flex-start' }}>
      <TextField size="small" multiline placeholder="Add students, one a line" value={text} onChange={(e) => setText(e.target.value)} sx={{ flex: 1 }} />
      <Button size="small" variant="outlined" onClick={add} disabled={!text.trim()}>Add</Button>
      {problem && <Typography variant="caption" color="error">{problem}</Typography>}
    </Box>
  )
}

// The roster's students, found by name, for whoever oversees it: a student is deleted for good here, one at a time.
function RosterStudents({ connectionId }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState(null)
  const [asking, setAsking] = useState(null)
  const [done, setDone] = useState('')
  const [problem, setProblem] = useState('')
  const [reads, setReads] = useState(0)
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      Meteor.callAsync('rosters.students', { connectionId, ...(q.trim() && { q: q.trim() }) }).then(
        (out) => { if (current) { setFound(out); setProblem('') } },
        (error) => { if (current) setProblem(reasonOf(error, 'The students could not be read. Try again.')) },
      )
    }, q ? 250 : 0)
    return () => { current = false; clearTimeout(timer) }
  }, [connectionId, q, reads])
  return (
    <Box sx={{ mt: 2 }} data-roster-students="">
      <TextField size="small" fullWidth label="Find a student" value={q} onChange={(e) => setQ(e.target.value)} slotProps={{ htmlInput: { maxLength: 80 } }} />
      {done && <Alert severity="success" sx={{ mt: 1 }} onClose={() => setDone('')}>{done}</Alert>}
      {problem && <Alert severity="error" sx={{ mt: 1 }}>{problem}</Alert>}
      {!found && !problem && <CircularProgress size={20} sx={{ mt: 1 }} />}
      {found && (
        <Box sx={{ mt: 1 }}>
          {found.students.map((s) => (
            <Box key={s.studentId} sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 0.5, borderTop: '1px solid', borderColor: 'divider' }} data-roster-student={s.studentId}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2">{s.name}</Typography>
                <Typography variant="caption" color="text.secondary" component="div">{rosterStudentLine(s)}</Typography>
              </Box>
              <Button size="small" color="error" aria-label={`Delete ${s.name}`} onClick={() => { setDone(''); setAsking(s) }}>Delete</Button>
            </Box>
          ))}
          <Typography variant="caption" color="text.secondary" component="p" sx={{ m: 0, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
            {found.total === 0 ? (q.trim() ? 'No student has that name.' : 'No students yet.') : found.total > found.students.length ? `The first ${found.students.length} of ${found.total} students. Type a name to find one.` : `${found.total} ${found.total === 1 ? 'student' : 'students'}`}
          </Typography>
        </Box>
      )}
      {asking && (
        <DeleteStudentDialog connectionId={connectionId} student={asking} onClose={() => setAsking(null)}
          onDeleted={(already) => { setDone(already ? `${asking.name} was already deleted.` : `${asking.name} was deleted.`); setAsking(null); setReads((n) => n + 1) }} />
      )}
    </Box>
  )
}

function DeleteStudentDialog({ connectionId, student, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const remove = async () => {
    setBusy(true)
    setProblem('')
    try {
      const out = await Meteor.callAsync('rosters.deleteStudent', { connectionId, studentId: student.studentId })
      onDeleted(out?.alreadyDeleted === true)
    } catch (error) {
      setProblem(reasonOf(error, 'The student could not be deleted.'))
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm" data-roster-delete="">
      <DialogTitle>Delete {student.name}?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>{rosterStudentLine(student)}</Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>{student.accounts > 1 ? deleteBothNote(student) : <>{student.name} loses access now, and their Slatebox class account, slates and answers are deleted, and so are the certificates and badges they earned. This can&apos;t be undone.</>}</Typography>
        <Typography variant="body2" sx={{ mb: 1 }} data-roster-delete-slates="">{studentSlatesLine(student.name, student.slates)}</Typography>
        {student.presentations && <Typography variant="body2" sx={{ mb: 1 }} data-roster-delete-presentations="">{presentationsLine(student.presentations, 'their slates')}</Typography>}
        {student.presentations && endClassAll(student).map((list) => <ShowAll key={list.what} {...list} />)}
        {student.mayMove && <Typography variant="body2" sx={{ mb: 1 }} data-roster-delete-move="">Before you delete, they can move their certificates to a personal account from My learning, on Projects.</Typography>}
        <Typography variant="body2">The next sync does not add them again, even if your roster still lists them.</Typography>
        {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" color="error" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Delete student'}</Button>
      </DialogActions>
    </Dialog>
  )
}

/** What Disconnect asks first: with certificate moves on, that students can't move theirs once they lose access. */
export function disconnectWords(row) {
  return row?.policy?.certificateMoves === true ? `${DISCONNECT_QUESTION} Students can't move their certificates once they lose access. Tell them before you disconnect.` : DISCONNECT_QUESTION
}

// A small switch and a small text button draw inside their own padding (4 and 5 px): moved left by it, they line up with the
// card's text and outlined buttons, with the row's gap alone between them.
const rosterSwitch = { ml: '-4px', mr: 0 }

/** The ages at each school of a roster: by grade, or set for the whole school with a reason for the activity log. */
function SchoolAges({ row, onChanged }) {
  const [asked, setAsked] = useState(null) // { school, band }
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const close = () => { setAsked(null); setReason(''); setProblem('') }
  const save = async (event) => {
    event.preventDefault()
    setBusy(true)
    try {
      await Meteor.callAsync('rosters.setSchoolBand', { connectionId: row.connectionId, schoolId: asked.school.schoolId, band: asked.band, ...(asked.band && { reason: reason.trim() }) })
      close()
      onChanged()
    } catch (error) {
      setProblem(reasonOf(error, 'That was not saved. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box sx={{ mt: 2 }} data-school-ages="">
      {row.schools.map((school) => (
        <Box key={school.schoolId} data-school={school.schoolId} sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', gap: 1, py: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{school.name}</Typography>
          <ToggleButtonGroup exclusive size="small" value={school.band || 'grade'} aria-label={`Ages at ${school.name}`} sx={{ flexShrink: 0, '& > button': { flex: { xs: 1, sm: 'none' }, px: 1.5, textTransform: 'none', whiteSpace: 'nowrap' } }}
            onChange={(event, value) => { if (value) setAsked({ school, band: value === 'grade' ? null : value }) }}>
            {SCHOOL_AGES.map(({ band, label }) => <ToggleButton key={label} value={band || 'grade'}>{label}</ToggleButton>)}
          </ToggleButtonGroup>
        </Box>
      ))}
      <Dialog open={Boolean(asked)} onClose={close} maxWidth="xs" fullWidth data-school-ages-ask="">
        {asked && (
          <form onSubmit={save}>
            <DialogTitle>{asked.school.name}: {SCHOOL_AGES.find((a) => a.band === asked.band).label}</DialogTitle>
            <DialogContent>
              <Typography variant="body2">{schoolAgesNote(asked.band)}</Typography>
              {asked.band && <TextField autoFocus fullWidth required size="small" sx={{ mt: 2 }} label="Why? Kept in the activity log" value={reason} onChange={(event) => setReason(event.target.value)} slotProps={{ htmlInput: { minLength: 3, maxLength: 120 } }} />}
              {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
            </DialogContent>
            <DialogActions>
              <Button color="inherit" onClick={close}>Cancel</Button>
              <Button type="submit" variant="contained" disabled={busy || (Boolean(asked.band) && reason.trim().length < 3)}>Save</Button>
            </DialogActions>
          </form>
        )}
      </Dialog>
    </Box>
  )
}

/** A question on the roster card, with its list and one button. */
function RosterNotice({ note, lines, more, mark, severity = 'info', children }) {
  const [all, setAll] = useState(false)
  const shown = all ? lines : lines.slice(0, 5)
  return (
    <Alert severity={severity} sx={{ mt: 1, '& .MuiAlert-message': { flex: 1, minWidth: 0 } }} data-roster-notice={mark}>
      <Typography variant="subtitle2" component="p" sx={{ m: 0 }}>{note.title}</Typography>
      <Typography variant="body2">{note.text}</Typography>
      {shown.length > 0 && <Box component="ul" sx={{ my: 1, pl: 2.5 }}>{shown.map((line, i) => <li key={`${i}-${line}`}>{line}</li>)}</Box>}
      {all && more > 0 && <Typography variant="body2" sx={{ mb: 1 }}>{`And ${more} more.`}</Typography>}
      {note.after && <Typography variant="body2">{note.after}</Typography>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: children || lines.length > 5 ? 1 : 0 }}>
        {children}
        {lines.length > 5 && <Button size="small" color="inherit" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all'}</Button>}
      </Box>
    </Alert>
  )
}
/** A sync that came with other names for much of a class: nothing of those students was changed, and this asks once. */
function RosterRenumbered({ renumbered, staff = false, busy, onAnswer }) {
  const note = staff ? renumberedStaffNote(renumbered) : renumberedNote(renumbered)
  return (
    <RosterNotice note={note} lines={note.classes} more={note.more} mark={staff ? 'renumbered-staff' : 'renumbered'} severity="warning">
      <Button size="small" variant="contained" disabled={Boolean(busy)} onClick={() => onAnswer(true)}>{busy === 'names same' ? 'Saving…' : staff ? 'Same people, new names' : 'Same students, new names'}</Button>
      <Button size="small" color="inherit" variant="outlined" disabled={Boolean(busy)} onClick={() => { if (window.confirm(note.sure)) onAnswer(false) }}>{busy === 'names new' ? 'Saving…' : staff ? 'These are new people' : 'These are new students'}</Button>
    </RosterNotice>
  )
}
/** A sync that would take many people out waits here for whoever oversees the roster. */
function RosterStopped({ stopped, busy, onRemove }) {
  const note = stoppedNote(stopped)
  return (
    <RosterNotice note={note} lines={note.classes} more={note.more} mark="stopped">
      <Button size="small" variant="contained" disabled={busy} onClick={() => { if (window.confirm(REMOVE_STOPPED_QUESTION)) onRemove() }}>{busy ? 'Confirming…' : removeStoppedLabel(stopped.people)}</Button>
    </RosterNotice>
  )
}
/** After Put them back: the students whose class nothing here says. */
const Unplaced = ({ back }) => (
  <>
    {back.unplaced?.length > 0 && <Alert severity="info" sx={{ my: 1 }} data-roster-notice="unplaced">{unplacedNote(back.unplaced)}</Alert>}
    {back.unsure?.length > 0 && <Alert severity="info" sx={{ my: 1 }} data-roster-notice="unsure">{unsureNote(back.unsure)}</Alert>}
  </>
)
/** Everything on a roster's card that waits for an answer, or says why nobody is removed. */
function RosterAnswers({ row, busy, act, onUnplaced }) {
  const { waiting = [], deleting = [] } = row
  const send = (name, method, key) => act(name, async () => { onUnplaced((await Meteor.callAsync(method, row.connectionId, key)) || {}) })
  const back = (key, variant) => <Button size="small" variant={variant} disabled={Boolean(busy)} onClick={() => send(`back ${key}`, 'rosters.putBack', key)}>{busy === `back ${key}` ? 'Putting them back…' : 'Put them back'}</Button>
  return (
    <>
      {row.stopped && <RosterStopped stopped={row.stopped} busy={busy === 'remove'} onRemove={() => send('remove', 'rosters.confirmRemoval', row.stopped.key)} />}
      {row.renumbered && <RosterRenumbered renumbered={row.renumbered} busy={busy} onAnswer={(same) => act(same ? 'names same' : 'names new', () => Meteor.callAsync('rosters.confirmRenamed', row.connectionId, row.renumbered.key, same))} />}
      {row.staffRenumbered && <RosterRenumbered staff renumbered={row.staffRenumbered} busy={busy} onAnswer={(same) => act(same ? 'names same' : 'names new', () => Meteor.callAsync('rosters.confirmRenamed', row.connectionId, row.staffRenumbered.key, same))} />}
      {(row.staffAsks || []).map((one) => (
        <SamePerson key={`staff ${one.staffId}`} note={sameStaffNote({ ...one, cloud: window.location.hostname === CLOUD_HOST })} labels={['Same person, new name', 'This is a new person']} mark={{ 'data-same-staff': one.staffId }} busy={Boolean(busy)}
          onAnswer={(same) => act(`staff ${one.staffId}`, () => Meteor.callAsync('rosters.sameStaff', row.connectionId, one.staffId, same))} />
      ))}
      {(row.asks || []).map((one) => (
        <SameStudent key={`${one.classId} ${one.studentId}`} now={one.now} was={one.was} studentId={one.studentId} where={one.name} busy={Boolean(busy)}
          onAnswer={(same) => act(`same ${one.studentId}`, () => Meteor.callAsync('classes.sameStudent', one.classId, one.studentId, same))} />
      ))}
      {(row.saidNew || []).map((group) => (
        <SaidNew key={`new ${group.key}`} id={group.key} group={group} busy={Boolean(busy)} onAnswer={() => act(`new ${group.key}`, () => Meteor.callAsync('rosters.sameAfterAll', row.connectionId, group.key))} />
      ))}
      {waiting.map((group) => {
        const note = waitingNote(group, { disconnected: row.status === 'disconnected' })
        return (
          <RosterNotice key={group.key} note={note} lines={note.lines} more={note.more} mark="waiting" severity="warning">
            <Button size="small" variant="contained" disabled={Boolean(busy)} onClick={() => { if (window.confirm(CONFIRM_GONE_QUESTION)) send(`gone ${group.key}`, 'rosters.confirmGone', group.key) }}>{busy === `gone ${group.key}` ? 'Confirming…' : 'Confirm they left'}</Button>
            {back(group.key, 'outlined')}
          </RosterNotice>
        )
      })}
      {deleting.map((group) => {
        const note = deletingNote(group)
        return <RosterNotice key={group.key} note={note} lines={note.lines} more={note.more} mark="deleting">{back(group.key, 'contained')}</RosterNotice>
      })}
      {row.partialSince && !row.stopped && <RosterNotice note={partialNote({ since: row.partialSince, file: row.source === 'csv' })} lines={[]} more={0} mark="partial" severity="warning" />}
    </>
  )
}
/** For this server's administrator: rosters that nobody oversees, where something waits. */
function UnattendedRosters() {
  const [rows, setRows] = useState([])
  // the card goes once it is answered; this stays
  const [unplaced, setUnplaced] = useState({})
  const [busy, setBusy] = useState('')
  const [problem, setProblem] = useState('')
  const load = () => Meteor.callAsync('rosters.unattended').then(setRows, () => {})
  useEffect(() => { load() }, [])
  const act = async (name, fn) => {
    setBusy(name)
    setProblem('')
    try {
      await fn()
    } catch (error) {
      setProblem(reasonOf(error, 'That did not work.'))
    }
    await load()
    setBusy('')
  }
  return (
    <>
      <Unplaced back={unplaced} />
      {rows.map((row) => (
        <Box key={row.connectionId} sx={{ ...card, mb: 2 }} data-unattended={row.connectionId}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{row.name}</Typography>
          <Typography variant="body2" color="text.secondary">Nobody from this school has signed in to Slatebox, so its answers are yours.</Typography>
          {row.unattendedClasses?.length > 0 && <Alert severity="info" sx={{ mt: 1 }} data-unattended-classes="">{unattendedNote(row.unattendedClasses)}</Alert>}
          <RosterAnswers row={row} busy={busy} act={act} onUnplaced={setUnplaced} />
        </Box>
      ))}
      {problem && <Alert severity="error" sx={{ my: 1 }}>{problem}</Alert>}
    </>
  )
}
/** For this server's administrator: the districts a school sign-in vendor stopped listing, many at once. */
function MissingDistricts() {
  const [waiting, setWaiting] = useState([])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const load = () => Meteor.callAsync('rosters.missingDistricts').then(setWaiting, () => {})
  useEffect(() => { load() }, [])
  const confirm = async (one) => {
    if (!window.confirm(`Disconnect ${one.count} ${one.count === 1 ? 'district' : 'districts'}?`)) return
    setBusy(true)
    setProblem('')
    try {
      await Meteor.callAsync('rosters.confirmDistricts', one.source, one.key)
    } catch (error) {
      setProblem(reasonOf(error, 'That did not work.'))
    }
    await load()
    setBusy(false)
  }
  return waiting.map((one) => {
    const note = missingNote(one)
    return (
      <Box key={one.source} sx={{ mb: 2 }}>
        <RosterNotice note={note} lines={note.lines} more={note.more} mark="districts" severity="warning">
          <Button size="small" variant="contained" disabled={busy} onClick={() => confirm(one)}>{busy ? 'Disconnecting…' : 'Confirm and disconnect'}</Button>
        </RosterNotice>
        {problem && <Alert severity="error" sx={{ mt: 1 }}>{problem}</Alert>}
      </Box>
    )
  })
}
/**
 * For this server's administrator: teachers' own class lists that wait, several at once over the ceiling (server/roster
 * service.mjs heldOwnLists). Counts and the days the teachers went, never a name; "These may end" lets exactly those end.
 */
function HeldOwnLists() {
  const [waiting, setWaiting] = useState([])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const load = () => Meteor.callAsync('rosters.heldOwnLists').then(setWaiting, () => {})
  useEffect(() => { load() }, [])
  const confirm = async (one) => {
    setBusy(true)
    setProblem('')
    try {
      await Meteor.callAsync('rosters.confirmOwnLists', one.key)
    } catch (error) {
      setProblem(reasonOf(error, 'That did not work.'))
    }
    await load()
    setBusy(false)
  }
  return waiting.map((one) => {
    const first = one.since[0]
    const last = one.since[one.since.length - 1]
    const note = {
      title: `${one.lists} class lists wait for you`,
      text: `${one.lists} teachers deleted their accounts ${first === last ? `on ${first}` : `between ${first} and ${last}`}. Their own class lists have ${one.students} students.`,
      after: `When the lists end, their students can no longer sign in, and are deleted 30 days later. ${WORK_GOES_FOR_ALL} Nothing ends until you say so.`,
    }
    return (
      <Box key={one.key} sx={{ mb: 2 }} data-held-own-lists="">
        <RosterNotice note={note} lines={[]} mark="own-lists" severity="warning">
          <Button size="small" variant="contained" disabled={busy} onClick={() => confirm(one)}>{busy ? 'Ending…' : 'These may end'}</Button>
        </RosterNotice>
        {problem && <Alert severity="error" sx={{ mt: 1 }}>{problem}</Alert>}
      </Box>
    )
  })
}
function RosterCard({ row, onChanged }) {
  const [unplaced, setUnplaced] = useState({})
  const [listing, setListing] = useState(false)
  const [ages, setAges] = useState(false)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState('')
  const act = async (name, fn) => {
    setBusy(name)
    setProblem('')
    try {
      await fn()
      onChanged()
    } catch (error) {
      setProblem(reasonOf(error, 'That did not work.'))
    } finally {
      setBusy('')
    }
  }
  const exportAll = () => act('export', async () => {
    const data = await Meteor.callAsync('rosters.export', { connectionId: row.connectionId })
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `slatebox-roster-${row.connectionId}.json`
    a.click()
    URL.revokeObjectURL(url)
  })
  const counts = row.lastRun?.counts
  const studentsButton = <Button size="small" variant="outlined" aria-expanded={listing} onClick={() => setListing(!listing)}>{listing ? 'Hide students' : 'Students'}</Button>
  return (
    <Box sx={card} data-roster={row.connectionId}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" sx={{ flex: '1 1 200px', fontWeight: 600 }}>{row.name}</Typography>
        <Chip size="small" label={row.sourceLabel} />
        <Chip size="small" variant="outlined" color={row.status === 'active' ? 'success' : 'default'} label={row.status === 'active' ? 'Connected' : row.status === 'disconnected' ? 'Disconnected' : row.status} />
      </Box>
      <Typography variant="body2" color="text.secondary">
        {row.lastRun ? (row.lastRun.ok ? `Last sync ${new Date(row.lastRun.finishedAt).toLocaleString()}: ${counts?.classes ?? 0} ${(counts?.classes ?? 0) === 1 ? 'class' : 'classes'}, ${counts?.people ?? 0} ${(counts?.people ?? 0) === 1 ? 'person' : 'people'}, ${counts?.archived ?? 0} archived.` : row.stopped ? `Last sync ${new Date(row.lastRun.finishedAt).toLocaleString()}: it stopped before removing anyone.` : `The last sync could not finish (${row.lastRun.error}). Nothing was archived.`) : 'Not synced yet.'}
        {row.status === 'disconnected' && row.deleteAfter ? ` Its students' data is deleted on ${new Date(row.deleteAfter).toLocaleDateString()}.` : ''}
      </Typography>
      {row.status !== 'disconnected' && row.teachersFull?.length > 0 && <Alert severity="warning" sx={{ mt: 1 }} data-teachers-full="">{teachersFullNote(row.teachersFull)}</Alert>}
      {row.status !== 'disconnected' && row.unattendedClasses?.length > 0 && <Alert severity="info" sx={{ mt: 1 }} data-unattended-classes="">{unattendedNote(row.unattendedClasses)}</Alert>}
      <Unplaced back={unplaced} />
      <RosterAnswers row={row} busy={busy} act={act} onUnplaced={setUnplaced} />
      {row.status === 'disconnected' ? <Box sx={{ mt: 1 }}>{studentsButton}</Box> : (
        <Box sx={{ display: 'flex', columnGap: 2, rowGap: 1, flexWrap: 'wrap', mt: 1, alignItems: 'center' }}>
          {row.source !== 'csv' && <Button size="small" variant="outlined" disabled={busy === 'sync'} onClick={() => act('sync', () => Meteor.callAsync('rosters.sync', { connectionId: row.connectionId }))}>{busy === 'sync' ? 'Syncing…' : 'Sync now'}</Button>}
          {studentsButton}
          {row.scope === 'district' && row.schools.length > 0 && <Button size="small" variant="outlined" aria-expanded={ages} onClick={() => setAges(!ages)}>{ages ? 'Hide ages' : 'Ages by school'}</Button>}
          <Button size="small" variant="outlined" onClick={exportAll}>Export everything</Button>
          <FormControlLabel sx={rosterSwitch} control={<Switch size="small" checked={row.policy.groupWork} onChange={(e) => act('policy', () => Meteor.callAsync('rosters.setPolicy', { connectionId: row.connectionId, groupWork: e.target.checked }))} />} label="Allow group work" />
          <FormControlLabel sx={rosterSwitch} control={<Switch size="small" checked={row.policy.locked} onChange={(e) => act('policy', () => Meteor.callAsync('rosters.setPolicy', { connectionId: row.connectionId, locked: e.target.checked }))} />} label="Teachers cannot loosen this" />
          {row.scope === 'district' && <FormControlLabel sx={rosterSwitch} control={<Switch size="small" checked={row.policy.studentSignIn === true} onChange={(e) => act('policy', () => Meteor.callAsync('rosters.setPolicy', { connectionId: row.connectionId, studentSignIn: e.target.checked }))} />} label="Students 13 and over may link Google or Microsoft sign-in" />}
          {row.scope === 'district' && <Box data-roster-moves="" sx={{ display: 'flex', flexDirection: 'column' }}>
            <FormControlLabel sx={rosterSwitch} control={<Switch size="small" checked={row.policy.certificateMoves === true} onChange={(e) => act('policy', () => Meteor.callAsync('rosters.setCertificateMoves', { connectionId: row.connectionId, on: e.target.checked }))} />} label="Students 13 and older may move their certificates to a personal account." />
            <Typography variant="caption" color="text.secondary">Turn this on only if your school allows it.</Typography>
          </Box>}
          <Button size="small" color="error" sx={{ ml: '-5px' }} onClick={() => { if (window.confirm(disconnectWords(row))) act('disconnect', () => Meteor.callAsync('rosters.disconnect', { connectionId: row.connectionId })) }}>Disconnect</Button>
        </Box>
      )}
      {problem && <Alert severity="error" sx={{ mt: 1 }}>{problem}</Alert>}
      {ages && row.status !== 'disconnected' && <SchoolAges row={row} onChanged={onChanged} />}
      {listing && <RosterStudents connectionId={row.connectionId} />}
    </Box>
  )
}

export default function Classes() {
  const [data, setData] = useState(null)
  const [rosters, setRosters] = useState([])
  const [failed, setFailed] = useState('')
  const [adding, setAdding] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [made, setMade] = useState(null)
  useReleaseHold(made) // (a class code shown once)
  const [copied, setCopied] = useState(false)
  const [linked, setLinked] = useState(null) // { ok } or { problem }: linking a school after a school sign-in
  const [toLink, setToLink] = useState(null) // the school whose link waits for the person's yes
  const load = useCallback(async () => {
    try {
      setData(await Meteor.callAsync('classes.list', {}))
      setFailed('')
    } catch (error) {
      setFailed(reasonOf(error, 'Your classes could not be read. Try again.'))
    }
    try {
      setRosters((await Meteor.callAsync('rosters.status', {})).connections || [])
    } catch {
      setRosters([])
    }
  }, [])
  const closeMoved = async (classId) => {
    try {
      await Meteor.callAsync('classes.closeMoved', classId)
      setData((now) => ({ ...now, moved: (now.moved || []).filter((cls) => cls.classId !== classId) }))
    } catch (error) {
      setFailed(reasonOf(error, 'That was not saved. Try again.'))
    }
  }
  useEffect(() => {
    // a Clever or ClassLink sign-in not linked yet: asked first, by the school's name, then linked
    if (window.localStorage.getItem(LINK_KEY)) {
      schoolLink('GET', loginToken()).then(({ school, renamed }) => (school ? setToLink({ school, renamed }) : window.localStorage.removeItem(LINK_KEY)), () => {})
    }
    load()
  }, [load])
  const linkSchool = () => {
    setToLink(null)
    schoolLink('POST', loginToken())
      .then(() => { window.localStorage.removeItem(LINK_KEY); setLinked({ ok: true }) }, (error) => setLinked({ problem: error.message }))
      .finally(load)
  }
  const notNow = () => {
    setToLink(null)
    window.localStorage.removeItem(LINK_KEY)
    schoolLink('DELETE', loginToken()).catch(() => {})
  }

  const student = data?.student === true
  // who is signed in here, for a person to recognize on a shared device: a student's first name, never class-…
  const me = signedInName(Meteor.user())
  const teaching = (data?.classes || []).filter((c) => c.role !== 'student')
  const learning = (data?.classes || []).filter((c) => c.role === 'student')
  const actions = student ? (
    <Button variant="outlined" component={RouterLink} to="/" data-classes-my-slates="">Back to my slates</Button>
  ) : (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
      <Button variant="contained" onClick={() => setAdding(true)}>Add a class</Button>
      <Button variant="outlined" onClick={() => setConnecting(true)}>Connect your school</Button>
    </Box>
  )
  return (
    <AppPage title={student ? 'My classes' : 'Classes'} subtitle={student ? 'The classes your teachers added you to.' : 'Each class is a project in your own team. Students see only their classes, their teachers, and classmates by first name when you turn on group work.'} actions={actions}>
      {failed && <Alert severity="error" sx={{ mb: 2 }}>{failed}</Alert>}
      {/* only when we actually have a name to show; signedInName falls back to 'your account', which we leave out */}
      {student && me && me !== 'your account' && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }} data-classes-whoami="">Signed in as {me}</Typography>}
      {!student && slateReportsHere() && <Suspense fallback={null}><ClassReports /></Suspense>}
      {toLink && (
        <Alert severity="info" sx={{ mb: 2 }} data-link-school="">
          {linkQuestion(toLink.school)}
          {toLink.renamed && <Typography variant="body2" sx={{ mt: 1 }}>{LINK_RENAMED}</Typography>}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
            <Button size="small" variant="contained" onClick={linkSchool}>Link my school</Button>
            <Button size="small" variant="outlined" onClick={notNow}>Not now</Button>
          </Box>
        </Alert>
      )}
      {linked?.ok && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setLinked(null)}>Your school is linked. Next time, sign in from your school portal.</Alert>}
      {linked?.problem && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setLinked(null)}>{linked.problem}</Alert>}
      {(data?.moved || []).map((cls) => (
        <Alert key={cls.classId} severity="info" sx={{ mb: 2 }} data-class-moved={cls.classId} onClose={() => closeMoved(cls.classId)}>
          {movedNote(cls.name)}
          {cls.slates.length > 0 && <> Your own slates from it are still yours: {cls.slates.map((slate, i) => <React.Fragment key={slate.shareId}>{i > 0 && ', '}<RouterLink to={`/canvas/${slate.shareId}`}>{slate.name}</RouterLink></React.Fragment>)}.</>}
        </Alert>
      ))}
      {data?.teamsFull && <Alert severity="warning" sx={{ mb: 2 }} data-teams-full="">{data.teamsFull}</Alert>}
      {!data && !failed && <CircularProgress size={24} />}
      {made && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMade(null)}>
          {made.name} is ready.{made.code && <> Class code <b>{made.code}</b> (shown once).</>} Print sign-in cards from Students.
        </Alert>
      )}
      {data && !student && teaching.length === 0 && !(data.moved || []).length && (
        <Box sx={{ ...card, textAlign: 'center', py: 4 }} data-classes-empty="">
          <Typography variant="h6">Add your first class</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Bring your roster in the way that suits you. Students under 13 sign in with printed cards, no email needed.</Typography>
          <Box sx={{ display: 'flex', gap: 1, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button variant="outlined" onClick={() => setConnecting(true)}>Connect your school (ClassLink or your SIS)</Button>
            <Button variant="outlined" onClick={() => setAdding(true)}>Upload a picture of your roster</Button>
            <Button variant="outlined" onClick={() => setAdding(true)}>Type or paste names</Button>
          </Box>
        </Box>
      )}
      {teaching.map((cls) => <ClassCard key={cls.classId} cls={cls} classes={teaching} onChanged={load} />)}
      {learning.map((cls) => <ClassCard key={cls.classId} cls={cls} onChanged={load} />)}
      {data && student && learning.length === 0 && <Typography color="text.secondary">You are not in a class yet. Ask your teacher.</Typography>}
      <MissingDistricts />
      <HeldOwnLists />
      <UnattendedRosters />
      {rosters.filter((r) => r.source !== 'manual').length > 0 && (
        <Box sx={{ mt: 4 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>School rosters</Typography>
          {rosters.filter((r) => r.source !== 'manual').map((row) => <RosterCard key={row.connectionId} row={row} onChanged={load} />)}
        </Box>
      )}
      {data && !student && (
        <Box sx={{ mt: 4 }}>
          <Typography variant="subtitle2">A note for your IT team</Typography>
          <Typography variant="body2" component="pre" sx={{ whiteSpace: 'pre-wrap', bgcolor: 'action.hover', p: 1.5, borderRadius: 1 }}>{itNote({ origin: window.location.origin })}</Typography>
          <Button size="small" onClick={async () => { await navigator.clipboard.writeText(itNote({ origin: window.location.origin })); setCopied(true) }}>{copied ? 'Copied' : 'Copy the note'}</Button>
        </Box>
      )}
      <AddClassDialog open={adding} onClose={() => setAdding(false)} onMade={(c) => { setAdding(false); setMade(c); load() }} />
      <ConnectSchoolDialog open={connecting} onClose={() => setConnecting(false)} onDone={() => { setConnecting(false); load() }} />
    </AppPage>
  )
}
