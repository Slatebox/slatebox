// The cards that stand over a course's stage, under its bar (words and states: api/common/learn/course-cards.mjs):
//   EndCard     the end of the course or the quick run: the badge (yes, not yet), what is left with a button each, and
//               that it is kept
//   CheckCard   a badge check between two attempts (the stops to look at again, then the next one), or passed (every
//               answer and why)
//   LookAgain   at such a stop: one line over it, and the short practice question as a card of its own
// Each is a labeled region whose heading takes the focus as it opens; nothing holds the focus in it. A mark is never
// color alone, a button that can't be used yet stays reachable and says why, and nothing moves under reduced motion.
import React, { useEffect, useId, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import AddToLinkedIn from './AddToLinkedIn'
import { CARD_WORDS, PRACTICE_CARD } from '../../../api/common/learn/course-cards.mjs'
import { barFaces } from '../../../api/common/learn/course-bar.mjs'
import { DEFAULT_TYPE } from '../../../api/common/learn/course-script.mjs'
import { plainFont } from '../../../api/common/svg-values.mjs'

const CALM = '@media (prefers-reduced-motion: no-preference)'
const NARROW = '@container (max-width: 37.5rem)'
const TIGHT = '@container (max-width: 20rem)'
// (px said out loud: to sx a bare 1 is 100%)
const HIDDEN = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }

/** The color a done mark wears: the era's accent, or its second one where the accent is a red that would read as wrong. */
export function doneColor({ accent = '', accent2 = '' } = {}) {
  const [r, g, b] = (/^#([0-9a-f]{6})$/i.exec(accent)?.[1].match(/../g) || []).map((x) => parseInt(x, 16))
  return r > 150 && g < r * 0.55 && b < r * 0.55 && accent2 ? accent2 : accent
}

const inkTint = (palette, share) => `color-mix(in srgb, ${palette.ink} ${share}%, transparent)`
const focusRing = (palette) => ({ '&:focus-visible': { outline: `3px solid ${palette.accent2 || palette.accent}`, outlineOffset: '3px' } })

function CardButton({ palette, filled = false, plain = false, waiting = false, href, children, ...rest }) {
  const look = plain ? { textDecoration: 'underline', textUnderlineOffset: '3px', px: 0.5 }
    : waiting ? { color: palette.muted, fontWeight: 400, boxShadow: `inset 0 0 0 1.5px ${palette.muted}`, cursor: 'not-allowed' }
      : filled ? { bgcolor: palette.accent, color: palette.bg, '&:hover': { filter: 'brightness(1.08)' } }
        : { boxShadow: `inset 0 0 0 1.5px ${inkTint(palette, 55)}`, '&:hover': { bgcolor: inkTint(palette, 8) } }
  return (
    <Box component={href ? 'a' : 'button'} {...(href ? { href } : { type: 'button' })} {...(waiting && { 'aria-disabled': true })} {...rest} sx={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', minHeight: 44, px: 2.25, py: 1, m: 0, border: 0, borderRadius: '24px',
      bgcolor: 'transparent', color: palette.ink, font: 'inherit', fontWeight: 600, lineHeight: 1.25, textAlign: 'center', textDecoration: 'none', cursor: 'pointer', ...focusRing(palette), ...look,
    }}>{children}</Box>
  )
}

