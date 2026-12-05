import React, { useRef, useState } from 'react'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { BOARD_KIND_LABELS, START_LIMITS, START_TALK_WORDS, START_WORDS, planTurnLines } from '../../../api/common/start-interview.mjs'
import ConversationPanel, { ConversationComposer } from '../ConversationPanel'
import ChatTurn, { ChatThinking } from '../ChatTurn'
import PayNotice from '../PayNotice'
import GuestSaveTurn from '../GuestSaveTurn'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import useStartTalk, { readTalk } from './useStartTalk'

// Ask Slatebox on a slate opened from the person's own words on /new (options.startTalk.state 'talk'): their words are
// the first message, the agent asks a question or two (with answers to tap: a tap is their own words), reads a site they
// named (the server writes what it read, never the model), and proposes a plan: a drawing, smart components, or a mix.
// Build it builds it on this slate; then Canvas.jsx gives the panel back to Ask Slatebox, with this talk kept above it.
// The bundle check greps data-start-talk-panel.
const PLAN_NOW = 'That is enough. Make the plan.'
const CHANGE = 'Change something: '

// The talk going on by itself (growth tick 61): a question's wait, or a plan's countdown to Build it, with Not yet.
function AutoLine({ auto, onHold }) {
  const words = (auto.kind === 'build' ? START_TALK_WORDS.autoBuild : START_TALK_WORDS.autoAsk).replace('{n}', String(auto.left))
  return (
    <Box data-start-talk-auto={auto.kind} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: .75, mt: .75 }}>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{words}</Typography>
      <Button size="small" onClick={onHold} data-start-talk-hold="" sx={{ textTransform: 'none' }}>{START_TALK_WORDS.autoHold}</Button>
    </Box>
  )
}

function PlanCard({ plan, onBuild, onChange, busy }) {
  return (
    <Box data-start-talk-plan="" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper', p: 1.5, display: 'flex', flexDirection: 'column', gap: 1, mt: 1 }}>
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
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button variant="contained" size="small" disableElevation onClick={onBuild} disabled={busy} data-start-talk-build="">{busy ? 'Building…' : 'Build it'}</Button>
        <Button size="small" onClick={onChange} disabled={busy} data-start-talk-change="">Change something</Button>
      </Box>
    </Box>
  )
}

