// The course builder's conversation (public courses u07): Ask Slatebox in course-builder mode, as turns. The opening
// question; the topic the person gave; the interview's chips (audience and length, both skippable: "Just build it");
// what the agent is doing while it researches and drafts; then each part of the drafted course as a suggestion that
// arrives in turn, to keep, discard or revise; the quality checklist with Fix this on what the builder can fix; and
// Publish once everything passes. What every control shows is worked out in course-builder-ui.mjs, so a control is
// shown only when it works. Presentational: the page (pages/CourseBuilder.jsx) makes the calls.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import ChatTurn, { ChatThinking } from '../../ChatTurn'
import {
  ACTION_LABELS, BUILDER_WORDS, STATUS_WORDS, budgetLine, checklistView, revealed, sectionActions, sectionSummary, workingWords,
} from '../../../../api/common/learn/course-builder-ui.mjs'

const list = { m: 0, p: 0 }
// Read by screen readers only. Sizes in px: in sx a width or height of 1 is 100%, which drew each label as wide as the
// panel at its text's indent and let the page scroll about 105px sideways (TEST, small train 5).
const srOnly = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
// A picked chip stays readable while the agent works: a disabled chip would fade to 38% opacity (white on a pale green,
// under 2:1), so a picked one keeps its full colors (primary on its contrast text: AA in both themes) and an unpicked
// one keeps the secondary text color, never the faded default.
const pickSx = (on) => ({
  fontWeight: on ? 700 : 500,
  '&.Mui-disabled': on
    ? { opacity: 1, bgcolor: 'primary.main', color: 'primary.contrastText' }
    : { opacity: 1, color: 'text.secondary', borderColor: 'divider' },
})

function Picks({ label, options, value, onPick, disabled, name }) {
  return (
    <Box role="group" aria-label={label} data-builder-picks={name} sx={{ mt: 1 }}>
      <Typography variant="caption" component="div" sx={{ fontWeight: 700, mb: 0.5 }}>{label}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
        {options.map((o) => (
          <Chip key={o.id} label={o.label} clickable disabled={disabled} color={value === o.id ? 'primary' : 'default'} variant={value === o.id ? 'filled' : 'outlined'}
            aria-pressed={value === o.id} onClick={() => onPick(value === o.id ? null : o.id)} data-pick={`${name}:${o.id}`} sx={pickSx(value === o.id)} />
        ))}
      </Box>
    </Box>
  )
}

