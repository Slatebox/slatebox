// The cards Ask Slatebox answers facilitation and slate-control requests with (chat-intents/facilitation.mjs).
// Each card only draws its state and says which button was pressed, with what was filled in: what a press
// does (the registry action it calls, a confirm first, the person's own click for a sign-off or a send)
// is decided in chat-intents/facilitation-run.mjs pressCard, the same code the transcript tests drive.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import { brandPlanWords } from '../../../api/common/brand-apply.mjs'
import { STATEMENT_HELP, STATEMENT_OFFER } from '../../../api/common/sign-off-words.mjs'
import { LINKED_CARD_WORDS } from '../../../api/common/linked-cards.mjs'
import RepoSyncCard from './RepoSyncCard.jsx'
import { plainColor } from '../../../api/common/svg-values.mjs'

const frame = { border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1, mt: 0.5 }
const row = { display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }

const Shell = ({ kind, title, children }) => <Box data-chat-card={kind} sx={frame}>
  {title && <Typography variant="body2" sx={{ fontWeight: 700 }}>{title}</Typography>}
  {children}
</Box>

export function VoteTimerCard({ card, busy, onPress }) {
  const [minutes, setMinutes] = useState(card.minutes ?? 5)
  const open = card.status === 'open'
  return <Shell kind="vote-timer" title={open ? 'Dot vote running' : card.status === 'revealed' ? 'Votes revealed' : 'Dot vote and timer'}>
    {card.timerMinutes ? <Typography variant="body2" data-timer-minutes={card.timerMinutes}>Timer: {card.timerMinutes} {card.timerMinutes === 1 ? 'minute' : 'minutes'}</Typography> : null}
    <Box sx={row}>
      <TextField size="small" type="number" label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value)} inputProps={{ min: 1, max: 120, 'data-vote-minutes': '' }} sx={{ width: 96 }} />
      {!open && <Button size="small" variant="contained" disableElevation disabled={busy} onClick={() => onPress('start', { minutes })} data-card-press="start">Start a vote</Button>}
      <Button size="small" variant="outlined" disabled={busy} onClick={() => onPress('timer', { minutes })} data-card-press="timer">Start timer</Button>
      <Button size="small" disabled={busy || card.status === 'revealed'} onClick={() => onPress('reveal')} data-card-press="reveal">Reveal</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('summarize')} data-card-press="summarize">Summarize</Button>
    </Box>
  </Shell>
}

export function PrivateRoundCard({ card, busy, onPress }) {
  const [prompt, setPrompt] = useState(card.prompt || '')
  const open = card.status === 'open'
  return <Shell kind="private-round" title={open ? 'Private round open' : card.status === 'revealed' ? 'Ideas revealed' : 'Private round'}>
    {open ? (card.prompt ? <Typography variant="body2">{card.prompt}</Typography> : null)
      : card.status !== 'revealed' && <TextField size="small" label="Question (optional)" value={prompt} onChange={(e) => setPrompt(e.target.value)} />}
    <Box sx={row}>
      {!open && card.status !== 'revealed' && <Button size="small" variant="contained" disableElevation disabled={busy} onClick={() => onPress('start', { prompt })} data-card-press="start">Start</Button>}
      <Button size="small" disabled={busy || card.status === 'revealed'} onClick={() => onPress('reveal')} data-card-press="reveal">Reveal</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cluster')} data-card-press="cluster">Cluster</Button>
    </Box>
  </Shell>
}

export function CommentCard({ card, busy, onPress }) {
  const [noteId, setNoteId] = useState(card.noteId ?? '')
  const [text, setText] = useState(card.text ?? '')
  return <Shell kind="comment" title="Comment">
    <TextField select size="small" label="Pin to note" value={noteId} onChange={(e) => setNoteId(e.target.value)} SelectProps={{ inputProps: { 'data-comment-note': '' } }}>
      {card.notes.map((n) => <MenuItem key={n.id} value={n.id}>{n.text}</MenuItem>)}
    </TextField>
    <TextField size="small" multiline minRows={2} label="Comment" value={text} onChange={(e) => setText(e.target.value)} inputProps={{ maxLength: 2000 }} />
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy || !noteId || !text.trim()} onClick={() => onPress('post', { noteId, text })} data-card-press="post">Post</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>
    </Box>
  </Shell>
}

