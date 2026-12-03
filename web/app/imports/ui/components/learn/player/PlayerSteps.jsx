// Each kind of step the guided course player plays (course-script.mjs): chapters, exhibits, artifacts, videos, and the
// questions mixed in between (poll, confidence, predict, check, reflect, era check). A question never blocks Next; an
// answer goes to the learner's own records through onAnswer, never to a slate.
import React, { useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Slider from '@mui/material/Slider'
import TextField from '@mui/material/TextField'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import IconButton from '@mui/material/IconButton'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import { ArtifactCard, HeroScene, KitIcon, PullQuote, pillSx } from './playerParts'
import { boardQuestions, placementsFrom, questionChoices, videoEmbed } from '../../../../api/common/learn/course-script.mjs'

const kickerSx = (f) => ({ fontFamily: f.mono, fontSize: { xs: 12, md: 13 }, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--sb-accent)' })
const bodySx = (f) => ({ fontFamily: f.text, fontSize: { xs: 17, md: 20 }, lineHeight: 1.6, color: 'var(--sb-ink)' })
const primarySx = (f) => ({
  fontFamily: f.ui, fontWeight: 700, textTransform: 'none', borderRadius: 99, px: 3, py: 1.1, bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)',
  '&:hover': { bgcolor: 'var(--sb-accent2)' }, '&.Mui-disabled': { bgcolor: 'color-mix(in srgb, var(--sb-ink) 18%, transparent)', color: 'var(--sb-muted)' },
  '&:focus-visible': { outline: '3px solid var(--sb-ink)', outlineOffset: 2 },
})

/** The step's heading: focused when the step opens, so a screen reader starts here. */
function Heading({ id, children, f, sx }) {
  return <Typography id={id} component="h1" tabIndex={-1} data-step-heading="" sx={{ fontFamily: f.display, fontWeight: 800, color: 'var(--sb-ink)', outline: 'none', letterSpacing: '-0.01em', ...sx }}>{children}</Typography>
}

// ---- chapters, exhibits, sources ---------------------------------------------------------------------------------

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

export function ChapterStep({ step, era, f, headingId, counts, badge, onExplore }) {
  const text = (
    <Box sx={{ position: 'relative', display: 'grid', alignContent: 'center', gap: { xs: 2, md: 3 }, minWidth: 0 }}>
      {era?.span && !step.hero && <Typography aria-hidden="true" sx={{ position: 'absolute', right: { xs: -8, md: 0 }, top: { xs: 8, md: 24 }, fontFamily: f.display, fontWeight: 800, fontSize: { xs: 88, md: 220 }, lineHeight: 0.8, color: 'color-mix(in srgb, var(--sb-accent) 14%, transparent)', pointerEvents: 'none', userSelect: 'none' }}>{era.span.match(/\d{4}/)?.[0] || ''}</Typography>}
      {step.kicker && <Typography component="p" sx={kickerSx(f)}>{step.kicker}</Typography>}
      <Heading id={headingId} f={f} sx={{ fontSize: { xs: 44, sm: 64, md: 'clamp(64px, 7vw, 112px)' }, lineHeight: 0.98, maxWidth: '14ch' }}>{step.headline}</Heading>
      {step.body && <Typography sx={{ ...bodySx(f), maxWidth: '38em', color: 'var(--sb-muted)', fontSize: { xs: 18, md: 23 } }}>{step.body}</Typography>}
      {counts && (
        <Typography data-course-counts="" sx={{ fontFamily: f.mono, fontSize: 14, color: 'var(--sb-ink)', letterSpacing: '0.06em' }}>
          {[counts.moments && plural(counts.moments, 'moment', 'moments'), counts.artifacts && plural(counts.artifacts, 'source', 'sources'), counts.papers && plural(counts.papers, 'paper', 'papers'), counts.videos && plural(counts.videos, 'video', 'videos'), counts.questions && plural(counts.questions, 'question for you', 'questions for you')].filter(Boolean).join(' · ')}
        </Typography>
      )}
      {badge && (
        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, justifySelf: 'start', px: 1.5, py: 0.75, borderRadius: 99, border: '1px solid color-mix(in srgb, var(--sb-ink) 25%, transparent)' }}>
          <Box aria-hidden="true" sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: badge.color }} />
          <Typography sx={{ fontFamily: f.ui, fontSize: 14, color: 'var(--sb-ink)' }}>Earn the badge: {badge.name}</Typography>
        </Box>
      )}
      {step.slateRef && onExplore && <Box><Button variant="text" onClick={onExplore} sx={{ ...pillSx(f), border: 0, px: 0, color: 'var(--sb-muted)', textDecoration: 'underline', textUnderlineOffset: 4 }} data-explore-slate="">Explore the slate</Button></Box>}
    </Box>
  )
  return (
    <Box data-step-kind="chapter" sx={{ position: 'relative', minHeight: '100%', display: 'grid', alignItems: 'center', gap: { xs: 3, md: 6 }, py: { xs: 3, md: 6 }, gridTemplateColumns: { xs: '1fr', md: step.hero ? 'minmax(0, 7fr) minmax(0, 5fr)' : '1fr' } }}>
      {text}
      {step.hero && (
        <Box sx={{ position: 'relative', borderRadius: '999px 999px 24px 24px', overflow: 'hidden', aspectRatio: { xs: '2 / 1', md: '4 / 5' }, order: { xs: -1, md: 0 }, maxHeight: { xs: 180, md: 'none' }, boxShadow: '0 40px 80px -40px rgba(0,0,0,0.8)' }}>
          <HeroScene scene={step.hero.scene} alt={step.hero.alt} palette={era?.palette} />
          <Box aria-hidden="true" sx={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 50%, color-mix(in srgb, var(--sb-bg) 55%, transparent))' }} />
        </Box>
      )}
    </Box>
  )
}

