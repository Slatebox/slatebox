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
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ChatTurn, { ChatThinking } from '../../ChatTurn'
import {
  ACTION_LABELS, BUILDER_WORDS, MANUAL_FORM_WORDS, RESOURCE_WORDS, STATUS_WORDS, budgetLine, checklistView, coachingView, manualFixInput, publishedWords, resourceChip, revealed, sectionActions, sectionSummary, workingWords,
} from '../../../../api/common/learn/course-builder-ui.mjs'

// The fix-it-myself form at phone width: fields and buttons a thumb can hit (44 px; the t3-builder walk at 390 found 40 px
// fields), desktop unchanged.
const PHONE_TARGETS = { '& .MuiInputBase-root, & .MuiButton-root': { minHeight: { xs: 44, sm: 'auto' } } }

// The resources Slatebox read, one line each (title, who wrote it, how long), and any it could not read, with why.
function ResourceList({ items = [], unreadable = [] }) {
  if (!items.length && !unreadable.length) return null
  return (
    <Box component="ul" data-builder-resources="" sx={{ m: 0, mt: 0.75, pl: 2, display: 'grid', gap: 0.25 }}>
      {items.map((r) => <Typography component="li" variant="body2" key={r.resourceId} data-builder-resource={r.resourceId}>{resourceChip({ readable: true, ...r })}</Typography>)}
      {unreadable.map((u) => <Typography component="li" variant="body2" key={u.label} data-builder-unreadable="" sx={{
        color: "text.secondary"
      }}>{`${u.label}: ${u.message}`}</Typography>)}
    </Box>
  );
}

// The one step "go now" never skips: one click says the resources are the person's to use, and builds (or talks first).
function AttestCard({ shared, busy, onStart }) {
  const [credit, setCredit] = React.useState('')
  const needsCredit = shared.items.some((r) => !r.author && !r.own)
  return (
    <Box data-builder-attest="" sx={{ border: 1, borderColor: 'primary.main', borderRadius: 2, p: 1.5, bgcolor: 'background.paper', mt: 1 }}>
      <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{RESOURCE_WORDS.attestHelp}</Typography>
      {needsCredit && (
        <Box component="label" sx={{ display: 'grid', gap: 0.25, mt: 1 }}>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>{RESOURCE_WORDS.credit}</Typography>
          <Box component="input" value={credit} maxLength={120} onChange={(e) => setCredit(e.target.value)} placeholder="Your name, as the author" data-builder-credit=""
            sx={{ font: 'inherit', p: 0.75, border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: 'background.default', color: 'text.primary' }} />
        </Box>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.25 }}>
        <Button variant="contained" disableElevation disabled={busy} onClick={() => onStart({ go: shared.go, credit })} data-builder-attest-go={shared.go ? 'go' : 'talk'} sx={{ textTransform: 'none' }}>
          {`${RESOURCE_WORDS.attest} · ${shared.go ? RESOURCE_WORDS.buildNow : 'Continue'}`}
        </Button>
        {!shared.go && (
          <Button variant="outlined" disabled={busy} onClick={() => onStart({ go: true, credit })} data-builder-attest-go="go" sx={{ textTransform: 'none' }}>{RESOURCE_WORDS.buildNow}</Button>
        )}
      </Box>
    </Box>
  )
}

// Courses from your own posts are not open to this person: on Cloud, Get Pro (the pay sheet, a guest too) or save the
// account for the free try; on self-host only the administrator's words, no plan named.
function UpgradeCard({ upgrade, onGetPro }) {
  return (
    <Box data-builder-upgrade="" sx={{ border: 1, borderColor: 'warning.main', borderRadius: 2, p: 1.5, bgcolor: 'background.paper' }}>
      <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{upgrade.text}</Typography>
      {(upgrade.getPro || upgrade.saveAccount) && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}>
          {upgrade.getPro && <Button variant="contained" disableElevation onClick={onGetPro} data-builder-get-pro="" sx={{ textTransform: 'none' }}>{RESOURCE_WORDS.getPro}</Button>}
          {upgrade.saveAccount && <Button variant="outlined" href="/signup" data-builder-save-account="" sx={{ textTransform: 'none' }}>{RESOURCE_WORDS.saveAccount}</Button>}
        </Box>
      )}
    </Box>
  )
}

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
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          mt: 0.5
        }}>{sectionSummary(section.pending || section)}</Typography>
      {section.pending?.message && <Typography variant="body2" sx={{ mt: 0.5 }}>You asked: “{section.pending.message}”</Typography>}
      {!section.pending && section.advice?.length > 0 && (
        <Box component="ul" sx={{ ...list, mt: 0.75, pl: 2 }}>
          {section.advice.slice(0, 3).map((a) => <Typography key={a} component="li" variant="body2" sx={{
            color: "text.secondary"
          }}>{a}</Typography>)}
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
  );
}