export function CommentsCard({ card, busy, onPress }) {
  return <Shell kind="comments" title="Comments">
    {card.notes.map((note) => <Box key={note.noteId} sx={{ borderTop: 1, borderColor: 'divider', pt: 0.5 }}>
      <Typography variant="caption" color="text.secondary">{note.noteText}{note.gone && ' (its note was deleted)'}</Typography>
      {note.comments.map((c) => <Box key={c.commentId} sx={{ ...row, justifyContent: 'space-between' }}>
        <Typography variant="body2" sx={{ textDecoration: c.resolved ? 'line-through' : 'none' }}><b>{c.author || 'Someone'}:</b> {c.text}</Typography>
        {(c.yours || c.removable) && <Button size="small" color="error" disabled={busy} onClick={() => onPress('remove', { commentId: c.commentId })} data-card-press="remove">Remove</Button>}
      </Box>)}
      {note.comments.some((c) => !c.resolved) && <Button size="small" disabled={busy} onClick={() => onPress('resolve', { noteId: note.noteId })} data-card-press="resolve">Resolve</Button>}
    </Box>)}
  </Shell>
}

export function VersionsCard({ card, busy, onPress }) {
  return <Shell kind="versions" title="Earlier versions">
    {card.versions.map((v) => <Box key={v.versionId} sx={{ ...row, justifyContent: 'space-between' }}>
      <Typography variant="body2">{v.words} · {v.notes} {v.notes === 1 ? 'note' : 'notes'}</Typography>
      <Button size="small" disabled={busy} onClick={() => onPress('pick', { versionId: v.versionId })} data-card-press="pick">Restore…</Button>
    </Box>)}
  </Shell>
}

export function ConfirmCard({ card, busy, onPress }) {
  return <Shell kind="confirm" title={card.title}>
    <Typography variant="body2">{card.words}</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" color={card.tone === 'danger' ? 'error' : 'primary'} disableElevation disabled={busy} onClick={() => onPress('confirm')} data-card-press="confirm">{card.confirmLabel || 'Confirm'}</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>
    </Box>
  </Shell>
}

export function TrashCard({ card, busy, onPress }) {
  return <Shell kind="trash" title="In the trash">
    {card.slates.map((s) => <Box key={s.shareId} sx={{ ...row, justifyContent: 'space-between' }}>
      <Typography variant="body2">{s.name}</Typography>
      <Button size="small" disabled={busy} onClick={() => onPress('restore', { shareId: s.shareId })} data-card-press="restore">Restore</Button>
    </Box>)}
  </Shell>
}

export function ProjectPickerCard({ card, busy, onPress }) {
  const [projectId, setProjectId] = useState(card.selected ?? '')
  return <Shell kind="project-picker" title="Move to a project">
    <TextField select size="small" label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
      {card.projects.map((p) => <MenuItem key={p.projectId} value={p.projectId}>{p.name}{p.kind === 'folder' ? ' (folder)' : ''}</MenuItem>)}
    </TextField>
    <Typography variant="caption" color="text.secondary">Everyone in the project can open this slate at their role there.</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy || !projectId} onClick={() => onPress('move', { projectId })} data-card-press="move">Move</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>
    </Box>
  </Shell>
}