/** The room under the bar, the whole of it: the stage waits behind (the player makes it inert). */
export function CardRoom({ palette, type, top, card, children, foot = null, quick = false }) {
  const faces = barFaces(type)
  const display = `"${plainFont(type?.display, DEFAULT_TYPE.display)}", Impact, sans-serif`
  const heading = useId()
  const at = useRef(null)
  // the heading hears of a change of card (another state, back from a stop), so a screen reader and the keyboard start there
  useEffect(() => { at.current?.querySelector('[data-card-heading]')?.focus({ preventScroll: true }); if (at.current) at.current.scrollTop = 0 }, [card])
  return (
    <Box ref={at} data-course-card={card} data-course-quick-done={quick ? '' : undefined} sx={{
      position: 'absolute', top, left: 0, right: 0, bottom: 0, zIndex: 8, overflow: 'auto', overscrollBehavior: 'contain', containerType: 'inline-size', display: 'flex', flexDirection: 'column',
      bgcolor: palette.bg, color: palette.ink, fontFamily: faces.ui, fontSize: '1rem', lineHeight: 1.5, '--card-display': display, '--card-mono': faces.mono,
    }}>
      <Box sx={{ flex: '1 0 auto', display: 'grid', placeItems: 'center', p: 'clamp(4px, 1.4cqw, 16px) clamp(12px, 2.4cqw, 35px)', [NARROW]: { placeItems: 'start stretch' } }}>
        <Box component="section" aria-labelledby={heading} sx={{
          width: 'min(100%, 56rem)', minWidth: 0, boxSizing: 'border-box', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'clamp(16px, 2cqw, 22px)', p: 'clamp(16px, 2.6cqw, 32px)', borderRadius: '20px', bgcolor: palette.bg2, border: `1px solid ${inkTint(palette, 16)}`,
          [CALM]: { animation: 'course-card-in 280ms ease-out', '@keyframes course-card-in': { from: { opacity: 0, transform: 'translateY(8px)' } } },
        }}>
          {children(heading)}
        </Box>
      </Box>
      {foot && <Box component="nav" aria-label="Course" sx={{ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 1.25, px: 'clamp(12px, 2.4cqw, 35px)', pt: 0.5, pb: 2 }}>{foot}</Box>}
    </Box>
  )
}

function Head({ id, palette, words, line, seal = null, children = null }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: seal ? 'auto minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: 'clamp(16px, 2.6cqw, 29px)', alignItems: 'center', [NARROW]: { alignItems: 'start' }, [TIGHT]: { gridTemplateColumns: 'minmax(0, 1fr)' } }}>
      {seal}
      <Box sx={{ minWidth: 0 }}>
        <Box component="h2" id={id} tabIndex={-1} data-card-heading="" sx={{ m: 0, fontFamily: 'var(--card-display)', fontWeight: 400, fontSize: 'clamp(1.7rem, 4.2cqw, 2.75rem)', lineHeight: 1.12, letterSpacing: '0.005em', overflowWrap: 'anywhere', outline: 'none' }}>{words}</Box>
        <Box component="p" data-card-line="" sx={{ m: 0, mt: 1 }}>{line}</Box>
        {children}
      </Box>
    </Box>
  )
}

function Seal({ palette, on, label }) {
  const ok = doneColor(palette)
  return (
    <Box component="svg" viewBox="0 0 120 120" role="img" aria-label={label} sx={{ width: 'clamp(72px, 11cqw, 124px)', display: 'block', [CALM]: { '& [data-fill]': { animation: 'course-seal-in 500ms ease-out', transformOrigin: 'center', '@keyframes course-seal-in': { from: { transform: 'scale(0.8)', opacity: 0 } } } } }}>
      <circle cx="60" cy="60" r="55" fill="none" stroke={palette.muted} strokeWidth="2.5" strokeDasharray={on ? undefined : '5 6'} />
      {on ? <g data-fill=""><circle cx="60" cy="60" r="55" fill={ok} /><path d="M36 62l16 16 34-36" fill="none" stroke={palette.bg} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" /></g>
        : <path d="M36 62l16 16 34-36" fill="none" stroke={palette.muted} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 10" />}
    </Box>
  )
}

const List = ({ children, ...rest }) => <Box component="ul" role="list" {...rest} sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1.25 }}>{children}</Box>

function Row({ palette, title, meta, done = false, button, ...rest }) {
  return (
    <Box component="li" {...rest} sx={{
      display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto', gap: 1.75, alignItems: 'center', px: 2, py: 1.75, borderRadius: '14px', bgcolor: inkTint(palette, 6),
      [NARROW]: { gridTemplateColumns: 'auto minmax(0, 1fr)', '& > [data-row-button]': { gridColumn: '1 / -1', display: 'grid' }, '& > [data-row-mark]': { alignSelf: 'start' } },
      [TIGHT]: { gridTemplateColumns: 'minmax(0, 1fr)', '& > [data-row-mark="open"]': { display: 'none' } },
    }}>
      <Box data-row-mark={done ? 'done' : 'open'} aria-hidden="true" sx={{ width: 24, height: 24, borderRadius: '12px', display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 700, ...(done ? { bgcolor: doneColor(palette), color: palette.bg } : { boxShadow: `inset 0 0 0 2px ${palette.muted}` }) }}>{done ? '✓' : ''}</Box>
      <Box sx={{ minWidth: 0 }}>
        <Box component="b" sx={{ display: 'block', fontWeight: 600, overflowWrap: 'anywhere' }}>{title}</Box>
        {meta && <Box component="span" sx={{ display: 'block', fontSize: '0.92rem', color: palette.muted }}>{meta}</Box>}
      </Box>
      <Box data-row-button="">{button}</Box>
    </Box>
  )
}