export function ExhibitStep({ step, era, f, headingId, onRead, onExplore }) {
  return (
    <Box data-step-kind="exhibit" sx={{ display: 'grid', gap: { xs: 3, md: 5 }, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 6fr) minmax(0, 5fr)' }, alignItems: 'start', py: { xs: 2, md: 4 } }}>
      <Box sx={{ display: 'grid', gap: { xs: 2, md: 2.5 }, minWidth: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 2 }}>
          {step.when && <Typography aria-label={`In ${step.when}`} sx={{ fontFamily: f.display, fontWeight: 800, fontSize: { xs: 56, md: 96 }, lineHeight: 0.9, color: 'var(--sb-accent)' }}>{step.when.slice(0, 4)}</Typography>}
          <Typography component="p" sx={kickerSx(f)}>{era?.title}</Typography>
        </Box>
        <Heading id={headingId} f={f} sx={{ fontSize: { xs: 36, md: 'clamp(40px, 4.4vw, 68px)' }, lineHeight: 1.02 }}>{step.title}</Heading>
        <Box sx={{ position: 'relative', borderRadius: 3, overflow: 'hidden', aspectRatio: '2 / 1', boxShadow: '0 30px 60px -30px rgba(0,0,0,0.7)' }}>
          <HeroScene scene={step.hero?.scene} alt={step.hero?.alt} palette={era?.palette} />
          <Box aria-hidden="true" sx={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 55%, color-mix(in srgb, var(--sb-bg) 70%, transparent))' }} />
        </Box>
        {step.beforeAfter && (
          <Box data-before-after="" sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 1.5 }}>
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--sb-ink) 7%, transparent)' }}>
              <Typography sx={{ ...kickerSx(f), fontSize: 11, color: 'var(--sb-muted)' }}>Before</Typography>
              <Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)', fontSize: 16 }}>{step.beforeAfter.before}</Typography>
            </Box>
            <Typography aria-label="became" sx={{ fontFamily: f.display, fontSize: 32, color: 'var(--sb-accent)' }}>→</Typography>
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--sb-accent) 16%, transparent)' }}>
              <Typography sx={{ ...kickerSx(f), fontSize: 11 }}>After</Typography>
              <Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)', fontSize: 16 }}>{step.beforeAfter.after}</Typography>
            </Box>
          </Box>
        )}
      </Box>
      <Box sx={{ display: 'grid', gap: { xs: 2.5, md: 3 }, minWidth: 0 }}>
        <Box component="section" aria-label="What changed" sx={{ display: 'grid', gap: 0.75 }}>
          <Typography component="h2" sx={kickerSx(f)}>What changed</Typography>
          <Typography sx={{ ...bodySx(f), fontSize: { xs: 19, md: 22 } }}>{step.whatChanged}</Typography>
        </Box>
        {step.quote && <PullQuote quote={step.quote} f={f} />}
        <Box component="section" aria-label="Why it mattered" sx={{ display: 'grid', gap: 0.75, p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--sb-accent) 12%, transparent)', borderLeft: '3px solid var(--sb-accent2)' }}>
          <Typography component="h2" sx={{ ...kickerSx(f), color: 'var(--sb-accent2)' }}>Why it mattered</Typography>
          <Typography sx={{ ...bodySx(f), fontSize: { xs: 17, md: 18 } }}>{step.whyItMattered}</Typography>
        </Box>
        <Box component="section" aria-label="The artifacts" sx={{ display: 'grid', gap: 1.25 }}>
          <Typography component="h2" sx={kickerSx(f)}>{`The artifacts (${(step.artifacts || []).length})`}</Typography>
          {(step.artifacts || []).map((artifact) => <ArtifactCard key={artifact.url + artifact.title} artifact={artifact} f={f} onRead={onRead} compact />)}
        </Box>
        {onExplore && <Box><Button variant="text" onClick={onExplore} sx={{ ...pillSx(f), border: 0, px: 0, color: 'var(--sb-muted)', textDecoration: 'underline', textUnderlineOffset: 4 }} data-explore-slate="">Explore the slate</Button></Box>}
      </Box>
    </Box>
  )
}

