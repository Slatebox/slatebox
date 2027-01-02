import React, { useEffect, useRef, useState } from 'react'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { BOARD_KIND_LABELS, EXAMPLE_NOW, PLAN_NOW, START_LIMITS, START_TALK_LONG_MS, START_TALK_WORDS, START_WORDS, briefForBox, planTurnLines, refusedWords, wentWith } from '../../../api/common/start-interview.mjs'
import ConversationPanel, { ConversationComposer } from '../ConversationPanel'
import ChatTurn, { ChatWait, Told } from '../ChatTurn'
import { Answers } from '../PreviewCard'
import { FileChip } from '../MessageFiles'
import useChatFiles from '../useChatFiles'
import useNextWords from '../useNextWords'
import { PANE_WORDS } from '../../../api/common/ask-pane.mjs'
import { HISTORY_KEPT_HERE } from '../../../api/common/clear-browser-storage.mjs'
import PayNotice from '../PayNotice'
import GuestSaveTurn from '../GuestSaveTurn'
import RefusalWords from '../RefusalWords'
import useSentAgain from './useSentAgain'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import useStartTalk, { readTalk } from './useStartTalk'
// the talk going on by itself (growth tick 61): a question's wait, or a plan's countdown, with Not yet
import AutoLine from './TalkAutoLine'
import { CARD } from '../../../api/common/card-tokens.mjs'

// Ask Slatebox on a slate opened from the person's own words on /new (options.startTalk.state 'talk'): their words are
// the first message, the agent asks a question or two (with answers to tap: a tap is their own words), reads a site they
// named (the server writes what it read, never the model), and proposes a plan: a drawing, smart components, or a mix.
// Build it builds it on this slate; then Canvas.jsx gives the panel back to Ask Slatebox, which goes on with this same talk (BeganTurns.jsx).
// The bundle check greps data-start-talk-panel.
const CHANGE = 'Change something: '