export function LinearBindCard({ card, busy, onPress }) {
  const [values, setValues] = useState({ card: card.card || '', issue: card.issue || '', team: card.team || '', create: Boolean(card.create) })
  // the card said something else by now: its words, to look at before the next press
  useEffect(() => { if (card.card) setValues((v) => ({ ...v, card: card.card })) }, [card.card])
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  return <Shell kind="linear-bind" title="Bind a card to Linear">
    <TextField size="small" label="Card (its words)" value={values.card} onChange={set('card')} />
    <FormControlLabel control={<Checkbox size="small" checked={values.create} onChange={set('create')} />} label="Make a new Linear issue from it" />
    {values.create ? <TextField size="small" label="Linear team (key or name)" value={values.team} onChange={set('team')} />
      : <TextField size="small" label="Linear issue (ENG-212 or its link)" value={values.issue} onChange={set('issue')} />}
    <Typography variant="caption" color="text.secondary">{LINKED_CARD_WORDS}</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy || !values.card.trim()} onClick={() => onPress('bind', values)} data-card-press="bind">Bind</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>
    </Box>
  </Shell>
}

export function SignOffCard({ card, busy, onPress }) {
  const [note, setNote] = useState(card.note || '')
  const [noChanges, setNoChanges] = useState(false)
  return <Shell kind="sign-off" title="Sign off this version">
    {card.by && <Typography variant="caption" color="text.secondary">{card.by} asked you to sign off.</Typography>}
    {card.stillHidden && <Typography variant="body2" data-still-hidden="">{card.stillHidden}</Typography>}
    <TextField size="small" label="What you reviewed" value={note} onChange={(e) => setNote(e.target.value)} inputProps={{ maxLength: 500 }} />
    {card.statement && <Box data-own-statement="">
      <Typography variant="caption" component="div">{STATEMENT_OFFER}</Typography>
      <FormControlLabel control={<Checkbox size="small" checked={noChanges} onChange={(e) => setNoChanges(e.target.checked)} />} label={<Typography variant="body2">{card.statement}</Typography>} />
      <Typography variant="caption" color="text.secondary" component="div">{STATEMENT_HELP}</Typography>
    </Box>}
    {card.leftOut && <Typography variant="body2" data-questions-left-out="">{card.leftOut}</Typography>}
    <Typography variant="caption" color="text.secondary">Your name, the date and this version's content are recorded. Anyone with the link can check it.</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy || !note.trim()} onClick={() => onPress('signoff', { note, ...(card.statement && noChanges && { noChanges: true }) })} data-card-press="signoff">Sign off</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Not now</Button>
    </Box>
  </Shell>
}

// What Send does: a training report is made and signed by the click itself; any other goes as it was signed.
function evidenceSends(report) {
  if (report?.make) return 'Send makes the report, signs it as you, then sends its PDF report.'
  return report ? 'Sends its signed PDF report.' : 'Sends the signed-off version\'s PDF report.'
}

export function EvidenceCard({ card, busy, onPress }) {
  const [destination, setDestination] = useState(card.destination ?? '')
  const [target, setTarget] = useState(card.target ?? '')
  // a training report or after-action report (learn.evidence.*) goes the same way as a signed-off version
  const report = card.report || null
  let title = 'Send to a compliance tool'
  if (report) title = report.kind === 'exercise' ? 'Send the after-action report' : 'Send training evidence'
  return <Shell kind="evidence" title={title}>
    {card.by && <Typography variant="caption" color="text.secondary">{card.by} prepared this for you.</Typography>}
    {report && <Typography variant="body2" data-evidence-report={report.reportId || report.make}>{report.title}{report.line ? `: ${report.line}` : ''}</Typography>}
    <TextField select size="small" label="Compliance tool" value={destination} onChange={(e) => setDestination(e.target.value)}>
      {card.destinations.map((d) => <MenuItem key={d.id} value={d.id}>{d.name}{d.connected ? '' : ' (not connected)'}</MenuItem>)}
    </TextField>
    <TextField size="small" label="Where it goes (a control's id or link)" value={target} onChange={(e) => setTarget(e.target.value)} />
    {report?.controls?.length > 0 && <Typography variant="caption" color="text.secondary" data-evidence-controls>Suggested controls: {report.controls.join(', ')}. Change it to any control you pick.</Typography>}
    <Typography variant="caption" color="text.secondary">{evidenceSends(report)} Only your click sends it.</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy || !destination || !target.trim()} onClick={() => onPress('send', { destination, target })} data-card-press="send">Send</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Not now</Button>
    </Box>
  </Shell>
}

