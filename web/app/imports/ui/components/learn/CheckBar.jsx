// A knowledge check on the canvas (Slatebox Learn): a small strip like the course bar, never over the notes. The
// question itself is the board on the canvas (its title, its columns and the learner's own chips, which they drag);
// where a board's name would cut it (a phone, a long question), the strip asks it whole (check.question);
// the strip says which question it is and what is left to answer, turns the questions (Previous question / Next
// question, labeled buttons; a question done turns to the next by itself), submits the attempt once every question has
// an answer, and once graded says the score, whether it passed, and the question's sentence (right or not quite, and
// why) with Try again. An answer on a course board of columns graded not quite right says so at once (a short line,
// shaken once, said aloud) and the learner just moves a chip again: no Try again button there (check.retry). So does a
// round 2 board (a timeline, a ranking, a tree, a flow): its released truth comes off with the next move. An estimate
// with its truth on the board is answered once by design: "Answered: here's the truth.", and no button (check.once).
// `check` is useComponentTaking's answer. `palette` ({ bg, bg2, ink, accent }, a course slate's era): the strip wears
// it, so it reads on a dark course slate as the board does. `docked` (a course slate): the strip is a band edge to edge
// under the course bar, its words centered, the same height whatever it says (its sentence row is always kept), and it
// tells the host its height (onHeight) so the camera frames the stop below it: it never covers the board or a note
// beside it.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Tooltip from '@mui/material/Tooltip'
import VolumeUpIcon from '@mui/icons-material/VolumeUp'
import VolumeOffIcon from '@mui/icons-material/VolumeOff'
import { onSoundsChange, setSoundsOn, soundsOn } from '../../delight/sounds'
import { checkStripWords, firstHint, PRACTICE_WORDS, questionHint, questionSentence, VISITOR_WORDS } from '../../../api/common/learn/check-taking.mjs'
import { ONCE_WORDS } from '../../../api/common/learn/component-taking.mjs'
import { assessmentWords, nextAttemptWord } from '../../../api/common/learn/assessment.mjs'
import { useNavigate } from '../../router'
import CheckKeys from './CheckKeys'
import Round2Keys from './Round2Keys'
import { checkQuestionId } from './learnStripsClear.mjs'
import { round2KeyMode } from '../../../api/common/learn/round2-keyboard.mjs'
import { FOCUS_RING_VAR, focusRingColor } from '../../../api/common/learn/key-focus.mjs'

// A focused control on the strip (Submit, Try again, the question turns, the sounds switch) wears a solid ring, 3px,
// that stands out 3:1 against the strip: the era's ring color (key-focus.mjs focusRingColor, set on the strip as
// --sb-focus-ring), else the theme's own on the white strip. MUI's own focus is only a faint ripple (TEST keyboard walk
// K1, 2026-12-06: Submit looked the same focused and not).
export const FOCUS_RING = {
  '&.Mui-focusVisible, &:focus-visible': {
    outline: '3px solid', outlineColor: (theme) => `var(${FOCUS_RING_VAR}, ${theme.palette.primary.main})`, outlineOffset: 2,
  },
}

// Sounds for the check (and every component that celebrates): off until the person turns them on, one setting for all.
function SoundsToggle() {
  const [on, setOn] = React.useState(soundsOn)
  React.useEffect(() => onSoundsChange(setOn), [])
  const label = on ? 'Turn sounds off' : 'Turn sounds on'
  return (
    <Tooltip title={label}>
      <IconButton size="small" aria-label={label} aria-pressed={on} data-check-sounds={on ? 'on' : 'off'} onClick={() => setSoundsOn(!on)} sx={{ p: 0.5, ...FOCUS_RING }}>
        {on ? <VolumeUpIcon fontSize="small" /> : <VolumeOffIcon fontSize="small" />}
      </IconButton>
    </Tooltip>
  )
}

// The era's colors on the strip: its second ground, its ink, its accent for the edge and the buttons.
const worn = (p) => ({
  [FOCUS_RING_VAR]: focusRingColor(p) || undefined,
  bgcolor: p.bg2, color: p.ink, borderColor: p.accent, boxShadow: '0 2px 10px rgba(0,0,0,0.35)',
  '& .MuiButton-root': { color: p.ink }, '& .MuiButton-contained': { bgcolor: p.accent, color: p.bg }, '& .MuiButton-outlined': { borderColor: p.accent },
  '& .MuiIconButton-root': { color: p.ink }, '& [data-check-said]': { color: p.ink }, '& [data-check-wait]': { color: p.ink, opacity: 0.8 },
  // a turned-off arrow or button stays visible on a dark ground (the theme's grey would vanish into it)
  '& .MuiButton-root.Mui-disabled, & .MuiIconButton-root.Mui-disabled': { color: p.ink, opacity: 0.38 },
})