function PlanCard({ plan, onBuild, onChange, busy }) {
  // (its buttons are what there is to choose from, so the talk scrolls to them: newestTurn.mjs)
  return (
    <Box data-start-talk-plan="" sx={{ border: 1, borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', p: `${CARD.padDense}px`, display: 'flex', flexDirection: 'column', gap: 1, mt: 1 }}>
      <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{plan.title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{plan.blurb}</Typography>
      {plan.read && <Typography variant="body2" data-start-talk-read="" sx={{ overflowWrap: 'anywhere' }}>{plan.read}</Typography>}
      <Box component="ol" aria-label="What it builds" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: .5 }}>
        {plan.boards.map((board, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={index}>
            <Typography variant="body2">
              <Box component="span" data-board-kind={board.kind} sx={{ display: 'inline-block', px: .75, mr: .75, borderRadius: 1, bgcolor: 'action.selected', typography: 'caption', fontWeight: 700 }}>{BOARD_KIND_LABELS[board.kind] || board.kind}</Box>
              <strong>{board.name}</strong>. {board.why}
            </Typography>
          </li>
        ))}
      </Box>
      <Box data-turn-choices="" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button variant="contained" size="small" disableElevation onClick={onBuild} disabled={busy} data-start-talk-build="">{busy ? 'Building…' : 'Build it'}</Button>
        <Button size="small" onClick={onChange} disabled={busy} data-start-talk-change="">Change something</Button>
      </Box>
    </Box>
  )
}

export default function StartTalkPanel({ shareId, startTalk, onClose, onBuilt }) {
  const brief = startTalk?.brief || ''
  // A #brief link's words run at once unless the slate was made to wait (startTalk.waits). That is decided ONCE, when
  // the link is opened (OpenBriefTalk), and only set when the person did not arrive from one of our own pages — so a
  // stranger's link, or the same slate reopened later from a trusted page, still waits. Words typed on /new and job
  // tiles never set `waits`, so they always run at once; an older slate (no `waits`) behaves as today. When it waits,
  // the words stand in the box for one click (like /new?say=): no turn spent, nothing asked of a model on a stranger's link.
  const autoRun = !startTalk?.waits
  // When it waits, the words stand in the box for one click — but ONLY before the talk has any turns. After they were
  // sent (the talk is kept in this browser), a reload must NOT refill the box: that would hold the auto countdown and
  // let one Enter send the brief a second time. briefForBox decides from the turns already on record.
  const [text, setText] = useState(() => briefForBox({ brief, waits: Boolean(startTalk?.waits), turns: readTalk(shareId) }))
  const { turns, plan, waiting, waitsFor, error, refusal, send, stop, again, stopped, build, auto, going, hold, reach, full } = useStartTalk({ shareId, brief: autoRun ? brief : '', onBuilt, typing: Boolean(text.trim()) })
  useSentAgain({ shareId, refusal, waiting, send, build, takeBack: (words) => setText((now) => (now.trim() === words.trim() ? '' : now)), giveBack: (words) => setText((now) => (now.trim() ? now : words)) })
  // (a short answer says little of the language: the words they began with go along)
  const theirs = refusal ? [brief, refusal.message].filter(Boolean).join(' ') : ''
  // typing holds what the talk would do by itself: their words go first
  const type = (value) => { if (String(value).trim()) hold(); setText(value) }
  const input = useRef(null)
  const lastPlan = turns.findLastIndex((turn) => turn.plan)
  const lastAsk = turns.findLastIndex((turn) => turn.role === 'assistant')
  const files = useChatFiles({ shareId, onOpen: hold })
  // a question of Slatebox's waits, so a file with no words is the answer to it
  const said = async (words, batch = null, typed = true) => {
    const ok = await send(words.trim() || (batch ? PANE_WORDS.hereIs(batch.names) : ''), { batch })
    if (!ok && typed) setText((now) => (now.trim() ? now : words))
  }
  const nextWords = useNextWords({ blocked: Boolean(waiting), refused: Boolean(refusal || error), send: said, setText, input })
  const submit = (words = text) => {
    const typed = words === text, batch = typed ? files.take() : null
    if (!words.trim() && !batch) return
    if (typed) setText('')
    if (waiting) nextWords.hold(words, batch)
    else said(words, batch, typed)
  }
  // a question that waits: the box is theirs to answer in (not on a phone, where the keyboard would cover the question)
  const asks = !waiting && turns.at(-1)?.waits === true ? turns.at(-1).id : null
  useEffect(() => { if (asks && matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true }) }, [asks])
  const outOfTurns = Boolean(refusal) && !plan
  const [long, setLong] = useState(false)
  useEffect(() => {
    setLong(false)
    if (!waiting) return undefined
    const timer = setTimeout(() => setLong(true), START_TALK_LONG_MS)
    return () => clearTimeout(timer)
  }, [waiting])
  const doing = !waiting ? null : waitsFor ? PANE_WORDS.waitsFor(waitsFor) : long ? (waiting === 'build' ? START_TALK_WORDS.buildingLong : START_TALK_WORDS.thinkingLong) : waiting === 'build' ? START_TALK_WORDS.building : waiting === 'plan' ? START_WORDS.planning : START_TALK_WORDS.thinking
  const composer = (
    <ConversationComposer shareId={shareId} inputRef={input} value={text} onChange={type} onSubmit={() => submit()}
      canSubmit={!full} files={files} onStop={waiting && waiting !== 'build' ? stop : null} maxLength={START_LIMITS.message}
      placeholder={waiting ? PANE_WORDS.adding : plan ? PANE_WORDS.change : stopped ? PANE_WORDS.instead : PANE_WORDS.answer}
      notice={full ? START_TALK_WORDS.full : null}
      error={error && error.code !== 'guest' ? error.message : ''} />
  )
  return (
    <ConversationPanel onClose={onClose} composer={<Box {...reach}>{composer}</Box>} room={plan && !waiting ? 'door' : 'talk'} onFiles={files.add}>
      <Box data-start-talk-panel="" component="ol" aria-label="Conversation" data-conversation="" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        <Typography component="li" variant="caption" color="text.secondary" data-history-kept-here="" sx={{ display: 'block', textAlign: 'center', my: 1, '@media (max-width:999.98px) and (max-height:560px)': { display: 'none' } }}>{HISTORY_KEPT_HERE}</Typography>
        {/* their words from /new: the opening line of this talk — shown as sent only when it
            ran at once (from our pages). Otherwise the words sit in the composer below, waiting for a click. */}
        {autoRun && !turns.some((turn) => turn.role === 'user') && brief && <ChatTurn who="you">{brief}</ChatTurn>}
        {/* a diagram they pasted, and the line its importer stopped at */}
        {startTalk?.stopped && <ChatTurn who="slatebox" data-start-talk-stopped="">{startTalk.stopped} {PANE_WORDS.agentTries}</ChatTurn>}
        {turns.map((turn, index) => {
          if (turn.role === 'status') return <Box component="li" key={turn.id} role="status" data-start-talk-status="" sx={{ listStyle: 'none', my: .5, typography: 'caption', color: 'text.secondary', textAlign: 'center' }}>{turn.content}</Box>
          // an answer the page sent for them when a question's wait ran out: said as Slatebox's line, never as theirs
          if (turn.role === 'user' && turn.auto) return <Box component="li" key={turn.id} role="status" data-start-talk-status="" data-start-talk-went="" sx={{ listStyle: 'none', my: .5, typography: 'caption', color: 'text.secondary', textAlign: 'center' }}>{wentWith(turns, index)}</Box>
          if (turn.role === 'user') return <ChatTurn key={turn.id} who="you">{turn.files?.length > 0 && <Box component="span" sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mb: .75 }}>{turn.files.map((file, i) => <FileChip key={i} name={file.name} />)}</Box>}{turn.content}</ChatTurn>
          const chips = index === lastAsk && !waiting && !turn.plan ? turn.suggestions || [] : []
          // a plan turn: Slatebox's own line, the card, then the agent's refining question as optional (planTurnLines)
          const lines = turn.plan ? planTurnLines(turn.plan) : null
          return (
            <ChatTurn key={turn.id} who="slatebox" {...(index === lastAsk && reach)} after={(
              <>
                {(chips.length > 0 || (index === lastAsk && !plan)) && !waiting && !stopped && <Answers inSight items={[...chips.map((chip) => ({ label: chip, 'data-start-talk-chip': chip, onClick: () => submit(chip) })),
                  ...(turn.waits && !chips.includes(START_TALK_WORDS.guessSkip) ? [{ label: START_TALK_WORDS.example, 'data-start-talk-example': '', onClick: () => send(EXAMPLE_NOW, { planNow: true }) }] : []),
                  ...(plan ? [] : [{ label: 'Make the plan now', 'data-start-talk-plan-now': '', onClick: () => send(PLAN_NOW, { planNow: true }) }])]} />}
                {turn.plan && index === lastPlan && <PlanCard plan={turn.plan} busy={waiting === 'build'} onBuild={() => build()}
                  onChange={() => { hold(); setText(CHANGE); requestAnimationFrame(() => input.current?.focus()) }} />}
                {auto && index === lastAsk && <AutoLine auto={auto} onHold={hold} />}
                {/* (while it builds itself nothing is asked: the open point is said once the drawing is there, OpenPoint in BeganTurns.jsx) */}
                {lines?.refine && index === lastPlan && !going && waiting !== 'build' && <Typography variant="body2" color="text.secondary" data-start-talk-refine="" sx={{ mt: .75, overflowWrap: 'anywhere' }}>{lines.refine}</Typography>}
              </>
            )}>{lines ? lines.lead : turn.content}</ChatTurn>
          )
        })}
        {stopped && !waiting && <Box component="li" sx={{ listStyle: 'none' }}><Answers label="Go on" items={[{ label: 'Try again', 'data-start-talk-retry': '', onClick: again }]} /></Box>}
        {waiting && <ChatWait as="li" words={doing} />}
        {nextWords.turn}
        {refusal && !waiting && (
          <ChatTurn who="slatebox">
            {/* (details.fallback: a board they plainly asked for is on the slate, with its columns and no card) */}
            {isGuestRefusal(refusal) ? <GuestSaveTurn reason={refusedWords(refusal)} agentLimit={false} asked={theirs} /> : <>
              <Typography variant="body2" sx={{ mb: .5 }}><RefusalWords message={refusal.details?.fallback ? START_TALK_WORDS.emptyBoard : outOfTurns ? START_TALK_WORDS.outOfTurns : refusal.reason} asked={theirs} /></Typography>
              <PayNotice refusal={refusal} from="draft" retry={refusal.build ? () => build() : refusal.message ? () => send(refusal.message, { sent: refusal.files ?? null }) : null} inline ownKey keepReason asked={theirs} />
            </>}
          </ChatTurn>
        )}
        {error?.code === 'guest' && !waiting && (
          <ChatTurn who="slatebox">
            <Typography variant="body2" sx={{ mb: .5 }}>{error.message || START_TALK_WORDS.needsAccount}</Typography>
            <Button size="small" variant="outlined" component={RouterLink} to="/signup" data-start-talk-signup="">Make an account</Button>
          </ChatTurn>
        )}
        {/* the talk could not start: the person's words are saved with the slate, and the usual ways on are here */}
        {(outOfTurns || error?.again || (error && !turns.some((turn) => turn.role === 'assistant'))) && !waiting && (
          <Box component="li" sx={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: .5, my: 1 }} aria-label="Other ways to start">
            {error?.again && <Button size="small" variant="contained" disableElevation onClick={() => (text.trim() === error.words ? submit() : error.again())} data-start-talk-retry="">Try again</Button>}
            {/* the start page's ready-made boards build at once, with no agent turn */}
            {!turns.some((turn) => turn.role === 'assistant') && <Button size="small" component={RouterLink} to="/new?again=1" data-start-talk-boards="" sx={{ textTransform: 'none' }}>Start from a ready-made board</Button>}
          </Box>
        )}
      </Box>
      <Told>{turns.at(-1)?.role === 'assistant' ? turns.at(-1).plan ? `${planTurnLines(turns.at(-1).plan).lead} ${turns.at(-1).plan.title}` : turns.at(-1).content : ''}</Told>
    </ConversationPanel>
  )
}