export function SettingsChangedCard({ busy, onPress }) {
  return <Box data-chat-card="settings-changed" sx={{ ...row, mt: 0.5 }}>
    <Button size="small" disabled={busy} onClick={() => onPress('undo')} data-card-press="undo">Undo</Button>
  </Box>
}

export function UndoRedoCard({ card, busy, onPress }) {
  return <Box data-chat-card="undo-redo" sx={{ ...row, mt: 0.5 }}>
    {card.last === 'undo' ? <Button size="small" disabled={busy} onClick={() => onPress('redo')} data-card-press="redo">Redo</Button>
      : <Button size="small" disabled={busy} onClick={() => onPress('undo')} data-card-press="undo">Undo</Button>}
  </Box>
}

const STATE_WORDS = { active: 'On', paused: 'Paused', draft: 'Draft', needs_sign_in: 'Needs sign-in', failed: 'Failed', blocked_access: 'Blocked', blocked_limit: 'At its limit' }
export function RecipeStatusCard({ card, busy, onPress }) {
  return <Shell kind="recipe-status" title={card.paused ? 'Your recipes are paused' : 'Your recipes'}>
    {card.recipes.length === 0 && <Typography variant="body2" color="text.secondary">No recipes in this slate's project.</Typography>}
    {card.recipes.map((r) => <Box key={r.instanceId} sx={{ ...row, justifyContent: 'space-between' }}>
      <Typography variant="body2">{r.name} · {card.running === r.instanceId ? 'Running now' : STATE_WORDS[r.state] ?? r.state}</Typography>
      <Box sx={row}>
        <Button size="small" disabled={busy || r.state !== 'active'} onClick={() => onPress('run', { instanceId: r.instanceId })} data-card-press="run">Run now</Button>
        <Button size="small" disabled={busy || r.state !== 'active'} onClick={() => onPress('pause', { instanceId: r.instanceId })} data-card-press="pause">Pause</Button>
      </Box>
    </Box>)}
    <Box sx={row}>
      {card.paused ? <Button size="small" variant="outlined" disabled={busy} onClick={() => onPress('resumeAll')} data-card-press="resumeAll">Resume all</Button>
        : <Button size="small" variant="outlined" disabled={busy} onClick={() => onPress('pauseAll')} data-card-press="pauseAll">Pause all</Button>}
    </Box>
  </Shell>
}

export function PublishCard({ card, busy, onPress }) {
  const [title, setTitle] = useState(card.title || '')
  const [summary, setSummary] = useState(card.summary || '')
  const [withPresentation, setWithPresentation] = useState(Boolean(card.withPresentation))
  return <Shell kind="publish" title={card.atOnce ? 'Publish to the library' : 'Submit to the library'}>
    <TextField size="small" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} inputProps={{ maxLength: 80 }} />
    <TextField size="small" label="One line about it" value={summary} onChange={(e) => setSummary(e.target.value)} inputProps={{ maxLength: 160 }} />
    <TextField select size="small" label="Audience" value="everyone" disabled>
      <MenuItem value="everyone">{card.atOnce ? 'Everyone, at once' : 'Everyone, after review'}</MenuItem>
    </TextField>
    <FormControlLabel control={<Checkbox size="small" checked={withPresentation} onChange={(e) => setWithPresentation(e.target.checked)} />} label="Send its presentation too" />
    <Typography variant="caption" color="text.secondary">{card.atOnce ? 'Anyone can find, use and change it (CC BY 4.0).' : 'Once approved, anyone can find, use and change it (CC BY 4.0).'}</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy || !title.trim()} onClick={() => onPress('submit', { title, summary, withPresentation })} data-card-press="submit">{card.atOnce ? 'Publish' : 'Submit'}</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>
    </Box>
  </Shell>
}

