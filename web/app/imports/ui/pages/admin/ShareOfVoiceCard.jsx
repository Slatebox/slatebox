// Admin › Overview › Share of voice: how often the models in AI control name Slatebox when asked
// a fixed list of questions (server/agent-reach/sov-core.mjs). Every number is named out of answered:
// an ask that failed is not a "no", and the provider that failed is shown once with why and what to
// do. With web search (what people see today) comes first, apart from memory (fixed when a model was
// trained). Then each model, the last runs, who else is named, the sites the answers cite, and each
// question with who was named instead. Weekly on Slatebox Cloud; Run now any time there.
// Administrators only (the methods check again on the server).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'

const cardSx = (theme) => ({
  bgcolor: '#fffef8', border: '1px solid #e1e3d6', borderRadius: '14px', p: { xs: 2, sm: 2.5 }, minWidth: 0, gridColumn: { sm: '1 / -1' },
  ...theme.applyStyles('dark', { bgcolor: '#23362d', borderColor: '#3a5244' }),
})
// Small shares keep one decimal: 3 of 106 is 2.8%, not 3%.
const pct = (n, of) => {
  if (!of) return '–'
  const share = (n / of) * 100
  return `${share > 0 && share < 10 ? Math.round(share * 10) / 10 : Math.round(share)}%`
}
const outOf = (half) => (half?.answered ? `${half.mentioned} of ${half.answered}` : 'No answer')
const day = (at) => (at ? new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')

const rowSx = { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 2, py: 0.75, borderTop: '1px solid', borderColor: 'divider', '&:first-of-type': { borderTop: 0 } }
const numberSx = { fontWeight: 600, flex: 'none', fontVariantNumeric: 'tabular-nums' }
const Heading = ({ children }) => <Typography component="h4" variant="body2" sx={{ fontWeight: 650, mb: 0.5 }}>{children}</Typography>
const Note = ({ children, sx }) => <Typography variant="caption" color="text.secondary" component="p" sx={{ m: 0, ...sx }}>{children}</Typography>

function Half({ name, half, note, lead = false }) {
  return (
    <Box data-sov-half={name} sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover', border: '1px solid', borderColor: lead ? 'primary.main' : 'transparent', minWidth: 0 }}>
      <Typography component="h4" variant="body2" sx={{ fontWeight: 650 }}>{name}</Typography>
      <Typography component="div" sx={{ fontSize: 28, fontWeight: 750, lineHeight: 1.25, fontVariantNumeric: 'tabular-nums' }}>{pct(half?.mentioned, half?.answered)}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{half?.answered ? `${outOf(half)} answers named Slatebox` : half?.asked ? 'No answer in this run' : 'Not asked in this run'}</Typography>
      <Note sx={{ mt: 0.5 }}>{note}</Note>
    </Box>
  )
}

function Problems({ problems }) {
  return (
    <Alert severity="warning" variant="outlined" sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }} data-sov-problems="">
      <Typography component="h4" variant="body2" sx={{ fontWeight: 650 }}>Providers that did not answer</Typography>
      {problems.map((p) => (
        <Box key={p.provider} data-sov-problem={p.provider} sx={{ mt: 1, overflowWrap: 'anywhere' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.label}{p.asked ? `: ${p.failed} of ${p.asked} asks got no answer` : ''}</Typography>
          {p.reasons.map((r) => (
            <Box key={r.kind} sx={{ mt: 0.5 }}>
              <Typography variant="body2">{r.text} {r.fix}</Typography>
              {r.said && <Note>It said: {r.said}</Note>}
            </Box>
          ))}
        </Box>
      ))}
      <Note sx={{ mt: 1 }}>These are not counted in any number here.</Note>
    </Alert>
  )
}

function Models({ title, rows }) {
  if (!rows.length) return null
  return (
    <Box sx={{ mb: 1.5 }}>
      <Note sx={{ fontWeight: 600 }}>{title}</Note>
      {rows.map((p) => (
        <Box key={p.provider} sx={rowSx}>
          <Typography variant="body2" color="text.secondary" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{p.label.replace(/ with web search$/, '')} ({p.model})</Typography>
          <Typography variant="body2" sx={numberSx}>{outOf(p)}{p.meanPosition ? ` · place ${p.meanPosition}` : ''}</Typography>
        </Box>
      ))}
    </Box>
  )
}

function Runs({ trend }) {
  return (
    <Box component="table" data-sov-trend="" sx={{
      width: '100%', borderCollapse: 'collapse', fontSize: 14, fontVariantNumeric: 'tabular-nums',
      '& th, & td': { py: 0.75, px: 0, textAlign: 'right', fontWeight: 600 }, '& th': { color: 'text.secondary', fontSize: 12 },
      '& th:first-of-type': { textAlign: 'left' }, '& tbody th': { fontWeight: 400, fontSize: 14 }, '& tbody tr + tr': { borderTop: '1px solid', borderColor: 'divider' },
    }}>
      <thead><tr><th scope="col">Run</th><th scope="col">With web search</th><th scope="col">From memory</th></tr></thead>
      <tbody>
        {[...trend].reverse().slice(0, 8).map((run) => (
          <tr key={run.id}><th scope="row">{day(run.startedAt)}</th>{[run.summary?.web, run.summary?.memory].map((half, i) => <td key={i}>{half?.asked ? outOf(half) : 'Not asked'}</td>)}</tr>
        ))}
      </tbody>
    </Box>
  )
}