// What Slatebox says once the course is built (owner 2026-12-05: the quality bar never refuses): how it did in plain
// words, the improvements worth most, and a yes that makes them (courses.build.improve)
function Coaching({ coaching, budget, busy, onImprove, onFixMyself, onFocus }) {
  const view = coachingView(coaching, budget)
  if (!view) return null
  return (
    <Box data-builder-coaching={view.meetsBar ? 'meets' : 'below'}>
      <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{view.summary}</Typography>
      {view.suggestions.length > 0 && (
        <>
          <Typography variant="body2" sx={{ mt: 1, fontWeight: 600 }}>Here is what would lift it most:</Typography>
          <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
            {view.suggestions.map((s) => (
              <Typography component="li" variant="body2" key={s.id} data-coaching-suggestion={s.id} data-blocking={s.blocking ? 'yes' : undefined}>
                {s.text}
                {s.manual && onFixMyself && <ManualFix manual={s.manual} busy={busy} onFixMyself={onFixMyself} onFocus={onFocus} />}
              </Typography>
            ))}
          </Box>
          {view.ask && <Typography variant="body2" sx={{ mt: 1 }}>{view.ask}</Typography>}
          {view.canImprove && onImprove && (
            <Button size="small" variant="contained" disableElevation disabled={busy} onClick={onImprove} data-builder-improve="" sx={{ mt: 1, textTransform: 'none' }}>{view.label}</Button>
          )}
        </>
      )}
    </Box>
  )
}