export function BrandPreviewCard({ card, busy, onPress }) {
  return <Shell kind="brand-preview" title="Your brand kit on this slate">
    <Typography variant="body2">{brandPlanWords(card.summary)}</Typography>
    {card.summary?.background && <Box sx={row}><Box sx={{ width: 16, height: 16, borderRadius: 0.5, border: 1, borderColor: 'divider', bgcolor: plainColor(card.summary.background, 'transparent') }} /><Typography variant="caption">Background</Typography></Box>}
    <Typography variant="caption" color="text.secondary">Nothing changes until you keep it.</Typography>
    <Box sx={row}>
      <Button size="small" variant="contained" disableElevation disabled={busy} onClick={() => onPress('keep')} data-card-press="keep">Keep</Button>
      <Button size="small" disabled={busy} onClick={() => onPress('discard')} data-card-press="discard">Discard</Button>
    </Box>
  </Shell>
}

// A fact on an infographic slate, changed by words (chat-intents/infographic-facts.mjs): which fact (pick), its source
// asked for (ask), or what changed, before → after, with whether its source is confirmed (done). Saving runs
// infographics.facts.update, the same action as the Facts and sources panel, MCP update_slate_fact and exec.
const SOURCE_STATE = { sourced: 'Source confirmed', changed: 'Changed, source not confirmed', unsourced: 'No source' }
const sourceLine = (source) => (source ? (source.href ? <a href={source.href} target="_blank" rel="noopener noreferrer">{source.title}</a> : source.title) : 'none')

function SourceFields({ values, set }) {
  return <>
    <TextField size="small" label="Source address" placeholder="https://" value={values.sourceUrl} onChange={set('sourceUrl')} inputProps={{ maxLength: 2000, 'data-fact-source-url': '' }} />
    <TextField size="small" label="Source title" value={values.sourceTitle} onChange={set('sourceTitle')} inputProps={{ maxLength: 200, 'data-fact-source-title': '' }} />
  </>
}