// The not-quite line shakes once, side to side (never with reduced motion: then it only appears, in the error color).
const SHAKE = {
  '@keyframes sbpCheckShake': { '0%,100%': { transform: 'translateX(0)' }, '20%,60%': { transform: 'translateX(-6px)' }, '40%,80%': { transform: 'translateX(6px)' } },
  animation: 'sbpCheckShake 360ms ease-in-out 1',
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}
// Seen by a screen reader only (the not-quite line is said through it once per answer; an estimate answered once
// says "Answered: here's the truth." through it).
const HIDDEN = { position: 'absolute', width: 1, height: 1, p: 0, m: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

/**
 * The grade's own sentence after the not-quite words: its "Not quite." (a round 2 grade's "Close.") is said once, by
 * the strip's own line.
 */
export function wrongLine(wrong, graded = '') {
  if (!wrong?.text) return ''
  const rest = String(graded || '').replace(/^(Question \d+: )?(not quite|close)\.\s*/i, '').trim()
  return rest ? `${wrong.text} ${rest}` : wrong.text
}

/**
 * A badge check's attempt as graded whole (assessment.mjs): its check group's score once every board is answered, or an
 * era check board's own once submitted. → { percent, passed } or null while nothing is graded.
 */
export function assessmentVerdict(attempt) {
  if (attempt?.state !== 'submitted') return null
  const g = attempt.group
  if (g?.complete && Number.isFinite(g.percent)) return { percent: g.percent, passed: g.passed === true }
  if (Number.isFinite(attempt.score) && Number.isFinite(attempt.max) && attempt.max > 0) return { percent: Math.round((attempt.score / attempt.max) * 100), passed: attempt.correct === true }
  return null
}

/** An estimate answered once: "Answered: here's the truth.", then the grade's own words (how close the guess was). */
export function onceLine(graded = '') {
  const rest = String(graded || '').replace(/^Question \d+: /, '').trim()
  return rest ? `${ONCE_WORDS.line} ${rest.charAt(0).toUpperCase()}${rest.slice(1)}` : ONCE_WORDS.line
}

/** Nobody is signed in: the strip's one strong button, to answer as a guest, or to sign in and come back to this slate. */
function VisitorButton({ visitor, busy, sx }) {
  const navigate = useNavigate()
  return visitor.guest
    ? <Button size="small" variant="contained" disableElevation disabled={busy} sx={sx} data-check-visitor="guest" onClick={visitor.answer}>{VISITOR_WORDS.guest}</Button>
    : <Button size="small" variant="contained" disableElevation sx={sx} data-check-visitor="sign-in" onClick={() => navigate(`/login?slate=${encodeURIComponent(visitor.shareId)}`)}>{VISITOR_WORDS.signIn}</Button>
}

// keys: the keyboard answer row may show (false while the camera is still on an approach beat, before the board).
// name: which quiz this is, on a slate of several boards.
export default function CheckBar({ check, name = '', top = 12, palette = null, docked = false, onHeight = null, keys = true }) {
  const self = React.useRef(null)
  React.useEffect(() => {
    if (!onHeight || !self.current) return undefined
    const report = () => onHeight(Math.ceil(self.current.getBoundingClientRect().height))
    report()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(report)
    watch.observe(self.current)
    return () => watch.disconnect()
  }, [onHeight, check?.taking])
  if (!check?.taking) return null
  // group: a board of one question in a check group ({ index, of }: the strip names it as its card does); practice: a
  // board graded for feedback that counts toward nothing (it is checked, never submitted for a grade)
  const { attempt, index, count, qid, answered, busy, said, left = null, done = false, note = '', board = null, group = null, practice = false, wrong = null, retry = false, once = false } = check
  // a practice board's hint after a wrong try (with Review), or a badge check's attempt window (assessment.mjs)
  const { tip = null, assessment = null, visitor = null } = check
  const verdict = assessment ? assessmentVerdict(attempt) : null
  const submitted = attempt?.state === 'submitted'
  const open = attempt?.state === 'open'
  const several = count > 1
  const last = index >= count - 1
  // every question has an answer: Submit grades them (a check of several is never graded half answered)
  const ready = !several || (Array.isArray(left) ? left.length === 0 : answered >= count)
  // Graded: the question's sentence. Open: the turn just made, else how to answer the question shown (a round 2 board:
  // how its own drag answers, check.hint).
  const hint = open && !done ? check.hint || questionHint(board, qid, { count, last, practice }) : ''
  const graded = questionSentence(attempt, qid, { count, group, practice })
  // a not-quite answer leads with what to do next; an estimate answered once with "Answered: here's the truth."
  let line = graded
  // a badge check: its score once graded whole, the attempts left or when the next opens, and its rules before a start;
  // never a hint, never which piece is right
  if (assessment) line = verdict || assessment.locked || (open && answered === 0) ? assessmentWords(assessment, { graded: verdict }) : graded
  else if (wrong) line = wrongLine(wrong, graded)
  else if (once) line = onceLine(graded)
  const sentence = line || note || hint || (visitor && !visitor.guest ? VISITOR_WORDS.why : '') || (open && answered === 0 ? firstHint(practice) : '')
  // said aloud once per answer (the role=status region below): the not-quite words, or the answered-once line
  let spoken = null
  if (wrong) spoken = <span key={wrong.n}>{wrong.text}</span>
  else if (once) spoken = <span>{ONCE_WORDS.line}</span>
  // on a phone the how-to line is left out: the board's own instruction line says it, and the strip's second and third
  // rows pushed the stop down a quarter of the screen. A grade, a turn just made or a refusal still shows.
  const hintOnly = !visitor && !said && !graded && !note && !(assessment && line)
  const phoneLine = { '@media (max-width: 599.95px)': { display: 'none' } }
  // a course stop (the docked strip) at any width: its board says how to answer right under the question, so the strip
  // keeps the how-to line for a screen reader only and never shows the instruction twice
  const howTo = hintOnly && !wrong ? (docked ? HIDDEN : phoneLine) : null
  const control = { size: 'small', disabled: busy || !attempt, sx: { minWidth: 0, px: 1, height: 28, textTransform: 'none', ...FOCUS_RING } }
  // the question controls: large, labeled in words, reached by Tab like any button
  const turnSx = { minWidth: 0, px: 1.5, height: docked ? 36 : 30, fontSize: docked ? 15 : 13, fontWeight: 600, textTransform: 'none', whiteSpace: 'nowrap', ...FOCUS_RING }
  // the way on is the strong button: Next question while this one is answered and others are left, else Submit
  const nextLeads = several && open && !last && !ready && (done || answered > 0)
  const place = docked
    // docked: a band edge to edge under the course bar (its words centered), so nothing beside the stop shows around it
    ? { top, left: 0, right: 0, minHeight: 56, px: 2, py: 0.75, justifyContent: 'center', borderRadius: 0, borderStyle: 'solid', borderWidth: '1.5px 0' }
    : { top, left: 12, minHeight: 32, px: 1, py: 0.25, borderRadius: 1.5, maxWidth: 'calc(100% - 24px)', border: '1px solid rgba(45,108,223,0.35)' }
  const review = check.review ? <Button size="small" variant="outlined" sx={{ minWidth: 0, px: 1.25, height: 28, textTransform: 'none', fontWeight: 600, ...FOCUS_RING }} data-check-review="" onClick={check.review}>Review</Button> : null
  return (
    <Box ref={self} role="group" aria-label="Knowledge check" data-check-bar={qid || ''} data-check-docked={docked ? '' : undefined}
      sx={{ position: 'absolute', zIndex: 6, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5,
        bgcolor: 'rgba(255,255,255,0.96)', boxShadow: '0 1px 3px rgba(0,0,0,0.08)', ...place,
        ...(palette?.bg2 && worn(palette)) }}>
      {name && <Box component="span" dir="auto" data-check-name="" sx={{ flexBasis: '100%', px: 0.5, pt: 0.25, fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' }}>{name}</Box>}
      {check.question && (
        <Box component="p" role="heading" aria-level={2} id={checkQuestionId(check.boardId)} dir="auto" data-check-question="" sx={{ flexBasis: '100%', m: 0, px: 0.5, pt: 0.5, fontSize: 16, fontWeight: 600, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
          {check.question}
        </Box>
      )}
      {several && <Button size="small" variant="outlined" sx={turnSx} disabled={busy || (!attempt && !visitor) || index === 0} aria-label="Previous question" data-check-prev="" onClick={() => check.turn(-1)}>‹ Previous question</Button>}
      <Box component="span" aria-live="polite" sx={{ fontSize: docked ? { xs: 14, sm: 15 } : 13, fontWeight: docked ? 600 : 400, mx: 0.5 }} data-check-status="">
        {checkStripWords({ index, count, attempt, answered, left, group, practice, once })}
      </Box>
      {several && <Button size="small" variant={nextLeads ? 'contained' : 'outlined'} disableElevation sx={turnSx} disabled={busy || (!attempt && !visitor) || last} aria-label="Next question" data-check-next="" onClick={() => check.turn(1)}>Next question ›</Button>}
      {visitor && <VisitorButton visitor={visitor} busy={busy} sx={{ ...turnSx, height: docked ? 36 : 30 }} />}
      {attempt && !submitted && (
        <Button {...control} sx={{ ...control.sx, px: 1.5, height: docked ? 36 : 28, fontWeight: 600 }} variant={ready ? 'contained' : 'outlined'} disableElevation data-check-submit="" data-check-ready={ready ? 'yes' : 'no'} data-check-practice={practice ? '' : undefined} onClick={check.submit}>{practice ? PRACTICE_WORDS.button : 'Submit'}</Button>
      )}
      {submitted && !retry && !once && <Button {...control} sx={{ ...control.sx, px: 1.5, height: docked ? 36 : 28, fontWeight: 600 }} variant={attempt?.correct === true ? 'outlined' : 'contained'} disableElevation data-check-again="" onClick={check.again}>{assessment && attempt?.correct == null ? 'Change answer' : 'Try again'}</Button>}
      {/* a badge check failed with attempts left: the next attempt starts from nothing, at its first question */}
      {assessment && verdict && !verdict.passed && !assessment.locked && check.nextAttempt && (
        <Button {...control} sx={{ ...control.sx, px: 1.5, height: docked ? 36 : 28, fontWeight: 600 }} variant="contained" disableElevation data-check-next-attempt="" onClick={check.nextAttempt}>{nextAttemptWord(assessment)}</Button>
      )}
      <SoundsToggle />
      {tip && check.explained && review}
      {(said || sentence || docked) && (
        <Box component="span" key={!said && wrong ? `wrong-${wrong.n}` : 'said'} sx={{ fontSize: docked ? 14 : 13, color: said || wrong ? 'error.main' : 'text.secondary', flexBasis: '100%', px: 0.5, pb: 0.25, textAlign: docked ? 'center' : 'left', minHeight: docked ? 20 : 0, ...(!said && wrong && { fontWeight: 600, ...SHAKE }), ...howTo }} data-check-said="" data-check-wrong={!said && wrong ? wrong.n : undefined} data-check-once={once ? '' : undefined}>
          {said || sentence}
        </Box>
      )}
      {/* a practice board's hint after a wrong try: a nudge, the stop that taught it, then which pieces are right; Review
          takes the camera to that stop and brings the learner back. With the board's own explanation on the slate the
          nudge has nothing to add: Review stands beside the score, and the strip keeps clear of the question */}
      {tip && !said && !check.explained && (
        <Box component="span" data-check-hint={tip.level} sx={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: docked ? 'center' : 'flex-start', gap: 1, px: 0.5, pb: 0.25, fontSize: docked ? 14 : 13 }}>
          <span>{tip.text}</span>
          {review}
        </Box>
      )}
      <Box component="span" role="status" aria-live="polite" aria-atomic="true" sx={HIDDEN} data-check-wrong-said="">
        {spoken}
      </Box>
      {!attempt && !visitor && !said && <Box component="span" sx={{ fontSize: 13, color: 'text.secondary' }} data-check-wait="">Opening your attempt…</Box>}
      {/* answering by keyboard: shows itself while it has focus (CheckKeys.jsx; a timeline, an estimate, a spectrum or a
          tree: Round2Keys.jsx, its markers along the line or its cards under the card they belong to) */}
      {keys && !visitor && (round2KeyMode(check.board) ? <Round2Keys check={check} /> : <CheckKeys check={check} />)}
    </Box>
  )
}