// The author's own way through a blocker the agent could not fix (fix/builder-coach-blocker; owner: the quality bar
// never refuses, never a dead end): what to do in plain words, and Fix this myself, which opens the exact step (the live
// slate flies to its section): a question for its knowledge check, or the source behind it; or leave the section out.
// Saving keeps the change at once and the checklist comes back read again, so a fixed course can be shared.
function ManualFix({ manual, busy, onFixMyself, onFocus }) {
  const [open, setOpen] = React.useState(false)
  const [form, setForm] = React.useState({ prompt: '', right: '', others: ['', ''], sourceId: manual.sources[0]?.id || '' })
  const [error, setError] = React.useState('')
  const set = (key, value) => setForm((had) => ({ ...had, [key]: value }))
  const start = () => {
    if (manual.action === 'discard') { onFixMyself(manual, null); return }
    setOpen(true)
    if (onFocus) onFocus(manual.sectionId)
  }
  const save = async () => {
    const out = manualFixInput(manual, form)
    if (!out || out.error) { setError(out?.error || ''); return }
    setError('')
    if (await onFixMyself(manual, out.input)) setOpen(false)
  }
  return (
    <Box sx={{ display: 'block', mt: 0.25 }} data-manual-fix={manual.action}>
      <Typography
        component="span"
        variant="body2"
        sx={{
          color: "text.secondary",
          display: 'block'
        }}>{manual.text}</Typography>
      {!open && <Button size="small" variant="outlined" disabled={busy} onClick={start} data-builder-fix-myself={manual.action} sx={{ textTransform: 'none', mt: 0.5 }}>{manual.label}</Button>}
      {open && (
        <Box sx={{ display: 'grid', gap: 1, mt: 1, p: 1.25, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', ...PHONE_TARGETS }} data-manual-form={manual.action}>
          {manual.action === 'question' && (
            <>
              <TextField size="small" label={MANUAL_FORM_WORDS.question} value={form.prompt} onChange={(e) => set('prompt', e.target.value)} autoFocus slotProps={{
                htmlInput: { maxLength: 200, 'data-field': 'prompt' }
              }} />
              <TextField size="small" label={MANUAL_FORM_WORDS.right} value={form.right} onChange={(e) => set('right', e.target.value)} slotProps={{
                htmlInput: { maxLength: 60, 'data-field': 'right' }
              }} />
              {form.others.map((o, i) => (
                <TextField key={i} size="small" label={i === 0 ? MANUAL_FORM_WORDS.other : MANUAL_FORM_WORDS.otherOptional} value={o} onChange={(e) => set('others', form.others.map((x, j) => (j === i ? e.target.value : x)))} slotProps={{
                  htmlInput: { maxLength: 60, 'data-field': `other-${i}` }
                }} />
              ))}
            </>
          )}
          <TextField select size="small" label={MANUAL_FORM_WORDS.source} value={form.sourceId} onChange={(e) => set('sourceId', e.target.value)} slotProps={{
            htmlInput: { 'data-field': 'source' }
          }}>
            {manual.sources.map((src) => <MenuItem key={src.id} value={src.id} sx={{ minHeight: { xs: 44, sm: 'auto' } }}>{src.title}</MenuItem>)}
          </TextField>
          {error && <Typography component="span" variant="caption" color="error" role="alert">{error}</Typography>}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button size="small" variant="contained" disableElevation disabled={busy} onClick={save} data-manual-save="" sx={{ textTransform: 'none' }}>{MANUAL_FORM_WORDS.save}</Button>
            <Button size="small" disabled={busy} onClick={() => { setOpen(false); setError('') }} sx={{ textTransform: 'none' }}>{MANUAL_FORM_WORDS.cancel}</Button>
          </Box>
        </Box>
      )}
    </Box>
  );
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
              {!item.pass && (item.detail || item.hint) && <Typography variant="caption" component="div" sx={{
                color: "text.secondary"
              }}>{[item.detail, item.hint].filter(Boolean).join(' ')}</Typography>}
              {item.fix && (
                <Button size="small" disabled={busy} onClick={() => onFix(item.fix)} data-fix={item.id} sx={{ textTransform: 'none', mt: 0.25, px: 0.5, minWidth: 0 }}>Fix this</Button>
              )}
            </Box>
          </Box>
        ))}
      </Box>
      <Typography variant="body2" sx={{ mt: 1.25 }} color={view.meetsBar ? 'success.main' : 'text.secondary'} data-checklist-state={view.meetsBar ? 'meets' : view.usable ? 'share' : 'wait'}>{view.meetsBar ? BUILDER_WORDS.checklistOk : view.usable ? BUILDER_WORDS.checklistShare : view.wait}</Typography>
      {view.ok && <Button variant="contained" disableElevation disabled={busy} onClick={onPublish} data-builder-publish="" sx={{ mt: 1, textTransform: 'none' }}>{BUILDER_WORDS.publish}</Button>}
    </Box>
  );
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
export default function CourseBuilderTurns({ draft, shown = Infinity, picks = {}, busy = false, previewing = null, published = null, onPick, onSkip, onAction, onFix, onPublish, onRetry, onNew, onFocusSection = null, shared = null, said = [], upgrade = null, onStart = null, onGetPro = null, onImprove = null, onFixMyself = null }) {
  const fromResources = draft?.from === 'resources'
  const budget = draft?.budget || null
  const money = draft?.stage === 'ready' ? budgetLine(budget) : null
  const parts = draft?.stage === 'ready' ? revealed(draft.sections, shown) : []
  const allIn = draft?.stage === 'ready' && parts.length === (draft.sections || []).length
  return (
    <Box component="ol" data-builder-turns="" sx={{ ...list }}>
      <ChatTurn who="slatebox">{RESOURCE_WORDS.opening}</ChatTurn>
      {draft?.topic && !fromResources && <ChatTurn who="you">{draft.topic}</ChatTurn>}
      {shared?.message && (fromResources || !draft) && <ChatTurn who="you" data-builder-shared="">{shared.message}</ChatTurn>}
      {shared && !draft && shared.reading > 0 && (<><ChatTurn who="slatebox">{RESOURCE_WORDS.reading(shared.reading)}</ChatTurn><ChatThinking /></>)}
      {shared && !draft && !shared.reading && (
        <ChatTurn who="slatebox" data-builder-read="">
          <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{shared.items.length ? `I read ${shared.items.length === 1 ? 'it' : `these ${shared.items.length}`}:` : 'I could not read what you shared.'}</Typography>
          <ResourceList items={shared.items} unreadable={shared.unreadable} />
          {shared.items.length > 0 && onStart && <AttestCard shared={shared} busy={busy} onStart={onStart} />}
        </ChatTurn>
      )}
      {upgrade && <ChatTurn who="slatebox"><UpgradeCard upgrade={upgrade} onGetPro={onGetPro} /></ChatTurn>}
      {fromResources && draft.talk?.reply && (
        <ChatTurn who="slatebox" data-builder-talk="">
          <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{draft.talk.reply}</Typography>
          {draft.freeTry && <Typography
            variant="caption"
            component="div"
            sx={{
              color: "text.secondary",
              mt: 0.5
            }}>{RESOURCE_WORDS.freeTry}</Typography>}
        </ChatTurn>
      )}
      {fromResources && said.map((words, i) => <ChatTurn key={`said-${i}`} who="you">{words}</ChatTurn>)}
      {draft?.stage === 'declined' && <ChatTurn who="slatebox" data-builder-declined="">{draft.message}</ChatTurn>}
      {draft?.stage === 'interview' && draft.chips && (
        <ChatTurn who="slatebox" data-builder-interview="">
          {/* a course from resources: Slatebox's own questions, when it has any (the go-now hint is said once, below) */}
          {(!fromResources || draft.talk?.questions?.length > 0) && <Typography variant="body2" sx={{ lineHeight: 1.5 }}>{fromResources ? draft.talk.questions.join(' ') : BUILDER_WORDS.interview}</Typography>}
          <Picks name="audience" label={BUILDER_WORDS.audience} options={draft.chips.audience || []} value={picks.audience ?? null} onPick={(v) => onPick('audience', v)} disabled={busy} />
          {(draft.chips.minutes || []).length > 0 && <Picks name="minutes" label={BUILDER_WORDS.minutes} options={draft.chips.minutes} value={picks.minutes ?? null} onPick={(v) => onPick('minutes', v)} disabled={busy} />}
          <Typography
            variant="caption"
            component="div"
            sx={{
              color: "text.secondary",
              mt: 1
            }}>{fromResources ? RESOURCE_WORDS.goNowHint : `${BUILDER_WORDS.angle} Type it below, then choose Build it.`}</Typography>
          <Button size="small" variant={fromResources ? 'contained' : 'outlined'} disableElevation disabled={busy} onClick={onSkip} data-builder-skip="" sx={{ mt: 1, textTransform: 'none' }}>{fromResources ? 'Build it now' : draft.chips.skip || BUILDER_WORDS.skip}</Button>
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
          {draft.summary && <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{draft.summary}</Typography>}
          {draft.sources && <Typography
            variant="caption"
            component="div"
            sx={{
              color: "text.secondary",
              mt: 0.5
            }}>{`Built from ${draft.sources.artifacts} confirmed source${draft.sources.artifacts === 1 ? '' : 's'}${draft.sources.dropped ? `; ${draft.sources.dropped} found source${draft.sources.dropped === 1 ? ' was' : 's were'} left out because they could not be confirmed` : ''}.`}</Typography>}
          {fromResources && draft.basedOn?.length > 0 && <Typography variant="caption" component="div" data-builder-based-on="" sx={{
            color: "text.secondary"
          }}>{`Based on ${draft.basedOn.map((b) => `${b.title}${b.author ? ` by ${b.author}` : ''}`).join('; ')}.`}</Typography>}
          {fromResources && draft.supportNote && <Typography variant="caption" component="div" sx={{
            color: "text.secondary"
          }}>{draft.supportNote}</Typography>}
        </ChatTurn>
      )}
      {parts.map((section) => (
        <ChatTurn key={section.sectionId} who="slatebox" data-builder-suggestion={section.sectionId}>
          <SectionCard section={section} budget={budget} busy={busy} previewing={previewing === section.sectionId} onAction={onAction} onFocus={onFocusSection} />
        </ChatTurn>
      ))}
      {allIn && money && <ChatTurn who="slatebox" data-builder-budget={money.tone}>{money.text}</ChatTurn>}
      {allIn && !published && draft.coaching && (
        <ChatTurn who="slatebox">
          <Coaching coaching={draft.coaching} budget={budget} busy={busy} onImprove={onImprove} onFixMyself={onFixMyself} onFocus={onFocusSection} />
        </ChatTurn>
      )}
      {allIn && draft.improved && (
        <ChatTurn who="slatebox" data-builder-improved="">{`${draft.improved.kept === false ? 'Those changes did not lift the course, so I kept it as it was.' : draft.improved.applied.length ? `I made ${draft.improved.applied.length === 1 ? 'that change' : `${draft.improved.applied.length} changes`} and reviewed the course again.` : 'I could not make those changes just now.'}${draft.improved.skipped.length ? ` ${draft.improved.skipped.length === 1 ? 'One' : draft.improved.skipped.length} could not be made: ${draft.improved.skipped.map((s) => s.message || s.reason).join(' ')}` : ''}`}</ChatTurn>
      )}
      {allIn && !published && (
        <ChatTurn who="slatebox">
          <Checklist quality={draft.quality} budget={budget} busy={busy} onFix={onFix} onPublish={onPublish} />
        </ChatTurn>
      )}
      {published && (
        <ChatTurn who="slatebox" data-builder-published="">
          <Typography variant="body2">{publishedWords(published)}</Typography>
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
  );
}