export function ArtifactStep({ step, f, headingId, onRead }) {
  return (
    <Box data-step-kind="artifact" sx={{ display: 'grid', gap: 3, alignContent: 'center', minHeight: '100%', maxWidth: 820, mx: 'auto', py: 4 }}>
      <Typography component="p" sx={kickerSx(f)}>From the archive</Typography>
      <Heading id={headingId} f={f} sx={{ fontSize: { xs: 34, md: 56 }, lineHeight: 1.05 }}>{step.title}</Heading>
      {step.summary && <Typography sx={bodySx(f)}>{step.summary}</Typography>}
      <ArtifactCard artifact={{ ...step.artifact, summary: step.artifact.summary || step.summary }} f={f} onRead={onRead} />
    </Box>
  )
}

export function VideoStep({ step, f, headingId }) {
  const [playing, setPlaying] = useState(false)
  const embed = videoEmbed(step.media, { play: true })
  return (
    <Box data-step-kind="video" sx={{ display: 'grid', gap: { xs: 2, md: 2.5 }, alignContent: 'center', minHeight: '100%', maxWidth: { xs: 1100, md: 'min(1100px, calc((100vh - 360px) * 16 / 9))' }, mx: 'auto', width: '100%', py: { xs: 2, md: 3 } }}>
      <Typography component="p" sx={kickerSx(f)}>{`Watch · ${step.media.publisher}`}</Typography>
      <Heading id={headingId} f={f} sx={{ fontSize: { xs: 32, md: 52 }, lineHeight: 1.05 }}>{step.title}</Heading>
      <Box sx={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 3, overflow: 'hidden', bgcolor: '#000', boxShadow: '0 40px 80px -40px rgba(0,0,0,0.8)' }}>
        {playing && embed ? (
          <Box component="iframe" src={embed.src} title={step.media.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin" data-video-frame={embed.provider} sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
        ) : (
          <Box component="button" type="button" onClick={() => setPlaying(true)} disabled={!embed} data-video-play="" aria-label={`Play “${step.media.title}” from ${step.media.publisher}. It loads from ${embed?.provider === 'vimeo' ? 'Vimeo' : 'YouTube'} when you press play.`}
            sx={{ position: 'absolute', inset: 0, width: '100%', border: 0, cursor: 'pointer', display: 'grid', placeItems: 'center', color: 'var(--sb-ink)',
              background: 'radial-gradient(circle at 30% 30%, color-mix(in srgb, var(--sb-accent) 38%, transparent), transparent 60%), linear-gradient(135deg, var(--sb-bg2), var(--sb-bg))',
              '&:focus-visible': { outline: '4px solid var(--sb-accent)', outlineOffset: -4 } }}>
            <Box sx={{ display: 'grid', justifyItems: 'center', gap: 2, px: 3 }}>
              <Box sx={{ width: { xs: 72, md: 104 }, height: { xs: 72, md: 104 }, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)', boxShadow: '0 0 0 12px color-mix(in srgb, var(--sb-accent) 22%, transparent)' }}>
                <PlayArrowIcon sx={{ fontSize: { xs: 44, md: 64 } }} />
              </Box>
              <Typography sx={{ fontFamily: f.display, fontWeight: 600, fontSize: { xs: 18, md: 26 }, textAlign: 'center' }}>{step.media.title}</Typography>
              <Typography sx={{ fontFamily: f.ui, fontSize: 13, color: 'var(--sb-muted)' }}>Nothing loads from the video host until you press play.</Typography>
            </Box>
          </Box>
        )}
      </Box>
      {step.caption && <Typography sx={{ ...bodySx(f), color: 'var(--sb-muted)' }}>{step.caption}</Typography>}
      <Typography data-video-credit="" sx={{ fontFamily: f.ui, fontSize: 12, color: 'var(--sb-muted)' }}>
        {`Video: ${step.media.credit}. Embedded from ${step.media.publisher}'s official channel.`}{' '}
        <Box component="a" href={step.media.url} target="_blank" rel="noopener noreferrer" sx={{ color: 'var(--sb-muted)' }}>Watch at the source</Box>
      </Typography>
    </Box>
  )
}

// ---- the questions mixed into the presentation -------------------------------------------------------------------

/** A question's frame: kicker, prompt, the control, Submit and what came back. */
function Question({ kicker, step, f, headingId, children, canSubmit, onSubmit, busy, done, after, note }) {
  return (
    <Box data-step-kind={step.kind} sx={{ display: 'grid', gap: { xs: 2.5, md: 3 }, alignContent: 'center', minHeight: '100%', maxWidth: 820, mx: 'auto', width: '100%', py: { xs: 3, md: 5 } }}>
      <Typography component="p" sx={{ ...kickerSx(f), display: 'flex', alignItems: 'center', gap: 1 }}><KitIcon name="question" size={16} />{kicker}</Typography>
      <Heading id={headingId} f={f} sx={{ fontSize: { xs: 30, md: 'clamp(36px, 3.8vw, 56px)' }, lineHeight: 1.08 }}>{step.prompt || step.question?.prompt || step.title}</Heading>
      {children}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
        <Button variant="contained" disableElevation onClick={onSubmit} disabled={!canSubmit || busy} sx={primarySx(f)} data-step-submit="">{done ? 'Change my answer' : 'Submit'}</Button>
        {note && <Typography sx={{ fontFamily: f.ui, fontSize: 13, color: 'var(--sb-muted)' }}>{note}</Typography>}
      </Box>
      <Box aria-live="polite" data-step-feedback="">{after}</Box>
    </Box>
  )
}

/** Choices as big cards: one (radio) or several (checkbox), keyboard and screen-reader friendly. */
function Choices({ name, choices, value, onChange, multi = false, f, marks = null }) {
  const picked = (i) => (multi ? (value || []).includes(i) : value === i)
  const toggle = (i) => (multi ? onChange(picked(i) ? value.filter((v) => v !== i) : [...(value || []), i].sort((a, b) => a - b)) : onChange(i))
  return (
    <Box role={multi ? 'group' : 'radiogroup'} aria-label="Choices" sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: '1fr', sm: choices.length > 3 ? '1fr 1fr' : '1fr' } }}>
      {choices.map((choice, i) => (
        <Box key={choice} component="label" data-choice={i} sx={{
          display: 'flex', alignItems: 'center', gap: 1.5, p: { xs: 1.75, md: 2 }, borderRadius: 2, cursor: 'pointer',
          border: '2px solid', borderColor: picked(i) ? 'var(--sb-accent)' : 'color-mix(in srgb, var(--sb-ink) 22%, transparent)',
          bgcolor: picked(i) ? 'color-mix(in srgb, var(--sb-accent) 16%, transparent)' : 'color-mix(in srgb, var(--sb-ink) 4%, transparent)',
          transition: 'border-color 120ms, background-color 120ms', '&:focus-within': { outline: '3px solid var(--sb-accent)', outlineOffset: 2 },
        }}>
          <Box component="input" type={multi ? 'checkbox' : 'radio'} name={name} checked={picked(i)} onChange={() => toggle(i)}
            sx={{ accentColor: 'var(--sb-accent)', width: 20, height: 20, m: 0, flex: 'none' }} />
          <Typography sx={{ fontFamily: f.text, fontSize: { xs: 17, md: 19 }, color: 'var(--sb-ink)', flex: 1 }}>{choice}</Typography>
          {marks?.[i] && <Box sx={{ fontFamily: f.ui, fontSize: 12, color: 'var(--sb-accent)' }}>{marks[i]}</Box>}
        </Box>
      ))}
    </Box>
  )
}