const Sub = ({ children }) => <Box component="h3" sx={{ m: 0, mb: 1, fontSize: '1rem', fontWeight: 600, lineHeight: 1.4 }}>{children}</Box>
// stays: the row keeps in sight while a long card is read (not where the text would leave little room for it)
const STAYS = '@media (min-height: 40rem)'
function Foot({ palette, say, id, stays = false, children }) {
  return (
    <Box data-card-foot="" sx={{ ...(stays && { [STAYS]: { position: 'sticky', bottom: 0, zIndex: 1, bgcolor: palette.bg2, pb: 2, mb: -2 } }), display: 'flex', flexWrap: 'wrap', gap: '11px 16px', alignItems: 'center', justifyContent: 'space-between', pt: 2, borderTop: `1px solid ${inkTint(palette, 16)}` }}>
      {say && <Box component="p" id={id} data-card-say="" sx={{ m: 0, flex: '1 1 18rem', color: palette.muted }}>{say}</Box>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '10px 14px', alignItems: 'center', ml: say ? 0 : 'auto', [NARROW]: { width: '100%', '& > *': { flex: '1 1 100%' } } }}>{children}</Box>
    </Box>
  )
}

function DoneList({ palette, steps, titles }) {
  if (!titles.length) return null
  return (
    <Box component="details" data-card-done="" sx={{ '& > summary': { cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', gap: 1, borderRadius: '8px', listStyle: 'none', ...focusRing(palette) }, '& > summary::-webkit-details-marker': { display: 'none' }, '& > summary::before': { content: '"+"', fontFamily: 'var(--card-mono)', width: '1ch' }, '&[open] > summary::before': { content: '"-"' } }}>
      <summary>{steps}</summary>
      <Box component="ul" role="list" sx={{ listStyle: 'none', m: 0, p: 0, pl: 3, color: palette.muted }}>{titles.map((title, i) => <li key={`${i}-${title}`}>{title}</li>)}</Box>
    </Box>
  )
}

/**
 * card: endCard's; onGo(row) a row's button; hrefOf(row) its address instead, where it opens another page; team: { busy,
 * failure }; account: the sign-up address (a guest); badgeHref: where badges live; share: { label, onPress } | null;
 * next: { words, href } | null; onLater, onClose, onRate (null: nothing to rate), onBack; madeWith: the chip.
 */
export function EndCard({ card, palette, type, top, place = '', onGo, hrefOf = () => null, team = {}, account = null, badgeHref, coursesHref, share = null, next = null, onLater, onClose, onRate = null, onBack, madeWith = null, quick = false }) {
  const guest = Boolean(account)
  const foot = (<>
    {madeWith && <Box data-course-made-with="" sx={{ mr: 'auto', display: 'flex', '&:empty': { display: 'none' }, '& > [data-made-with-chip]': { mt: 0, alignSelf: 'center' } }}>{madeWith}</Box>}
    <CardButton palette={palette} onClick={onBack} data-card-back="">{CARD_WORDS.back}</CardButton>
    {place && <Box component="span" sx={{ fontFamily: 'var(--card-mono)', fontSize: '0.82rem', color: palette.muted }}>{place}</Box>}
    {onRate && <CardButton palette={palette} onClick={onRate} data-card-rate="">{CARD_WORDS.rate}</CardButton>}
  </>)
  return (
    <CardRoom palette={palette} type={type} top={top} card={`end-${card.state}`} foot={foot} quick={quick}>
      {(heading) => (<>
        <Head id={heading} palette={palette} words={card.headline} line={card.line} seal={<Seal palette={palette} on={card.earned} label={card.earned ? 'Your badge' : 'The badge, not earned yet'} />}>
          {card.steps && !card.earned && (<>
            <Box aria-hidden="true" sx={{ display: 'flex', gap: '5px', mt: 1.5 }}>
              {card.steps.of <= 24 && Array.from({ length: card.steps.of }, (_, i) => <Box key={i} sx={{ height: 9, flex: 1, maxWidth: 58, borderRadius: '5px', ...(i < card.steps.done ? { bgcolor: doneColor(palette) } : { boxShadow: `inset 0 0 0 1.5px ${palette.muted}` }) }} />)}
            </Box>
            <Box component="p" data-card-steps="" sx={{ m: 0, mt: 0.75, fontSize: '0.92rem', color: palette.muted }}>{card.steps.words}</Box>
          </>)}
        </Head>
        {card.left.length > 0 && (
          <div>
            <Sub>{CARD_WORDS.left}</Sub>
            <List data-card-left="">
              {card.left.map((row) => {
                const href = hrefOf(row)
                const busy = row.kind === 'exercise' && team.busy
                return (
                  <Row key={row.stepId} data-card-row={row.stepId} palette={palette} title={row.title} meta={row.kind === 'exercise' && team.failure ? team.failure : row.meta}
                    button={<CardButton palette={palette} filled={row.first} href={href || undefined} onClick={href || busy ? undefined : () => onGo(row)} aria-label={`${row.go}: ${row.title}`} data-card-go={row.kind}>{busy ? 'Copying…' : row.go}</CardButton>} />
                )
              })}
            </List>
            {card.more > 0 && <Box component="p" sx={{ m: 0, mt: 1, color: palette.muted }}>{`and ${card.more} more`}</Box>}
          </div>
        )}
        <DoneList palette={palette} steps={`${card.done.length} ${card.done.length === 1 ? 'step' : 'steps'} done`} titles={card.done} />
        <Foot palette={palette} say={card.saved}>
          {card.state === 'earned' && <CardButton palette={palette} filled href={badgeHref} data-card-badge="">{CARD_WORDS.badge}</CardButton>}
          {guest && card.state !== 'earned' && (<>
            <CardButton palette={palette} filled={card.state === 'account'} href={account} data-card-account="">{CARD_WORDS.account}</CardButton>
            <CardButton palette={palette} plain onClick={onClose} data-card-close="">{CARD_WORDS.close}</CardButton>
          </>)}
          {!guest && card.state === 'left' && <CardButton palette={palette} onClick={onLater} data-card-later="">{CARD_WORDS.later}</CardButton>}
          {!guest && card.state === 'waiting' && <CardButton palette={palette} filled href={coursesHref} data-card-courses="">{CARD_WORDS.myCourses}</CardButton>}
          {share && <CardButton palette={palette} plain={!card.earned} onClick={share.onPress} aria-live="polite" data-card-share="">{share.label}</CardButton>}
          {/* last in the row: it brings a line of help of its own */}
          {card.badge?.linkedInUrl && <AddToLinkedIn linkedInUrl={card.badge.linkedInUrl} issuer={card.badge.issuer} buttonSx={{ textTransform: 'none', color: palette.ink, borderColor: inkTint(palette, 55), minHeight: 44, px: 2.25, borderRadius: '24px', fontFamily: 'inherit', fontSize: '1rem', fontWeight: 600, [NARROW]: { flex: '1 1 100%' } }} />}
          {next && <CardButton palette={palette} plain href={next.href} data-card-next="">{next.words}</CardButton>}
        </Foot>
      </>)}
    </CardRoom>
  )
}

/** card: checkCard's; onTake(row), onStart, onExit; onGo the way on after a pass; badgeHref once this pass earned it. */
export function CheckCard({ card, palette, type, top, said = '', onTake, onStart, onExit, badgeHref = null }) {
  const [heard, setHeard] = useState('')
  const wait = useId()
  useEffect(() => { setHeard(said) }, [said])
  if (card.kind === 'passed') {
    return (
      <CardRoom palette={palette} type={type} top={top} card="check-passed">
        {(heading) => (<>
          <Head id={heading} palette={palette} words={card.headline} line={card.line} seal={<Seal palette={palette} on label="Passed" />} />
          {card.answers.length > 0 && (
            <div>
              <Sub>{CARD_WORDS.answers}</Sub>
              <Box component="ol" role="list" data-card-answers="" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1.75 }}>
                {card.answers.map((a) => (
                  <Box component="li" key={a.key} data-card-answer="" sx={{ borderTop: `1px solid ${inkTint(palette, 16)}`, pt: 1.5, display: 'grid', gap: 0.5, overflowWrap: 'anywhere' }}>
                    <Box component="b" sx={{ fontWeight: 600 }}>{a.question}</Box>
                    <Answer words="Right answer" parts={a.right} />
                    {a.yours && <Answer words="You said" parts={a.yours} />}
                    {(a.note || a.reason) && <Box component="span" sx={{ fontSize: '0.92rem', color: palette.muted }}>{[a.note, a.reason].filter(Boolean).join(' ')}</Box>}
                  </Box>
                ))}
              </Box>
            </div>
          )}
          <Foot palette={palette} say={CARD_WORDS.reopenLine} stays>
            {badgeHref && <CardButton palette={palette} filled href={badgeHref} data-card-badge="">{CARD_WORDS.badge}</CardButton>}
            <CardButton palette={palette} filled={!badgeHref} onClick={onExit} data-card-exit="">{CARD_WORDS.next}</CardButton>
          </Foot>
        </>)}
      </CardRoom>
    )
  }
  return (
    <CardRoom palette={palette} type={type} top={top} card="check-review">
      {(heading) => (<>
        <Head id={heading} palette={palette} words={card.headline} line={card.line} />
        {card.rows.length > 0 && (
          <div>
            <Sub>{card.heading}</Sub>
            <List data-card-stops="">
              {card.rows.map((row) => (
                <Row key={row.stopId} data-card-row={row.stopId} palette={palette} title={row.title} meta={row.meta} done={row.done}
                  button={<CardButton palette={palette} filled={row.first} onClick={() => onTake(row)} aria-label={`${row.done ? CARD_WORDS.lookAgain : CARD_WORDS.take}: ${row.title}`} data-card-take={row.stopId}>{row.done ? CARD_WORDS.lookAgain : CARD_WORDS.take}</CardButton>} />
              ))}
            </List>
          </div>
        )}
        <Box component="p" sx={{ m: 0, fontSize: '0.92rem', color: palette.muted }}>{card.why}</Box>
        <Foot palette={palette} say={card.wait} id={wait}>
          {card.start && <CardButton palette={palette} filled={card.start.open} waiting={!card.start.open} aria-describedby={wait} onClick={card.start.open ? onStart : () => { setHeard(''); setTimeout(() => setHeard(card.wait), 30) }} data-card-start="">{card.start.label}</CardButton>}
          <CardButton palette={palette} filled={!card.start && !card.left} onClick={onExit} data-card-exit="">{card.exit}</CardButton>
        </Foot>
        <Box role="status" sx={HIDDEN} data-card-heard="">{heard}</Box>
      </>)}
    </CardRoom>
  )
}

function Answer({ words, parts }) {
  if (!parts.length) return null
  if (parts.length === 1) return <span>{`${words}: ${parts[0]}`}</span>
  return <Box component="span" sx={{ display: 'block' }}>{`${words}:`}<Box component="ul" sx={{ m: 0, pl: 2.5 }}>{parts.map((part, i) => <li key={i}>{part}</li>)}</Box></Box>
}

/**
 * At a stop to look at again. The stop stays the stop: one line stands over it (onRoom: its height, so the camera frames
 * the stop below), and its question comes as a card when the person asks for it. at: whether this is that stop.
 * send(pick) → { right } or throws; onDone once it is; onBack to the check, any time; onReturn to the stop from another.
 */
export function LookAgain({ look, at = true, palette, type, top, send, onDone, onBack, onReturn, onAsking, onRoom }) {
  const [asking, setAsking] = useState(false)
  const [pick, setPick] = useState(null)
  const [hint, setHint] = useState('')
  const [busy, setBusy] = useState(false)
  const line = useRef(null)
  const ask = at && look.ask
  useEffect(() => { onAsking?.(asking && Boolean(ask)) }, [asking, Boolean(ask)])
  useEffect(() => () => { onAsking?.(false); onRoom?.(0) }, [])
  useEffect(() => {
    const el = line.current
    if (!el) return undefined
    const measure = () => onRoom?.(Math.ceil(el.getBoundingClientRect().height))
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [asking, at])
  // arriving: the line is what a screen reader hears, and where the keyboard goes on from
  useEffect(() => { if (!asking) line.current?.querySelector('[data-look-title]')?.focus({ preventScroll: true }) }, [asking, look.stopId])
  const finish = async (value) => {
    if (busy) return
    setBusy(true)
    setHint('')
    try {
      const out = await send(value)
      if (out?.right) { onDone(); return }
      setHint(PRACTICE_CARD.wrong)
    } catch (error) { setHint(error?.reason || PRACTICE_CARD.failed) }
    setBusy(false)
  }
  if (asking && ask) {
    return (
      <CardRoom palette={palette} type={type} top={top} card="look-question">
        {(heading) => (
          <Box component="form" noValidate onSubmit={(event) => { event.preventDefault(); if (pick === null) setHint(PRACTICE_CARD.none); else finish(pick) }} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
            <Head id={heading} palette={palette} words={look.title} line={PRACTICE_CARD.quiet} />
            <Box component="fieldset" sx={{ border: 0, m: 0, p: 0, minWidth: 0, display: 'grid', gap: 1.1 }}>
              <Box component="legend" sx={{ fontWeight: 600, p: 0, mb: 1.25 }}>{ask.prompt}</Box>
              {ask.choices.map((words, i) => (
                <Box component="label" key={i} sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 1.5, px: 2, py: 1.5, borderRadius: '14px', bgcolor: inkTint(palette, 6), cursor: 'pointer', overflowWrap: 'anywhere', '&:hover': { bgcolor: inkTint(palette, 10) }, '&:has(:focus-visible)': { outline: `3px solid ${palette.accent2 || palette.accent}`, outlineOffset: '3px' }, '&:has(:checked)': { boxShadow: `inset 0 0 0 2px ${palette.accent}` } }}>
                  <Box component="input" type="radio" name="look-again" value={i} checked={pick === i} onChange={() => { setPick(i); setHint('') }} sx={{ appearance: 'none', boxSizing: 'border-box', width: '1.25rem', height: '1.25rem', m: 0, mt: '0.125rem', border: `2px solid ${palette.muted}`, borderRadius: '50%', outline: 'none', cursor: 'pointer', '&:checked': { border: `6px solid ${palette.accent}` } }} />
                  <span>{words}</span>
                </Box>
              ))}
            </Box>
            <Box component="p" role="status" data-look-hint="" sx={{ m: 0, minHeight: '1.5em' }}>{hint}</Box>
            <Foot palette={palette}>
              <CardButton palette={palette} plain onClick={() => { setHint(''); setAsking(false) }} data-look-see="">{PRACTICE_CARD.see}</CardButton>
              <Box component="button" type="submit" data-look-check="" sx={{ minHeight: 44, px: 2.25, py: 1, m: 0, border: 0, borderRadius: '24px', bgcolor: palette.accent, color: palette.bg, font: 'inherit', fontWeight: 600, cursor: 'pointer', ...focusRing(palette) }}>{PRACTICE_CARD.check}</Box>
            </Foot>
          </Box>
        )}
      </CardRoom>
    )
  }
  return (
    <Box ref={line} component="section" aria-label={PRACTICE_CARD.at} data-course-look={look.stopId} sx={{
      position: 'absolute', top: top + 8, left: 12, right: 12, mx: 'auto', width: 'fit-content', maxWidth: 'min(760px, calc(100% - 24px))', boxSizing: 'border-box', zIndex: 7, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: '8px 14px',
      px: 2, py: 1, borderRadius: '16px', bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}`, fontFamily: barFaces(type).ui, fontSize: '0.95rem', lineHeight: 1.4,
    }}>
      <Box component="p" tabIndex={-1} data-look-title="" sx={{ m: 0, outline: 'none', flex: '1 1 14rem', overflowWrap: 'anywhere' }}><b>{`${PRACTICE_CARD.at}: ${look.title}.`}</b>{look.done ? '' : ` ${look.ask ? PRACTICE_CARD.then : PRACTICE_CARD.plain}`}</Box>
      {hint && <Box component="p" role="status" sx={{ m: 0, flexBasis: '100%' }}>{hint}</Box>}
      {!at && !look.done && <CardButton palette={palette} filled onClick={onReturn} data-look-return="">{CARD_WORDS.take}</CardButton>}
      {ask && !look.done && <CardButton palette={palette} filled onClick={() => setAsking(true)} data-look-ask="">{PRACTICE_CARD.ask}</CardButton>}
      {at && !look.ask && !look.done && <CardButton palette={palette} filled onClick={() => finish(undefined)} data-look-seen="">{PRACTICE_CARD.seen}</CardButton>}
      <CardButton palette={palette} plain={!look.done} filled={look.done} onClick={onBack} data-look-back="">{PRACTICE_CARD.back}</CardButton>
    </Box>
  )
}