const namesUs = (site) => (site.ours ? 'our page' : site.names ? 'names Slatebox' : 'not known')
function Sites({ cited }) {
  if (!cited) return <Typography variant="body2" color="text.secondary">This run did not keep the pages its answers cite. The next run will.</Typography>
  if (!cited.sites.length) return <Typography variant="body2" color="text.secondary">No answer with web search gave its pages.</Typography>
  return (
    <>
      <Note>Answers citing each site, of {cited.answers} with web search, and whether it names Slatebox. We know that only when a cited page&apos;s title, address or quoted words do.</Note>
      <Box sx={{ display: 'grid', columnGap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, mt: 0.5 }}>
        {cited.sites.map((s) => (
          <Box key={s.site} sx={{ ...rowSx, '&:first-of-type': {} }} data-sov-site={s.site}>
            <Link href={s.url} target="_blank" rel="noopener noreferrer nofollow" variant="body2" color="inherit" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{s.site}</Link>
            <Typography variant="body2" sx={numberSx}>{s.answers} · <Box component="span" sx={{ fontWeight: 400 }}>{namesUs(s)}</Box></Typography>
          </Box>
        ))}
      </Box>
    </>
  )
}

function QuestionHalf({ name, half }) {
  if (!half?.asked) return null
  const instead = half.instead.slice(0, 5).map((c) => `${c.name} ${c.count}`).join(', ')
  return (
    <Typography variant="caption" component="p" color="text.secondary" sx={{ m: 0 }}>
      {name}: <Box component="span" sx={{ fontWeight: 650, color: half.mentioned ? 'primary.main' : 'text.primary' }}>{half.answered ? `${outOf(half)} named Slatebox` : 'no answer'}</Box>
      {instead && `. Named instead: ${instead}`}
    </Typography>
  )
}
const siteName = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }
const verdict = (a) => (a.error || !a.answer?.trim() ? 'no answer' : a.mentioned ? `Slatebox named, place ${a.position}` : 'Slatebox not named')