// Pointing at a part's card, or moving into it with the keyboard, flies the live slate there (onFocus(sectionId));
// leaving it lets the slate go back to what it followed (onFocus(null)).
function SectionCard({ section, budget, busy, previewing, onAction, onFocus }) {
  const actions = sectionActions(section, budget)
  const shownTitle = section.pending ? section.pending.title : section.title
  return (
    <Box data-builder-section={section.sectionId} data-section-status={section.status}
      onPointerEnter={onFocus ? () => onFocus(section.sectionId) : undefined} onPointerLeave={onFocus ? () => onFocus(null) : undefined}
      onFocus={onFocus ? () => onFocus(section.sectionId) : undefined} onBlur={onFocus ? (e) => { if (!e.currentTarget.contains(e.relatedTarget)) onFocus(null) } : undefined}
      sx={{ border: 1, borderColor: section.pending ? 'primary.main' : 'divider', borderRadius: 2, p: 1.5, bgcolor: 'background.paper', opacity: section.status === 'discarded' ? 0.7 : 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, justifyContent: 'space-between' }}>
        <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{shownTitle}</Typography>
        <Chip size="small" label={section.pending ? 'Changed' : STATUS_WORDS[section.status] || section.status} color={section.status === 'kept' && !section.pending ? 'success' : 'default'} variant="outlined" />
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{sectionSummary(section.pending || section)}</Typography>
      {section.pending?.message && <Typography variant="body2" sx={{ mt: 0.5 }}>You asked: “{section.pending.message}”</Typography>}
      {!section.pending && section.advice?.length > 0 && (
        <Box component="ul" sx={{ ...list, mt: 0.75, pl: 2 }}>
          {section.advice.slice(0, 3).map((a) => <Typography key={a} component="li" variant="body2" color="text.secondary">{a}</Typography>)}
        </Box>
      )}
      {previewing && <Typography variant="caption" color="primary" component="div" sx={{ mt: 0.5 }} data-section-on-slate="">On the slate now.</Typography>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
        {actions.map((a) => (
          <Button key={a} size="small" variant={a === 'keep' || a === 'keepChange' || a === 'bringBack' ? 'contained' : 'outlined'} disableElevation disabled={busy}
            onClick={() => onAction(a, section.sectionId)} data-section-action={a} sx={{ textTransform: 'none' }}>
            {ACTION_LABELS[a]}
          </Button>
        ))}
      </Box>
    </Box>
  )
}

function Checklist({ quality, budget, busy, onFix, onPublish }) {
  const view = checklistView(quality, budget)
  if (!view) return null
  return (
    <Box data-builder-checklist="" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, bgcolor: 'background.paper' }}>
      <Typography variant="subtitle2" component="h3" sx={{ fontWeight: 700 }}>{BUILDER_WORDS.checklist}</Typography>
      <Box component="ul" sx={{ ...list, mt: 1, display: 'grid', gap: 0.75 }}>
        {view.items.map((item) => (
          <Box component="li" key={item.id} data-check-item={item.id} data-pass={item.pass ? 'yes' : 'no'} sx={{ listStyle: 'none', display: 'grid', gridTemplateColumns: '20px 1fr', gap: 0.75 }}>
            <Box aria-hidden="true" sx={{ fontWeight: 700, color: item.pass ? 'success.main' : item.severity === 'warn' ? 'warning.main' : 'error.main' }}>{item.pass ? '✓' : item.severity === 'warn' ? '!' : '✗'}</Box>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: item.pass ? 400 : 600 }}>
                <Box component="span" sx={srOnly}>{item.pass ? 'Passes: ' : 'Not yet: '}</Box>
                {item.label}
              </Typography>
              {!item.pass && (item.detail || item.hint) && <Typography variant="caption" color="text.secondary" component="div">{[item.detail, item.hint].filter(Boolean).join(' ')}</Typography>}
              {item.fix && (
                <Button size="small" disabled={busy} onClick={() => onFix(item.fix)} data-fix={item.id} sx={{ textTransform: 'none', mt: 0.25, px: 0.5, minWidth: 0 }}>Fix this</Button>
              )}
            </Box>
          </Box>
        ))}
      </Box>
      <Typography variant="body2" sx={{ mt: 1.25 }} color={view.ok ? 'success.main' : 'text.secondary'}>{view.ok ? BUILDER_WORDS.checklistOk : BUILDER_WORDS.checklistWait}</Typography>
      {view.ok && <Button variant="contained" disableElevation disabled={busy} onClick={onPublish} data-builder-publish="" sx={{ mt: 1, textTransform: 'none' }}>{BUILDER_WORDS.publish}</Button>}
    </Box>
  )
}

/**
 * draft        the build as courses.build.* answers (or { stage: 'declined', message }), or null before one
 * shown        how many of the draft's parts have arrived (they come in one by one)
 * picks        { audience, minutes } chosen in the interview; onPick(name, value)
 * busy         a call is on its way (every control waits)
 * previewing   the section whose pending change is on the slate, or null
 * published    the published course ({ url, title, visibility }), or null
 * onFocusSection(sectionId | null)  the author points at or tabs into a part's card (the live slate flies there)
 */
