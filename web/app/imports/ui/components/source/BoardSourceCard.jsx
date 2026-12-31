// Beside a board Slatebox made for this person: where its cards come from (tool-boards.mjs). A tool's board says what was
// read and lets them read it again or choose one organization or repository, or says plainly why it is empty, with the one
// press that helps; example cards are called examples, with one press that clears them; where the person's own are among them it only
// says that some may be made up. Cleared ones are one step of the canvas's undo history, with Undo beside what is said of them. Its owner only: the slate sends
// boardSource to nobody else. With cards on the board it is one line, so it covers none of them; its button opens the rest. Put away, it is a small button that brings it back. Loaded only with a slate that has one.
import React, { Suspense, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import CONSTANTS from '../../../api/common/constants'
import { EXAMPLE_WORDS, FILLED_WORDS, SOME_WORDS, sourceOf, sourceWords, untouched } from '../../../api/common/tool-boards.mjs'
import { lazyInside } from '../../common/guarded'
import useCanvasReserve from '../../common/useCanvasReserve'
import BalancedCard, { cardSurface } from '../cards/BalancedCard'
import { CornerDockItem, DOCK_ORDER } from '../CanvasCornerDock'

const ConnectCard = lazyInside(() => import('../chat-cards/ConnectCard'))
ConnectCard.what = 'Connecting your tool'
const M = CONSTANTS.methods.boardSource
const act = { textTransform: 'none', fontWeight: 600, minHeight: 36, px: 1.75 }
// a board kept up to date is read again when its owner opens the slate, not at each reload
const FRESH_MS = 10 * 60000
const FAILED = 'That could not be done just now. Try again.'
const quiet = { display: 'block', mt: 0.75, fontSize: 13, color: 'text.secondary' }

// never taller than the room between the header and the corner's own buttons: its words scroll, its title, its X and its buttons stay
const TALL = {
  width: 320, maxWidth: 'min(100%, calc(100vw - 32px))', maxHeight: 'max(220px, calc(100dvh - 320px))', display: 'flex', flexDirection: 'column',
  '& > *': { flexShrink: 0 }, '& > [data-sb-card-body]': { flex: '0 1 auto', minHeight: 0, overflowY: 'auto', mx: '-6px', px: '6px' },
}

// failed: the read before the one that did not work
const ago = (at, failed, now = Date.now()) => {
  const minutes = Math.floor((now - new Date(at).getTime()) / 60000), read = failed ? 'Last read' : 'Read'
  if (!Number.isFinite(minutes)) return ''
  if (minutes < 1) return failed ? 'Last read a moment ago.' : 'Read just now.'
  if (minutes < 60) return `${read} ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago.`
  return `${read} ${new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`
}

// with cards on the board: one line beside them, and the button that opens the rest. short: its few words and its button in one row
function SourceLine({ label, busy, onClose, button, short, children, ...press }) {
  const reserve = useCanvasReserve()
  return (
    <BalancedCard ref={reserve} variant="bar" kind="board-source" role="region" aria-label={label} data-board-source="" aria-busy={busy || undefined}
      onClose={onClose} closeLabel="Put this away" sx={{ width: 'max-content', maxWidth: 'min(520px, 100%, calc(100vw - 32px))' }}
      title={<Box component="span" role="status" aria-live="polite" sx={{ flex: short ? '1 1 auto' : '1 1 200px', minWidth: 0, fontSize: 14, lineHeight: '20px' }}>{children}</Box>}
      actions={button ? <Button size="small" variant="outlined" sx={act} {...press}>{button}</Button> : null} />
  )
}

// their own cards and maybe made-up ones: one line, and its X puts it away for good
function SomeLine({ language, busy, error, onClose }) {
  const reserve = useCanvasReserve()
  return (
    <BalancedCard ref={reserve} variant="bar" kind="board-source" role="region" aria-label="About these cards" data-board-source="" data-source-some="" aria-busy={busy || undefined}
      onClose={onClose} closeLabel="Put this away" sx={{ width: 'max-content', maxWidth: 'min(520px, 100%, calc(100vw - 32px))' }}
      title={<Box component="span" role="status" aria-live="polite" lang={language} sx={{ flex: '1 1 200px', minWidth: 0, fontSize: 14, lineHeight: '20px' }}>{SOME_WORDS[language] ?? SOME_WORDS.en}</Box>}>
      {error && <span role="alert" data-board-source-error="">{error}</span>}
    </BalancedCard>
  )
}

function SourceCard({ label, busy, error, onClose, actions, children, below = null }) {
  const reserve = useCanvasReserve()
  return (
    <BalancedCard ref={reserve} kind="board-source" dense role="region" aria-label={label} data-board-source="" aria-busy={busy || undefined}
      onClose={onClose} closeLabel="Put this away" title={label} actions={actions} sx={TALL}>
      <span role="status" aria-live="polite">{children}</span>
      {error && <span role="alert" data-board-source-error=""> {error}</span>}
      {below}
    </BalancedCard>
  )
}

function ToolCard({ shareId, boardId, source: stored, onRead, onClose }) {
  // a guest who signed up since: the next step is to connect the tool
  const source = stored.state === 'sign_up' && Meteor.user()?.isAnonymous !== true ? { ...stored, state: 'connect' } : stored
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [more, setMore] = useState(false)
  // the switch as it was just pressed, while the read it starts is on its way
  const [pressed, setPressed] = useState(null)
  const { name, state, scopes = [], scopeKind, scope = null } = source
  const said = sourceWords(source)
  const reached = state === 'filled' || state === 'none'
  const read = async (chosen, keep) => {
    if (busy) return
    setBusy(true)
    setError('')
    if (keep !== undefined) setPressed(keep)
    try {
      const out = await Meteor.callAsync(M.read, { shareId, boardId, ...(chosen !== undefined && { scope: chosen }), ...(keep !== undefined && { keep }) })
      setConnecting(false)
      onRead(out.source)
    } catch (err) {
      setError(err?.error === 'not_here' ? err.reason : FAILED)
    } finally {
      setBusy(false)
      setPressed(null)
    }
  }
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    if (source.keep && !(Date.now() - new Date(source.readAt ?? 0).getTime() < FRESH_MS)) read()
  }, [])
  const readWords = ['filled', 'none'].includes(state) ? FILLED_WORDS.read : state === 'failed' ? FILLED_WORDS.retry : FILLED_WORDS.first(name)
  const asks = scopeKind && scopes.length > 1 && ['filled', 'none', 'failed'].includes(state)
  const leave = said.act === 'integrations' || state === 'sign_in'
  const signUp = said.act === 'signup'
  if (state === 'filled' && !more) return (
    <SourceLine label={`From your ${name}`} busy={busy} onClose={onClose} aria-expanded={false} data-source-more="" onClick={() => setMore(true)} button={asks ? FILLED_WORDS.which[scopeKind] : FILLED_WORDS.more}>
      {said.text} {FILLED_WORDS.privateHere}
    </SourceLine>
  )
  // cards from an earlier look are still there: they stay uncovered too
  if (state === 'failed' && source.held > 0 && !more) return (
    <SourceLine label={`From your ${name}`} busy={busy} onClose={onClose} aria-disabled={busy || undefined} data-source-read="" onClick={() => read()} button={busy ? `Reading your ${name}…` : FILLED_WORDS.retry}>
      {said.text}{error && ` ${error}`}
    </SourceLine>
  )
  return (
    <SourceCard label={`From your ${name}`} busy={busy} error={error} onClose={onClose}
      actions={said.act && <>
        {state === 'connect' && !connecting && <Button size="small" variant="contained" sx={act} data-source-connect="" onClick={() => setConnecting(true)}>{FILLED_WORDS.connect(name)}</Button>}
        {leave && <Button size="small" variant="contained" sx={act} data-source-integrations="" component="a" href="/integrations" target="_blank" rel="noopener">
          {state === 'sign_in' ? FILLED_WORDS.signIn(name) : FILLED_WORDS.integrations}</Button>}
        {signUp && <Button size="small" variant="contained" sx={act} data-source-signup="" component="a" href="/signup">{FILLED_WORDS.signUp}</Button>}
        {!signUp && <Button size="small" variant={state === 'connect' || leave ? 'text' : state === 'filled' ? 'outlined' : 'contained'} sx={act} aria-disabled={busy || undefined} data-source-read="" onClick={() => read()}>
          {busy ? `Reading your ${name}…` : state === 'connect' || leave ? FILLED_WORDS.retry : readWords}</Button>}
      </>}
      below={<>
        {asks && (
          <Box sx={{ mt: 1 }}>
            <Box component="span" id={`source-which-${boardId}`} sx={{ fontSize: 13, fontWeight: 600 }}>{FILLED_WORDS.which[scopeKind]}</Box>
            <Box role="radiogroup" aria-labelledby={`source-which-${boardId}`} sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 0.5 }}>
              {[{ key: null, label: FILLED_WORDS.all }, ...scopes].map((item) => (
                <Chip key={item.key ?? ''} size="small" clickable role="radio" aria-checked={scope === item.key} color={scope === item.key ? 'primary' : 'default'} variant={scope === item.key ? 'filled' : 'outlined'}
                  label={item.count ? `${item.label} (${item.count})` : item.label} data-source-scope={item.key ?? ''} onClick={() => { if (scope !== item.key) read(item.key) }} sx={{ maxWidth: '100%' }} />
              ))}
            </Box>
          </Box>
        )}
        {connecting && <Box sx={{ mt: 1 }}><Suspense fallback={null}><ConnectCard intent={{ intent: 'connect.vendor', args: { cardId: source.ref, vendor: name } }} onSettled={() => read()} /></Suspense></Box>}
        {state === 'filled' && <Box component="span" sx={quiet}>{FILLED_WORDS.moves(name)} {FILLED_WORDS.private}</Box>}
        {(reached || (source.keep && state === 'failed')) && (
          <Box sx={{ mt: 0.75 }}>
            <FormControlLabel sx={{ ml: -0.5, mr: 0, gap: 0.5, minHeight: 36, '& .MuiFormControlLabel-label': { fontSize: 13, fontWeight: 600 } }} label={FILLED_WORDS.keep}
              control={<Switch size="small" checked={pressed ?? source.keep === true} onChange={(e) => read(undefined, e.target.checked)}
                slotProps={{ input: { 'data-source-keep': '', 'aria-disabled': busy || undefined, 'aria-describedby': `source-keep-${boardId}` } }} />} />
            <Box component="span" id={`source-keep-${boardId}`} sx={{ ...quiet, mt: 0 }}>{FILLED_WORDS.keeps(name)}</Box>
          </Box>
        )}
      </>}>
      {said.text}{source.readAt && (reached || source.held > 0) && ` ${ago(source.readAt, !reached)}`}
    </SourceCard>
  )
}