const Verdict = ({ correct, f, children }) => (
  <Box sx={{ display: 'grid', gap: 1, p: 2, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--sb-ink) 7%, transparent)', borderLeft: '4px solid', borderColor: correct === false ? 'var(--sb-accent2)' : 'var(--sb-accent)' }}>
    {correct !== null && correct !== undefined && <Typography sx={{ fontFamily: f.ui, fontWeight: 700, color: correct ? 'var(--sb-accent)' : 'var(--sb-accent2)' }}>{correct ? 'Right.' : 'Not quite.'}</Typography>}
    {children}
  </Box>
)

export function PollStep({ step, f, headingId, answer, onAnswer, busy }) {
  const [value, setValue] = useState(answer?.answer ?? null)
  return (
    <Question kicker="Quick poll" step={step} f={f} headingId={headingId} canSubmit={value !== null} busy={busy} done={Boolean(answer)} onSubmit={() => onAnswer(value)}
      note="No right answer. Your answer helps the course's author see what people think."
      after={answer && <Verdict f={f}><Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)' }}>Your answer is in: {step.options[answer.answer]}.</Typography></Verdict>}>
      <Choices name={step.interactionId} choices={step.options} value={value} onChange={setValue} f={f} />
    </Question>
  )
}

export function ConfidenceStep({ step, f, headingId, answer, onAnswer, busy }) {
  const scale = step.scale || 5
  const [value, setValue] = useState(answer?.answer ?? Math.ceil(scale / 2))
  const marks = Array.from({ length: scale }, (_, i) => ({ value: i + 1, label: i === 0 ? step.labels[0] : i === scale - 1 ? step.labels[1] : String(i + 1) }))
  return (
    <Question kicker="How sure are you?" step={step} f={f} headingId={headingId} canSubmit busy={busy} done={Boolean(answer)} onSubmit={() => onAnswer(value)}
      after={answer && <Verdict f={f}><Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)' }}>{`Noted: ${answer.answer} of ${scale}. You'll see how it changes as you go.`}</Typography></Verdict>}>
      <Box sx={{ px: { xs: 2, md: 3 }, pt: 2 }}>
        <Slider value={value} min={1} max={scale} step={1} marks={marks} onChange={(_, v) => setValue(v)} aria-label={step.prompt}
          getAriaValueText={(v) => `${v} of ${scale}`} data-confidence=""
          sx={{ color: 'var(--sb-accent)', height: 8, '& .MuiSlider-markLabel': { fontFamily: f.ui, color: 'var(--sb-muted)', fontSize: { xs: 12, md: 14 } }, '& .MuiSlider-thumb': { width: 28, height: 28 }, '& .MuiSlider-thumb.Mui-focusVisible': { boxShadow: '0 0 0 8px color-mix(in srgb, var(--sb-accent) 30%, transparent)' } }} />
      </Box>
    </Question>
  )
}

export function PredictStep({ step, f, headingId, answer, onAnswer, busy }) {
  const [value, setValue] = useState(answer?.answer ?? null)
  return (
    <Question kicker="Predict, then see" step={step} f={f} headingId={headingId} canSubmit={value !== null} busy={busy} done={Boolean(answer)} onSubmit={() => onAnswer(value)}
      note={answer ? null : 'Make your guess. The answer shows once you submit.'}
      after={answer && <Verdict correct={answer.correct} f={f}><Typography sx={{ fontFamily: f.text, fontSize: 18, color: 'var(--sb-ink)' }}>{answer.reveal}</Typography></Verdict>}>
      <Choices name={step.interactionId} choices={step.choices} value={value} onChange={setValue} f={f} />
    </Question>
  )
}

export function CheckStep({ step, f, headingId, answer, onAnswer, busy }) {
  const multi = step.question.type === 'multi'
  const [value, setValue] = useState(answer?.answer ?? (multi ? [] : null))
  return (
    <Question kicker={multi ? 'Check yourself · pick all that fit' : 'Check yourself'} step={step} f={f} headingId={headingId} canSubmit={multi ? value.length > 0 : value !== null} busy={busy} done={Boolean(answer)} onSubmit={() => onAnswer(value)}
      after={answer && <Verdict correct={answer.correct} f={f}>{answer.explain && <Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)' }}>{answer.explain}</Typography>}</Verdict>}>
      <Choices name={step.interactionId} choices={questionChoices(step.question)} value={value} onChange={setValue} multi={multi} f={f} />
    </Question>
  )
}

export function ReflectStep({ step, f, headingId, answer, onAnswer, busy }) {
  const max = step.maxChars || 600
  const [value, setValue] = useState(answer?.answer ?? '')
  return (
    <Question kicker="Reflect" step={step} f={f} headingId={headingId} canSubmit={value.trim().length > 0} busy={busy} done={Boolean(answer)} onSubmit={() => onAnswer(value)}
      note="Private: only you can read this. The course's author sees only that you wrote something."
      after={answer && <Verdict f={f}><Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)' }}>Saved to your learning record.</Typography></Verdict>}>
      <TextField multiline minRows={4} value={value} onChange={(e) => setValue(e.target.value.slice(0, max))} inputProps={{ 'aria-label': step.prompt, maxLength: max, 'data-reflect': '' }}
        helperText={`${value.length} of ${max}`} FormHelperTextProps={{ sx: { color: 'var(--sb-muted)', fontFamily: f.ui } }}
        sx={{ '& .MuiInputBase-root': { fontFamily: f.text, fontSize: 18, color: 'var(--sb-ink)', bgcolor: 'color-mix(in srgb, var(--sb-ink) 6%, transparent)', borderRadius: 2 }, '& fieldset': { borderColor: 'color-mix(in srgb, var(--sb-ink) 30%, transparent)' }, '& .Mui-focused fieldset': { borderColor: 'var(--sb-accent) !important' } }} />
    </Question>
  )
}

// ---- the era check: the knowledge check's questions, answered in the player, graded on the server -----------------

export function EraCheckStep({ step, f, headingId, board, answer, onAnswer, busy, passMark }) {
  const questions = useMemo(() => boardQuestions(board), [board])
  const [answers, setAnswers] = useState(() => Object.fromEntries(questions.filter((q) => q.type === 'order').map((q) => [q.qid, [...q.cards]])))
  const [at, setAt] = useState(0)
  // an order question starts with its items as dealt: it counts as answered once the learner moves one
  const [touched, setTouched] = useState(() => new Set())
  if (!questions.length) {
    return (
      <Box data-step-kind="eraCheck" sx={{ display: 'grid', gap: 2, alignContent: 'center', minHeight: '100%', maxWidth: 820, mx: 'auto' }}>
        <Heading id={headingId} f={f} sx={{ fontSize: { xs: 32, md: 52 } }}>{step.title}</Heading>
        <Typography sx={bodySx(f)}>This check is not ready in the player yet. Keep going; it waits for you here.</Typography>
      </Box>
    )
  }
  const q = questions[Math.min(at, questions.length - 1)]
  const set = (value) => { setTouched((had) => new Set([...had, q.qid])); setAnswers((had) => ({ ...had, [q.qid]: value })) }
  const answered = questions.filter((x) => answers[x.qid] !== undefined && (x.type !== 'order' || touched.has(x.qid)) && (x.type !== 'multi' || answers[x.qid].length) && (x.type !== 'match' || Object.keys(answers[x.qid]).length)).length
  const sentence = answer?.perQuestion?.find((p) => p.qid === q.qid)?.sentence
  const move = (from, to) => {
    const list = [...answers[q.qid]]
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
    set(list)
  }
  return (
    <Box data-step-kind="eraCheck" sx={{ display: 'grid', gap: { xs: 2, md: 3 }, alignContent: 'center', minHeight: '100%', maxWidth: 860, mx: 'auto', width: '100%', py: { xs: 3, md: 5 } }}>
      <Typography component="p" sx={{ ...kickerSx(f), display: 'flex', alignItems: 'center', gap: 1 }}><KitIcon name="graduation" size={16} />{`${step.title} · pass mark ${passMark}%`}</Typography>
      <Typography sx={{ fontFamily: f.mono, fontSize: 13, color: 'var(--sb-muted)' }} data-check-place="">{`Question ${at + 1} of ${questions.length} · ${answered} answered`}</Typography>
      <Heading id={headingId} f={f} sx={{ fontSize: { xs: 28, md: 44 }, lineHeight: 1.1 }}>{q.prompt}</Heading>
      {(q.type === 'single' || q.type === 'truefalse') && <Choices name={q.qid} choices={q.labels} value={answers[q.qid] ?? null} onChange={set} f={f} />}
      {q.type === 'multi' && <Choices name={q.qid} choices={q.labels} value={answers[q.qid] || []} onChange={set} multi f={f} />}
      {q.type === 'order' && (
        <Box component="ol" aria-label="Put these in order, first at the top" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1 }}>
          {answers[q.qid].map((cardId, k) => (
            <Box component="li" key={cardId} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.25, borderRadius: 2, bgcolor: 'color-mix(in srgb, var(--sb-ink) 6%, transparent)', border: '1px solid color-mix(in srgb, var(--sb-ink) 20%, transparent)' }}>
              <Typography sx={{ fontFamily: f.mono, color: 'var(--sb-accent)', width: 40 }}>{q.labels[k]}</Typography>
              <Typography sx={{ fontFamily: f.text, fontSize: 18, color: 'var(--sb-ink)', flex: 1 }}>{q.chips.find((c) => c.id === cardId)?.label}</Typography>
              <IconButton aria-label={`Move ${q.chips.find((c) => c.id === cardId)?.label} up`} disabled={k === 0} onClick={() => move(k, k - 1)} sx={{ color: 'var(--sb-ink)' }}><ArrowUpwardIcon /></IconButton>
              <IconButton aria-label={`Move ${q.chips.find((c) => c.id === cardId)?.label} down`} disabled={k === answers[q.qid].length - 1} onClick={() => move(k, k + 1)} sx={{ color: 'var(--sb-ink)' }}><ArrowDownwardIcon /></IconButton>
            </Box>
          ))}
        </Box>
      )}
      {q.type === 'match' && (
        <Box sx={{ display: 'grid', gap: 1.25 }}>
          {q.chips.map((chip) => (
            <Box key={chip.id} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1, alignItems: 'center' }}>
              <Typography sx={{ fontFamily: f.text, fontSize: 18, color: 'var(--sb-ink)' }}>{chip.label}</Typography>
              <Box component="select" aria-label={`Match ${chip.label}`} value={answers[q.qid]?.[chip.id] ?? ''} onChange={(e) => set({ ...(answers[q.qid] || {}), [chip.id]: e.target.value === '' ? undefined : Number(e.target.value) })}
                sx={{ fontFamily: f.ui, fontSize: 16, p: 1.25, borderRadius: 2, bgcolor: 'var(--sb-bg2)', color: 'var(--sb-ink)', border: '1px solid color-mix(in srgb, var(--sb-ink) 30%, transparent)', '&:focus-visible': { outline: '3px solid var(--sb-accent)' } }}>
                <option value="">Choose…</option>
                {q.labels.map((labelText, k) => <option key={labelText} value={k}>{labelText}</option>)}
              </Box>
            </Box>
          ))}
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        {at > 0 && <Button onClick={() => setAt(at - 1)} sx={pillSx(f)} variant="outlined" data-check-previous="">Previous question</Button>}
        {at < questions.length - 1
          ? <Button onClick={() => setAt(at + 1)} sx={pillSx(f)} variant="outlined" data-check-next="">Next question</Button>
          : <Button variant="contained" disableElevation onClick={() => onAnswer({ placements: placementsFrom(questions, answers) })} disabled={busy || !answered} sx={primarySx(f)} data-step-submit="">{answer ? 'Submit again' : 'Submit the check'}</Button>}
      </Box>
      <Box aria-live="polite" data-step-feedback="">
        {answer && (
          <Verdict correct={answer.correct} f={f}>
            <Typography sx={{ fontFamily: f.ui, fontWeight: 700, color: 'var(--sb-ink)' }}>{`Score ${answer.score} of ${answer.max} (${answer.percent}%). ${answer.correct ? 'Passed.' : `The pass mark is ${passMark}%: try again whenever you like.`}`}</Typography>
            {sentence && <Typography sx={{ fontFamily: f.text, color: 'var(--sb-ink)' }}>{sentence}</Typography>}
          </Verdict>
        )}
      </Box>
    </Box>
  )
}

export function ExerciseStep({ step, f, headingId }) {
  return (
    <Box data-step-kind="exercise" sx={{ display: 'grid', gap: 2.5, alignContent: 'center', minHeight: '100%', maxWidth: 820, mx: 'auto', py: 4 }}>
      <Typography component="p" sx={{ ...kickerSx(f), display: 'flex', alignItems: 'center', gap: 1 }}><KitIcon name="users" size={18} />With your team</Typography>
      <Heading id={headingId} f={f} sx={{ fontSize: { xs: 34, md: 56 }, lineHeight: 1.05 }}>{step.title}</Heading>
      <Typography sx={bodySx(f)}>{step.prompt || 'This step is done together. A facilitator runs it as a live session; each person adds their own cards and votes in the session, and the course itself never changes.'}</Typography>
      <Typography sx={{ fontFamily: f.ui, fontSize: 14, color: 'var(--sb-muted)' }}>It is optional for the badge. Go on when you are ready.</Typography>
    </Box>
  )
}

/**
 * The close: the badge, what earning it takes, the learner's place, and a recap of the road walked, one band per era in
 * its own accent (its span, title and moments), beside the closing chapter's scene.
 */
export function FinaleStep({ step, f, headingId, badge, progress, eras = [], hero = null }) {
  const credential = progress?.credential
  return (
    <Box data-step-kind="finale" sx={{ minHeight: '100%', display: 'grid', alignItems: 'center', gap: { xs: 3, md: 6 }, py: { xs: 3, md: 6 }, gridTemplateColumns: { xs: '1fr', md: hero ? 'minmax(0, 7fr) minmax(0, 4fr)' : '1fr' } }}>
      <Box sx={{ display: 'grid', gap: { xs: 2.5, md: 3 }, alignContent: 'center', justifyItems: 'start', minWidth: 0 }}>
        <Box aria-hidden="true" sx={{ width: { xs: 88, md: 120 }, height: { xs: 88, md: 120 }, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)', boxShadow: '0 0 0 10px color-mix(in srgb, var(--sb-accent) 22%, transparent), 0 30px 60px -20px rgba(0,0,0,0.6)' }}>
          <KitIcon name="trophy" size={56} />
        </Box>
        {badge?.name && <Typography component="p" sx={kickerSx(f)}>{`The badge · ${badge.name}`}</Typography>}
        <Heading id={headingId} f={f} sx={{ fontSize: { xs: 40, md: 'clamp(56px, 6vw, 96px)' }, lineHeight: 1, maxWidth: '16ch' }}>{step.headline}</Heading>
        {step.body && <Typography sx={{ ...bodySx(f), color: 'var(--sb-muted)', maxWidth: '36em' }}>{step.body}</Typography>}
        {eras.length > 0 && (
          <Box component="ol" aria-label="The road you walked" data-finale-eras="" sx={{ listStyle: 'none', m: 0, p: 0, width: '100%', display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: `repeat(${eras.length}, minmax(0, 1fr))` } }}>
            {eras.map((e) => (
              <Box component="li" key={e.id} sx={{ p: 2, borderRadius: 2, borderTop: `4px solid ${e.accent}`, bgcolor: 'color-mix(in srgb, var(--sb-ink) 6%, transparent)' }}>
                <Typography sx={{ fontFamily: f.mono, fontSize: 13, color: e.accent, letterSpacing: '0.04em' }}>{e.span}</Typography>
                <Typography sx={{ fontFamily: f.display, fontWeight: 700, fontSize: 19, lineHeight: 1.2, mt: 0.5 }}>{e.title}</Typography>
                <Typography sx={{ fontFamily: f.ui, fontSize: 13, color: 'var(--sb-muted)', mt: 0.5 }}>{plural(e.moments, 'moment', 'moments')}</Typography>
              </Box>
            ))}
          </Box>
        )}
        <Typography data-finale-progress="" sx={{ fontFamily: f.mono, fontSize: 15, color: 'var(--sb-ink)' }}>
          {progress?.complete ? 'Every required step done.' : `${progress?.done ?? 0} of ${progress?.required ?? 0} required steps done. Open the steps you skipped from the path to finish.`}
        </Typography>
        {credential?.verifyUrl && (
          <Button variant="contained" disableElevation component="a" href={credential.verifyUrl} target="_blank" rel="noopener" startIcon={<CheckCircleIcon />} sx={primarySx(f)} data-finale-certificate="">
            {`View your ${badge?.name || 'certificate'}`}
          </Button>
        )}
      </Box>
      {hero && (
        <Box sx={{ position: 'relative', borderRadius: '999px 999px 24px 24px', overflow: 'hidden', aspectRatio: { xs: '2 / 1', md: '4 / 5' }, order: { xs: -1, md: 0 }, maxHeight: { xs: 160, md: 'none' }, boxShadow: '0 40px 80px -40px rgba(0,0,0,0.8)' }}>
          <HeroScene scene={hero.scene} alt="" palette={hero.palette} />
        </Box>
      )}
    </Box>
  )
}