export default function ShareOfVoiceCard() {
  const [state, setState] = React.useState({ loading: true, view: null, error: null })
  const [editing, setEditing] = React.useState(null)
  const [message, setMessage] = React.useState(null)
  const [showAll, setShowAll] = React.useState(false)
  const load = React.useCallback(() => Meteor.callAsync(CONSTANTS.methods.admin.shareOfVoice)
    .then((view) => setState({ loading: false, view, error: null }), (error) => setState({ loading: false, view: null, error: error?.reason || 'Could not load share of voice.' })), [])
  React.useEffect(() => { load() }, [load])
  const view = state.view
  React.useEffect(() => {
    if (!view?.running) return undefined
    const timer = setInterval(load, 5000)
    return () => clearInterval(timer)
  }, [view?.running, load])

  const runNow = () => Meteor.callAsync(CONSTANTS.methods.admin.shareOfVoiceRun)
    .then(() => { setMessage({ severity: 'info', text: 'Asking every model now. This can take a while. This page updates when it is done.' }); load() }, (error) => setMessage({ severity: 'warning', text: error?.reason || 'Could not start a run.' }))
  const save = (questions) => Meteor.callAsync(CONSTANTS.methods.admin.shareOfVoiceQuestions, questions)
    .then(() => { setEditing(null); setMessage({ severity: 'success', text: questions === null ? 'Questions reset to the defaults.' : 'Questions saved. The next run asks them.' }); load() }, (error) => setMessage({ severity: 'warning', text: error?.reason || 'Could not save the questions.' }))

  const latest = view?.latest
  const summary = latest?.summary
  const answersTo = React.useMemo(() => {
    const map = new Map()
    for (const r of latest?.results || []) map.set(r.question, [...(map.get(r.question) || []), r])
    return map
  }, [latest])
  const questions = latest?.byQuestion || []
  const missing = summary ? summary.asked - summary.answered : 0

  return (
    <Box component="section" sx={cardSx} data-admin-card="Share of voice">
      <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1, mb: 1.5, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 700, lineHeight: 1.3 }}>Share of voice</Typography>
          <Typography variant="body2" color="text.secondary">How often the models in AI control name Slatebox when asked {view?.questions?.length ?? 50} questions people ask.</Typography>
        </Box>
        {view?.enabled && (
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button size="small" variant="outlined" onClick={() => setEditing(view.questions.join('\n'))}>Edit questions</Button>
            <Button size="small" variant="contained" disableElevation onClick={runNow} disabled={view.running || !view.providers.length} data-sov-run="">{view.running ? 'Running…' : 'Run now'}</Button>
          </Box>
        )}
      </Box>
      {state.error && <Alert severity="warning" variant="outlined">{state.error}</Alert>}
      {message && <Alert severity={message.severity} onClose={() => setMessage(null)} sx={{ mb: 1.5 }}>{message.text}</Alert>}
      {view && !view.enabled && <Typography variant="body2" color="text.secondary">Share of voice runs on Slatebox Cloud only.</Typography>}
      {view?.enabled && (
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, '& > *': { minWidth: 0 } }}>
          <Box sx={{ gridColumn: '1 / -1' }}>
            {summary && (
              <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 1fr)' }, mb: 1 }}>
                <Half lead name="With web search" half={summary.web} note="The closest to what people see today, when their assistant searches the web." />
                <Half name="From memory" half={summary.memory} note="What a model knew when it was trained. It changes only with new models." />
              </Box>
            )}
            <Typography variant="body2" color="text.secondary">
              {summary ? `Run of ${day(latest.startedAt)}.` : 'No run yet.'}
              {missing > 0 && ` ${missing} of ${summary.asked} asks got no answer and are not counted.`}
              {view.nextRunAt && ` Next weekly run ${day(view.nextRunAt)}.`}
            </Typography>
            {!view.providers.length && <Alert severity="info" variant="outlined" sx={{ mt: 1.5 }}>No model provider in AI control has a key and a chat model. Add one there to run.</Alert>}
          </Box>
          {view.problems?.length > 0 && <Box sx={{ gridColumn: '1 / -1' }}><Problems problems={view.problems} /></Box>}
          {summary && (
            <>
              <Box>
                <Heading>By model: answers that named Slatebox</Heading>
                <Models title="With web search" rows={summary.providers.filter((p) => p.web)} />
                <Models title="From memory" rows={summary.providers.filter((p) => !p.web)} />
              </Box>
              <Box>
                <Heading>Last runs: answers that named Slatebox</Heading>
                <Runs trend={view.trend} />
                <Box sx={{ mt: 2.5 }}>
                  <Heading>Also named, in all answers</Heading>
                  {summary.competitors.length > 0
                    ? <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>{summary.competitors.slice(0, 16).map((c) => <Chip key={c.name} size="small" variant="outlined" label={`${c.name} ${c.count}`} />)}</Box>
                    : <Typography variant="body2" color="text.secondary">Nobody else.</Typography>}
                </Box>
              </Box>
              <Box sx={{ gridColumn: '1 / -1' }}>
                <Heading>Most cited sites</Heading>
                <Sites cited={summary.cited} />
              </Box>
            </>
          )}
          {questions.length > 0 && (
            <Box sx={{ gridColumn: '1 / -1' }}>
              <Heading>By question</Heading>
              {(showAll ? questions : questions.slice(0, 6)).map((q) => (
                <Box component="details" key={q.question} data-sov-question="" sx={{ borderTop: '1px solid', borderColor: 'divider', py: 1 }}>
                  <Box component="summary" sx={{ cursor: 'pointer' }}>
                    <Typography variant="body2" component="span" sx={{ fontWeight: 600 }}>{q.question}</Typography>
                    <QuestionHalf name="With web search" half={q.web} />
                    <QuestionHalf name="From memory" half={q.memory} />
                  </Box>
                  {(answersTo.get(q.question) || []).map((a) => (
                    <Box key={a.provider} sx={{ mt: 1, pl: 1.5, borderLeft: '2px solid', borderColor: a.mentioned ? 'primary.main' : 'divider', overflowWrap: 'anywhere' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>{a.label} · {verdict(a)}</Typography>
                      {a.answer && <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{a.answer}</Typography>}
                      {a.citations?.length > 0 && (
                        <Note>Cites {a.citations.map((c, i) => <React.Fragment key={c.url}>{i > 0 && ', '}<Link href={c.url} title={c.title || undefined} target="_blank" rel="noopener noreferrer nofollow" color="inherit">{siteName(c.url)}</Link></React.Fragment>)}</Note>
                      )}
                    </Box>
                  ))}
                </Box>
              ))}
              {questions.length > 6 && <Button size="small" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Show fewer' : `Show all ${questions.length}`}</Button>}
            </Box>
          )}
        </Box>
      )}
      <Dialog open={editing !== null} onClose={() => setEditing(null)} fullWidth maxWidth="md">
        <DialogTitle>Questions to ask</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>One question per line, at most 80. Ask as a person would, without naming Slatebox.</Typography>
          <TextField multiline fullWidth minRows={12} maxRows={24} value={editing ?? ''} onChange={(e) => setEditing(e.target.value)} inputProps={{ 'aria-label': 'Questions, one per line' }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => save(null)}>Reset to defaults</Button>
          <Button onClick={() => setEditing(null)}>Cancel</Button>
          <Button variant="contained" disableElevation onClick={() => save((editing || '').split('\n'))}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