// Several boards' changes as one step: the same press takes them back, all of them. One refused for now stays to be tried again.
const together = (steps, which, done) => async () => {
  const all = []
  for (const step of steps) all.push(await step[which]())
  const keep = all.some((one) => one.keep), ok = !keep && all.some((one) => one.ok)
  if (ok) done()
  return { ok, message: all.find((one) => one.message)?.message ?? null, ...(keep && { keep }) }
}

/** shareId: the slate. sources: its options.boardSource. boards: as the page draws them (useWorkshopOnCanvas). slate(): the canvas. */
export default function BoardSourceCard({ shareId, sources, boards = [], slate = () => null }) {
  const [now, setNow] = useState(sources || {})
  // a board made on this page (Ask Slatebox, the start conversation) brings its own
  useEffect(() => { setNow(sources || {}) }, [sources])
  const [away, setAway] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // what the last clearing said, and its step while it can be taken back: { words, step }
  const [cleared, setCleared] = useState(null)
  const entries = Object.entries(now).filter(([, source]) => source)
  // (offered while the board holds one that nobody has worked on: cleared, it is not, and an Undo brings it back)
  const examples = entries.filter(([id, source]) => source.from === 'examples' && !source.some && untouched(source, boards.find((board) => board.boardId === id && board.ready)?.model).length > 0)
  const some = entries.find(([, source]) => source.from === 'examples' && source.some)?.[1].some
  const tools = entries.filter(([, source]) => source.from === 'tool')
  if (!examples.length && !some && !tools.length && !cleared) return null
  const put = (key, value) => setAway((held) => ({ ...held, [key]: value }))

  // the cards that went, of all boards, as one step of this person's history
  const say = (changes) => {
    const words = EXAMPLE_WORDS.cleared(changes.reduce((sum, { gone }) => sum + gone.length, 0))
    const steps = changes.map((change) => boards.find((board) => board.boardId === change.boardId)?.stepOf?.(change)).filter(Boolean)
    const step = { label: EXAMPLE_WORDS.step, undo: together(steps, 'undo', () => setCleared(null)), redo: together(steps, 'redo', () => setCleared({ words, step })) }
    if (steps.length) slate()?.v2?.recordHostStep?.(step)
    setCleared({ words, step: steps.length ? step : null })
  }
  const takeBack = async () => {
    const { step } = cleared, history = slate()
    // (their newest step: the canvas's own Undo, so Redo has it too)
    if (history?.undoRedoState?.()?.undoLabel === step.label) { history.undo(); return }
    const { ok, message } = await step.undo()
    if (!ok && message) setCleared((was) => was && { ...was, words: message })
  }

  // mixed: the boards their own cards are on too, which are never cleared
  const answerExamples = async (keep, mixed = false) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const { cleared: changes = [] } = await Meteor.callAsync(M.examples, { shareId, keep, ...(mixed && { some: true }) })
      const goneFrom = (id) => changes.find((change) => change.boardId === id)?.gone ?? []
      setNow((held) => Object.fromEntries(Object.entries(held).map(([id, source]) => [id, source?.from !== 'examples' || Boolean(source.some) !== mixed ? source : sourceOf(source, goneFrom(id))])))
      if (!keep) say(changes)
    } catch {
      setError(FAILED)
    } finally {
      setBusy(false)
    }
  }
  const back = (key, label) => (
    <Button key={key} size="small" onClick={() => put(key, false)} data-board-source-back="" sx={{ ...cardSurface, ...act, px: 1.5, '&:hover': { bgcolor: 'background.paper' } }}>{label}</Button>
  )

  return (
    <CornerDockItem order={DOCK_ORDER.source}>
      {tools.map(([boardId, source]) => (away[boardId]
        ? back(boardId, `From your ${source.name}`)
        : <ToolCard key={boardId} shareId={shareId} boardId={boardId} source={source} onClose={() => put(boardId, true)}
            onRead={(fresh) => setNow((held) => ({ ...held, [boardId]: fresh }))} />
      ))}
      {cleared && (
        <SourceLine short label="About these cards" button={cleared.step && EXAMPLE_WORDS.undo} data-examples-undo="" onClick={takeBack} onClose={() => setCleared(null)}>{cleared.words}</SourceLine>
      )}
      {/* one card at a time: the examples' waits for the tool's */}
      {!tools.length && !cleared && examples.length > 0 && (away.examples ? back('examples', 'Example cards') : (
        <SourceCard label="Example cards" busy={busy} error={error} onClose={() => put('examples', true)}
          actions={<>
            <Button size="small" variant="contained" sx={act} aria-disabled={busy || undefined} data-examples-clear="" onClick={() => answerExamples(false)}>{EXAMPLE_WORDS.clear}</Button>
            <Button size="small" sx={act} aria-disabled={busy || undefined} data-examples-keep="" onClick={() => answerExamples(true)}>{EXAMPLE_WORDS.keep}</Button>
          </>}>
          {EXAMPLE_WORDS.text}
        </SourceCard>
      ))}
      {!tools.length && !cleared && !examples.length && some && <SomeLine busy={busy} error={error} language={some} onClose={() => answerExamples(true, true)} />}
    </CornerDockItem>
  )
}