export default function CourseBuilderTurns({ draft, shown = Infinity, picks = {}, busy = false, previewing = null, published = null, onPick, onSkip, onAction, onFix, onPublish, onRetry, onNew, onFocusSection = null }) {
  const budget = draft?.budget || null
  const money = draft?.stage === 'ready' ? budgetLine(budget) : null
  const parts = draft?.stage === 'ready' ? revealed(draft.sections, shown) : []
  const allIn = draft?.stage === 'ready' && parts.length === (draft.sections || []).length
  return (
    <Box component="ol" data-builder-turns="" sx={{ ...list }}>
      <ChatTurn who="slatebox">{BUILDER_WORDS.opening}</ChatTurn>
      {draft?.topic && <ChatTurn who="you">{draft.topic}</ChatTurn>}
      {draft?.stage === 'declined' && <ChatTurn who="slatebox" data-builder-declined="">{draft.message}</ChatTurn>}
      {draft?.stage === 'interview' && draft.chips && (
        <ChatTurn who="slatebox" data-builder-interview="">
          <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{BUILDER_WORDS.interview}</Typography>
          <Picks name="audience" label={BUILDER_WORDS.audience} options={draft.chips.audience || []} value={picks.audience ?? null} onPick={(v) => onPick('audience', v)} disabled={busy} />
          {(draft.chips.minutes || []).length > 0 && <Picks name="minutes" label={BUILDER_WORDS.minutes} options={draft.chips.minutes} value={picks.minutes ?? null} onPick={(v) => onPick('minutes', v)} disabled={busy} />}
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>{BUILDER_WORDS.angle} Type it below, then choose Build it.</Typography>
          <Button size="small" variant="outlined" disabled={busy} onClick={onSkip} data-builder-skip="" sx={{ mt: 1, textTransform: 'none' }}>{draft.chips.skip || BUILDER_WORDS.skip}</Button>
        </ChatTurn>
      )}
      {draft?.policy?.disclaimers?.length > 0 && draft.stage !== 'declined' && (
        <ChatTurn who="slatebox">{`This topic is sensitive, so the course opens with: ${draft.policy.disclaimers.join(' ')}`}</ChatTurn>
      )}
      {draft?.stage === 'working' && (
        <>
          <ChatTurn who="slatebox" data-builder-working={draft.working || ''}>{workingWords(draft.working)}</ChatTurn>
          <ChatThinking />
        </>
      )}
      {draft?.stage === 'failed' && (
        <ChatTurn who="slatebox" data-builder-failed="">
          <Typography variant="body2">{draft.failure?.message || 'The agent stopped part way. Your answers are kept.'}</Typography>
          <Button size="small" variant="contained" disableElevation disabled={busy} onClick={onRetry} sx={{ mt: 1, textTransform: 'none' }}>{BUILDER_WORDS.failedTryAgain}</Button>
        </ChatTurn>
      )}
      {draft?.stage === 'ready' && (
        <ChatTurn who="slatebox" data-builder-ready="">
          <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{BUILDER_WORDS.ready}</Typography>
          {draft.title && <Typography variant="subtitle1" sx={{ fontWeight: 700, mt: 0.75 }}>{draft.title}</Typography>}
          {draft.summary && <Typography variant="body2" color="text.secondary">{draft.summary}</Typography>}
          {draft.sources && <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>{`Built from ${draft.sources.artifacts} confirmed source${draft.sources.artifacts === 1 ? '' : 's'}${draft.sources.dropped ? `; ${draft.sources.dropped} found source${draft.sources.dropped === 1 ? ' was' : 's were'} left out because they could not be confirmed` : ''}.`}</Typography>}
        </ChatTurn>
      )}
      {parts.map((section) => (
        <ChatTurn key={section.sectionId} who="slatebox" data-builder-suggestion={section.sectionId}>
          <SectionCard section={section} budget={budget} busy={busy} previewing={previewing === section.sectionId} onAction={onAction} onFocus={onFocusSection} />
        </ChatTurn>
      ))}
      {allIn && money && <ChatTurn who="slatebox" data-builder-budget={money.tone}>{money.text}</ChatTurn>}
      {allIn && !published && (
        <ChatTurn who="slatebox">
          <Checklist quality={draft.quality} budget={budget} busy={busy} onFix={onFix} onPublish={onPublish} />
        </ChatTurn>
      )}
      {published && (
        <ChatTurn who="slatebox" data-builder-published="">
          <Typography variant="body2">{published.visibility === 'unlisted' ? 'Published. Only people with the link can find it.' : 'Published. Anyone can find it in the course catalog and play it.'}</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
            <Button size="small" variant="contained" disableElevation href={published.url} sx={{ textTransform: 'none' }}>Open the course page</Button>
            <Button size="small" variant="outlined" onClick={onNew} sx={{ textTransform: 'none' }}>{BUILDER_WORDS.newCourse}</Button>
          </Box>
        </ChatTurn>
      )}
      {(draft?.stage === 'declined') && (
        <ChatTurn who="slatebox">Try another topic below.</ChatTurn>
      )}
    </Box>
  )
}
