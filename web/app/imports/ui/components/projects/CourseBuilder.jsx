// Building the course with the agent, on the Course tab (Slatebox Learn U5a), for the course's editors. The agent only
// proposes: an outline (modules, steps, each lesson's key facts with where they come from) shows as ghost steps, each
// with a box to keep it or not, then Keep or Discard; a kept outline can be undone for 30 days. Each step of the path
// can be drafted by the agent (a lesson's notes and moments, an overview's timeline, a knowledge check whose questions
// each test a lesson fact, an exercise), changed in the author's words, kept, discarded or undone. Review lists what
// to fix before publishing. Every call is a learn.build.* action (api/client/learn.js), the one tokens and MCP call too;
// each proposal or draft is one agent request.
import React, { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import CircularProgress from '@mui/material/CircularProgress'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import learnApi from '../../../api/client/learn'
import { STEP_KIND_WORDS } from '../../../api/common/learn/course-model.mjs'
import { builderErrorWords, draftLines, factLine, outlineRefs, outlineState, stepDrafts } from './courseBuilderModel.mjs'

const ghost = { border: '1px dashed', borderColor: 'primary.main', borderRadius: 1.5, p: 1.25, bgcolor: 'rgba(45,108,223,0.04)' }

export default function CourseBuilder({ projectId, course, onKept }) {
  const [suggestions, setSuggestions] = useState(null)
  const [ask, setAsk] = useState({ topic: '', audience: '', minutes: 30, url: '' })
  const [keep, setKeep] = useState(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [review, setReview] = useState(null)
  const [feedback, setFeedback] = useState({})

  const load = () => learnApi.build.list({ projectId }).then((a) => setSuggestions(a.suggestions || []), (e) => { setSuggestions([]); setNotice(builderErrorWords(e)) })
  useEffect(() => { load() }, [projectId])
  const { pending, undoable } = useMemo(() => outlineState(suggestions), [suggestions])
  const drafts = useMemo(() => stepDrafts(suggestions), [suggestions])
  useEffect(() => { setKeep(pending ? new Set(outlineRefs(pending.outline)) : null) }, [pending?.suggestionId])

  async function act(label, fn, after) {
    setBusy(label)
    setNotice('')
    try {
      const out = await fn()
      await load()
      if (after) after(out)
      return out
    } catch (e) {
      setNotice(builderErrorWords(e))
      return null
    } finally { setBusy('') }
  }
  const kept = (out) => {
    const problems = out?.applied?.problems || []
    setNotice(problems.length ? `Kept. Still to do before publishing: ${problems.map((p) => p.message).join(' ')}` : 'Kept.')
    onKept?.()
  }

  function propose(event) {
    event.preventDefault()
    const input = { projectId, minutes: Number(ask.minutes) || 30, ...(ask.topic.trim() && { topic: ask.topic.trim() }), ...(ask.audience.trim() && { audience: ask.audience.trim() }), ...(ask.url.trim() && { url: ask.url.trim() }) }
    act('propose', () => learnApi.build.propose(input))
  }

  if (suggestions === null) return <Box sx={{ py: 2 }}><CircularProgress size={20} aria-label="Reading the agent's suggestions" /></Box>
  return (
    <Box component="section" aria-labelledby="course-builder-title" data-course-builder={projectId} sx={{ display: 'grid', gap: 1.5, p: 2, border: 1, borderColor: 'divider', borderRadius: 2 }}>
      <Typography id="course-builder-title" component="h3" variant="h6" sx={{
        fontWeight: 700
      }}>Build with the agent</Typography>
      {notice && <Alert severity="info" onClose={() => setNotice('')} data-course-builder-notice="">{notice}</Alert>}

      {!pending && (
        <Box component="form" onSubmit={propose} aria-label="Ask the agent for an outline" sx={{ display: 'grid', gap: 1.5 }}>
          <TextField label="What is the course about?" value={ask.topic} onChange={(e) => setAsk({ ...ask, topic: e.target.value })}
            placeholder="Security basics for our sales team" slotProps={{ htmlInput: { maxLength: 300 } }} />
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <TextField label="Who is it for?" value={ask.audience} onChange={(e) => setAsk({ ...ask, audience: e.target.value })} sx={{ flex: '1 1 220px' }} slotProps={{ htmlInput: { maxLength: 160 } }} />
            <TextField label="Minutes" type="number" value={ask.minutes} onChange={(e) => setAsk({ ...ask, minutes: e.target.value })} sx={{ width: 120 }} slotProps={{ htmlInput: { min: 5, max: 600 } }} />
          </Box>
          <TextField label="Build it from a page (optional)" value={ask.url} onChange={(e) => setAsk({ ...ask, url: e.target.value })} placeholder="https://" slotProps={{ htmlInput: { maxLength: 500 } }}
            helperText="The agent reads the page first. Each fact it proposes names where it comes from." />
          <Box><Button type="submit" variant="contained" disableElevation disabled={Boolean(busy) || (!ask.topic.trim() && !ask.url.trim())} data-course-propose="">
            {busy === 'propose' ? 'The agent is planning…' : 'Ask the agent for an outline'}
          </Button></Box>
        </Box>
      )}

      {pending && keep && (
        <Box data-course-outline={pending.suggestionId} sx={{ display: 'grid', gap: 1 }}>
          <Typography sx={{
            fontWeight: 650
          }}>The agent suggests: {pending.outline.title}</Typography>
          {pending.outline.summary && <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{pending.outline.summary}</Typography>}
          {pending.outline.modules.map((module) => (
            <Box key={module.title} sx={{ display: 'grid', gap: 0.75 }}>
              <Typography variant="subtitle2">{module.title}</Typography>
              {module.steps.map((step) => (
                <Box key={step.ref} sx={{ ...ghost, ml: step.parentRef ? 4 : 0 }} data-course-ghost={step.ref}>
                  <FormControlLabel
                    control={<Checkbox size="small" checked={keep.has(step.ref)} onChange={(e) => { const next = new Set(keep); if (e.target.checked) next.add(step.ref); else next.delete(step.ref); setKeep(next) }} />}
                    label={<span><b>{step.title}</b> · {STEP_KIND_WORDS[step.kind]}{step.when ? ` · ${step.when}` : ''}</span>} />
                  {step.goal && <Typography variant="body2" sx={{ ml: 4 }}>{step.goal}</Typography>}
                  {step.facts.map((fact) => {
                    const line = factLine(fact)
                    return (
                      <Typography
                        key={fact.id}
                        variant="body2"
                        sx={{
                          color: "text.secondary",
                          ml: 4
                        }}>
                        {line.text}{' '}
                        {line.source ? <Link href={line.source} target="_blank" rel="noopener noreferrer">Source</Link> : <Box component="span" sx={{ color: 'warning.dark' }}>{line.warning}</Box>}
                      </Typography>
                    );
                  })}
                </Box>
              ))}
            </Box>
          ))}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button variant="contained" disableElevation disabled={Boolean(busy) || keep.size === 0} data-course-keep=""
              onClick={() => act('keep', () => learnApi.build.apply({ suggestionId: pending.suggestionId, keep: [...keep] }), kept)}>
              Keep {keep.size === outlineRefs(pending.outline).length ? 'all' : `${keep.size} ${keep.size === 1 ? 'step' : 'steps'}`}
            </Button>
            <Button disabled={Boolean(busy)} data-course-discard="" onClick={() => act('discard', () => learnApi.build.apply({ suggestionId: pending.suggestionId, keep: [] }))}>Discard</Button>
          </Box>
        </Box>
      )}
      {!pending && undoable && (
        <Typography variant="body2">
          You kept the outline “{undoable.outline.title}”.{' '}
          <Button size="small" disabled={Boolean(busy)} data-course-undo="" onClick={() => act('undo', () => learnApi.build.undo({ suggestionId: undoable.suggestionId }), () => onKept?.())}>Undo</Button>
        </Typography>
      )}

      {course.path.length > 0 && (
        <Box component="ul" aria-label="Draft the steps with the agent" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.75 }}>
          {course.path.map((step) => {
            const draft = drafts[step.stepId]
            const proposed = draft?.status === 'proposed'
            return (
              <Box component="li" key={step.stepId} data-course-draft-step={step.stepId} sx={{ display: 'grid', gap: 0.5, pl: step.parentStepId ? 4 : 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography sx={{ flex: 1, minWidth: 160 }}>{step.n}. {step.title} <Typography component="span" variant="caption" sx={{
                    color: "text.secondary"
                  }}>{STEP_KIND_WORDS[step.kind]}</Typography></Typography>
                  {!proposed && (
                    <Button size="small" disabled={Boolean(busy)} data-course-draft="" onClick={() => act(`draft:${step.stepId}`, () => learnApi.build.draftStep({ projectId, stepId: step.stepId }))}>
                      {busy === `draft:${step.stepId}` ? 'Drafting…' : 'Draft with the agent'}
                    </Button>
                  )}
                  {draft?.status === 'applied' && (
                    <Button size="small" disabled={Boolean(busy)} onClick={() => act('undo', () => learnApi.build.undo({ suggestionId: draft.suggestionId }), () => onKept?.())}>Undo the draft</Button>
                  )}
                </Box>
                {proposed && (
                  <Box sx={ghost} data-course-step-draft={draft.suggestionId}>
                    {draftLines(draft.stepKind, draft.draft).map((line, i) => <Typography key={i} variant="body2">{line}</Typography>)}
                    <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Button size="small" variant="contained" disableElevation disabled={Boolean(busy)} onClick={() => act('keep', () => learnApi.build.apply({ suggestionId: draft.suggestionId }), kept)}>Keep</Button>
                      <Button size="small" disabled={Boolean(busy)} onClick={() => act('discard', () => learnApi.build.apply({ suggestionId: draft.suggestionId, keep: [] }))}>Discard</Button>
                      <TextField size="small" label="Change it" placeholder="Simpler words, one more question" value={feedback[step.stepId] || ''}
                        onChange={(e) => setFeedback({ ...feedback, [step.stepId]: e.target.value })} slotProps={{ htmlInput: { maxLength: 600 } }} sx={{ flex: '1 1 220px' }} />
                      <Button size="small" disabled={Boolean(busy) || !(feedback[step.stepId] || '').trim()}
                        onClick={() => act(`draft:${step.stepId}`, () => learnApi.build.revise({ projectId, stepId: step.stepId, feedback: feedback[step.stepId].trim() }), () => setFeedback({ ...feedback, [step.stepId]: '' }))}>
                        Ask again
                      </Button>
                    </Box>
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>
      )}

      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
        <Button variant="outlined" disabled={Boolean(busy) || !course.path.length} data-course-review=""
          onClick={() => act('review', () => learnApi.build.review({ projectId }), (out) => setReview(out))}>Review the course</Button>
        <Typography variant="caption" sx={{
          color: "text.secondary"
        }}>Drafting spends agent requests; reviewing does not.</Typography>
      </Box>
      {review && (
        review.ok
          ? <Alert severity="success" onClose={() => setReview(null)}>Nothing to fix. The course is ready to publish.</Alert>
          : (
            <Alert severity="warning" onClose={() => setReview(null)} data-course-review-items="">
              {review.items.map((item, i) => <div key={i}>{item.message} {item.fix}</div>)}
            </Alert>
          )
      )}
    </Box>
  );
}