export default function StartTalkPanel({ shareId, startTalk, onClose, onBuilt }) {
  const brief = startTalk?.brief || ''
  const [text, setText] = useState('')
  const { turns, plan, waiting, error, refusal, send, build, auto, hold, full } = useStartTalk({ shareId, brief, onBuilt, typing: Boolean(text.trim()) })
  // typing holds what the talk would do by itself: their words go first
  const type = (value) => { if (String(value).trim()) hold(); setText(value) }
  const input = useRef(null)
  const lastPlan = turns.findLastIndex((turn) => turn.plan)
  const lastAsk = turns.findLastIndex((turn) => turn.role === 'assistant')
  const submit = async (words = text) => {
    const typed = words === text
    if (typed) setText('')
    const ok = await send(words)
    if (!ok && typed) setText(words)
  }
  const outOfTurns = Boolean(refusal) && !plan
  const busyHold = waiting ? { reason: waiting === 'build' ? START_TALK_WORDS.building : waiting === 'plan' ? START_WORDS.planning : START_TALK_WORDS.thinking } : null
  const composer = (
    <ConversationComposer shareId={shareId} inputRef={input} value={text} onChange={type} onSubmit={() => submit()} hold={busyHold}
      canSubmit={Boolean(text.trim()) && !waiting && !full} submitLabel="Send" maxLength={START_LIMITS.message}
      placeholder={plan ? 'Say what to change, or build it' : 'Answer in your own words'}
      error={error && error.code !== 'guest' ? error.message : ''}
      starters={!waiting && !plan && turns.some((turn) => turn.role === 'assistant') ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mb: .5 }}>
          <Button size="small" onClick={() => send(PLAN_NOW, { planNow: true })} data-start-talk-plan-now="">Make the plan now</Button>
        </Box>
      ) : null} />
  )
  return (
    <ConversationPanel onClose={onClose} composer={composer} anchor="top">
      <Box data-start-talk-panel="" component="ol" aria-label="The conversation" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {/* their words from /new: the slate's first note, and the opening line of this talk */}
        {!turns.some((turn) => turn.role === 'user') && brief && <ChatTurn who="you">{brief}</ChatTurn>}
        {turns.map((turn, index) => {
          if (turn.role === 'status') return <Box component="li" key={turn.id} role="status" data-start-talk-status="" sx={{ listStyle: 'none', my: .5, typography: 'caption', color: 'text.secondary', textAlign: 'center' }}>{turn.content}</Box>
          // an answer the page sent for them when a question's wait ran out: said as Slatebox's line, never as theirs
          if (turn.role === 'user' && turn.auto) return <Box component="li" key={turn.id} role="status" data-start-talk-status="" data-start-talk-went="" sx={{ listStyle: 'none', my: .5, typography: 'caption', color: 'text.secondary', textAlign: 'center' }}>{START_TALK_WORDS.autoWent}</Box>
          if (turn.role === 'user') return <ChatTurn key={turn.id} who="you">{turn.content}</ChatTurn>
          const chips = index === lastAsk && !waiting && !turn.plan ? turn.suggestions || [] : []
          // a plan turn: Slatebox's own line, the card, then the agent's refining question as optional (planTurnLines)
          const lines = turn.plan ? planTurnLines(turn.plan) : null
          return (
            <ChatTurn key={turn.id} who="slatebox" after={(
              <>
                {chips.length > 0 && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: .5, mt: .5 }} aria-label="Suggested answers">
                    {chips.map((chip) => <Button key={chip} size="small" variant="outlined" data-start-talk-chip={chip} onClick={() => submit(chip)} sx={{ textTransform: 'none' }}>{chip}</Button>)}
                  </Box>
                )}
                {turn.plan && index === lastPlan && <PlanCard plan={turn.plan} busy={waiting === 'build'} onBuild={() => build()}
                  onChange={() => { hold(); setText(CHANGE); requestAnimationFrame(() => input.current?.focus()) }} />}
                {auto && index === lastAsk && <AutoLine auto={auto} onHold={hold} />}
                {lines?.refine && index === lastPlan && <Typography variant="body2" color="text.secondary" data-start-talk-refine="" sx={{ mt: .75, overflowWrap: 'anywhere' }}>{lines.refine}</Typography>}
              </>
            )}>{lines ? lines.lead : turn.content}</ChatTurn>
          )
        })}
        {waiting && waiting !== 'build' && <Box component="li" role="status" data-start-talk-status="" sx={{ listStyle: 'none', my: .5, typography: 'caption', color: 'text.secondary', textAlign: 'center' }}>
          {waiting === 'plan' ? START_WORDS.planning : START_TALK_WORDS.thinking}
        </Box>}
        {waiting && <ChatThinking />}
        {refusal && !waiting && (
          <ChatTurn who="slatebox">
            {isGuestRefusal(refusal) ? <GuestSaveTurn reason={refusal.reason || START_TALK_WORDS.outOfTurns} agentLimit={false} /> : <>
              <Typography variant="body2" sx={{ mb: .5 }}>{outOfTurns ? START_TALK_WORDS.outOfTurns : refusal.reason}</Typography>
              <PayNotice refusal={refusal} from="draft" retry={refusal.message ? () => send(refusal.message) : null} inline ownKey keepReason />
            </>}
          </ChatTurn>
        )}
        {error?.code === 'guest' && !waiting && (
          <ChatTurn who="slatebox">
            <Typography variant="body2" sx={{ mb: .5 }}>{error.message || START_TALK_WORDS.needsAccount}</Typography>
            <Button size="small" variant="outlined" component={RouterLink} to="/signup" data-start-talk-signup="">Make an account</Button>
          </ChatTurn>
        )}
        {/* the talk could not start: the person's words are saved on the canvas, and the usual ways on are here */}
        {(outOfTurns || (error && !turns.some((turn) => turn.role === 'assistant'))) && !waiting && (
          <Box component="li" sx={{ listStyle: 'none', display: 'flex', flexWrap: 'wrap', gap: .5, my: 1 }} aria-label="Other ways to start">
            {error && !outOfTurns && brief && <Button size="small" variant="contained" disableElevation onClick={() => send(brief)} data-start-talk-retry="">Try again</Button>}
            {/* the start page's ready-made boards build at once, with no agent turn */}
            <Button size="small" component={RouterLink} to="/new?again=1" data-start-talk-boards="" sx={{ textTransform: 'none' }}>Start from a ready-made board</Button>
          </Box>
        )}
      </Box>
    </ConversationPanel>
  )
}

/**
 * The start conversation, kept above Ask Slatebox once its plan is built (read from this browser): folded to one line,
 * open to read it again. Nothing in it is sent anywhere.
 */
export function StartTalkHistory({ shareId }) {
  const [rows] = useState(() => readTalk(shareId).filter((turn) => turn.role !== 'status'))
  if (!rows.length) return null
  return (
    <Box component="details" data-start-talk-history="" sx={{ my: 1, '& summary': { cursor: 'pointer', typography: 'body2', color: 'text.secondary' } }}>
      <summary>How this slate started ({rows.filter((turn) => turn.role === 'user').length} answers)</summary>
      <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {rows.map((turn) => <ChatTurn key={turn.id} who={turn.role === 'user' ? 'you' : 'slatebox'}>{turn.plan ? `Plan: ${turn.plan.title}. ${turn.plan.blurb}` : turn.content}</ChatTurn>)}
      </Box>
    </Box>
  )
}