export function FactChangeCard({ card, busy, onPress }) {
  const draft = card.draft || {}
  const [values, setValues] = useState({ factId: card.factId || card.facts?.[0]?.id || '', display: draft.display || '', sourceUrl: draft.sourceUrl || '', sourceTitle: draft.sourceTitle || '' })
  const set = (field) => (e) => setValues((v) => ({ ...v, [field]: e.target.value }))
  const cancel = <Button size="small" disabled={busy} onClick={() => onPress('cancel')} data-card-press="cancel">Cancel</Button>
  if (card.state === 'pick') {
    return <Shell kind="fact-change" title="Change a fact">
      <TextField select size="small" label="Fact" value={values.factId} onChange={set('factId')} SelectProps={{ inputProps: { 'data-fact-pick': '' } }}>
        {(card.facts || []).map((f) => <MenuItem key={f.id} value={f.id}>{f.display}{f.text ? ` · ${f.text}` : ''}</MenuItem>)}
      </TextField>
      <TextField size="small" label="New number" value={values.display} onChange={set('display')} inputProps={{ maxLength: 80, 'data-fact-display': '' }} />
      <SourceFields values={values} set={set} />
      <Box sx={row}>
        <Button size="small" variant="contained" disableElevation disabled={busy || !values.factId} onClick={() => onPress('save', values)} data-card-press="save">Save</Button>
        {cancel}
      </Box>
    </Shell>
  }
  if (card.state === 'ask') {
    return <Shell kind="fact-change" title={`Source for ${card.before?.display}`}>
      {card.label && <Typography variant="body2">{card.label}</Typography>}
      <Typography variant="caption" color="text.secondary" data-fact-status={card.before?.status}>{SOURCE_STATE[card.before?.status] || SOURCE_STATE.unsourced} · Source: {sourceLine(card.before?.source)}</Typography>
      <SourceFields values={values} set={set} />
      <Box sx={row}>
        <Button size="small" variant="contained" disableElevation disabled={busy || (!values.sourceUrl.trim() && !values.sourceTitle.trim())} onClick={() => onPress('confirm', values)} data-card-press="confirm">Confirm source</Button>
        {cancel}
      </Box>
    </Shell>
  }
  const { before = {}, after = {} } = card
  const confirmed = after.status === 'sourced'
  return <Shell kind="fact-change" title={card.outcome === 'suggested' ? 'Fact change suggested' : 'Fact changed'}>
    {card.label && <Typography variant="body2">{card.label}</Typography>}
    <Typography variant="body2" data-fact-before={before.display} data-fact-after={after.display}><b>{before.display}</b> → <b>{after.display}</b></Typography>
    <Typography variant="caption" color="text.secondary">Source: {sourceLine(before.source)} → {sourceLine(after.source)}</Typography>
    <Typography variant="caption" sx={{ fontWeight: 700, color: confirmed ? 'success.main' : 'warning.main' }} data-fact-status={after.status}>{SOURCE_STATE[after.status] || SOURCE_STATE.unsourced}</Typography>
    {!confirmed && <>
      <SourceFields values={values} set={set} />
      <Box sx={row}>
        <Button size="small" variant="contained" disableElevation disabled={busy || (!values.sourceUrl.trim() && !values.sourceTitle.trim())} onClick={() => onPress('confirm', { ...values, factId: card.factId })} data-card-press="confirm">Confirm source</Button>
      </Box>
    </>}
  </Shell>
}

// Re-lay out from facts, by words: a suggestion on the slate (infographics.relayout), kept or discarded there.
export function InfographicRelayoutCard({ card }) {
  return <Shell kind="infographic-relayout" title="Re-lay out from facts">
    {card.detail && <Typography variant="body2" data-relayout-outcome={card.outcome}>{card.detail}</Typography>}
    <Typography variant="caption" color="text.secondary">Your slate stays as it is until you keep the suggestion on it.</Typography>
  </Shell>
}

// Until U1's ConnectCard lands: the tool, and Connect, which opens its sign-in on the Integrations page (the person's click).
export function ConnectCardFallback({ card }) {
  return <Shell kind="connect" title={`Connect ${card.name}`}>
    <Typography variant="body2">Sign in to {card.name} to let Slatebox use it. You approve what it can do.</Typography>
    <Box sx={row}><Button size="small" variant="contained" disableElevation href={card.url} target="_blank" rel="noopener" data-card-press="connect">Connect {card.name}</Button></Box>
  </Shell>
}

export function LinkCard({ card }) {
  return <Box data-chat-card="link" sx={{ ...row, mt: 0.5 }}><Button size="small" href={card.href} data-card-link="">{card.label}</Button></Box>
}

export const FACILITATION_CARDS = {
  'vote-timer': VoteTimerCard,
  'private-round': PrivateRoundCard,
  comment: CommentCard,
  comments: CommentsCard,
  versions: VersionsCard,
  confirm: ConfirmCard,
  trash: TrashCard,
  'project-picker': ProjectPickerCard,
  'linear-bind': LinearBindCard,
  'sign-off': SignOffCard,
  evidence: EvidenceCard,
  'settings-changed': SettingsChangedCard,
  'undo-redo': UndoRedoCard,
  'recipe-status': RecipeStatusCard,
  'repo-sync': RepoSyncCard,
  publish: PublishCard,
  'brand-preview': BrandPreviewCard,
  'fact-change': FactChangeCard,
  'infographic-relayout': InfographicRelayoutCard,
  link: LinkCard,
}
