import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../api/common/constants'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import { isCreditRefusal } from '../PayNotice'
import { AUTO_GO, START_LIMITS, START_TALK_WORDS, START_WORDS, planTurnLines, planTurnText, startHistoryFor } from '../../../api/common/start-interview.mjs'
import useTalkAuto from './useTalkAuto'

// The start conversation on a new slate (slate mode of start.interview.turn): the person's words from /new are the
// first message, sent once when the panel first opens; each answer after is one turn; the plan the agent proposes is
// kept on the slate by the server, so Build it names only the slate (start.talk.build). The transcript is kept in this
// browser (slatebox.startTalk.<shareId>), so a reload keeps the talk; the server never takes it back as its own words.
const M = CONSTANTS.methods.start
const storeKey = (shareId) => `slatebox.startTalk.${shareId}`
let counter = 0
const newId = () => { counter += 1; return `talk-${Date.now().toString(36)}-${counter}` }

/** The kept talk: [{ id, role: 'user' | 'assistant' | 'status', content, suggestions?, plan?, auto? }] (auto: an answer
 * the page sent for the person when a question's wait ran out, growth tick 61). */
export function readTalk(shareId) {
  try {
    const rows = JSON.parse(localStorage.getItem(storeKey(shareId)) || '[]')
    return Array.isArray(rows) ? rows.filter((row) => row && ['user', 'assistant', 'status'].includes(row.role) && typeof row.content === 'string').slice(-40) : []
  } catch { return [] }
}
const keepTalk = (shareId, rows) => { try { localStorage.setItem(storeKey(shareId), JSON.stringify(rows.slice(-40))) } catch { /* private browsing: the talk lasts this visit */ } }

const reasonOf = (error, fallback) => error?.reason || error?.message || fallback

export default function useStartTalk({ shareId, brief, onBuilt, typing = false }) {
  const [turns, setTurns] = useState(() => readTalk(shareId))
  const [waiting, setWaiting] = useState(null) // null | 'ask' | 'plan' | 'build'
  const [error, setError] = useState(null) // { code, message }
  const [refusal, setRefusal] = useState(null)
  const now = useRef(turns)
  const sentFirst = useRef(false)
  // growth tick 61: whether this talk is built (the countdowns never run again after it)
  const [built, setBuilt] = useState(false)

  const store = useCallback((next) => { now.current = next; setTurns(next); keepTalk(shareId, next) }, [shareId])
  const plan = [...turns].reverse().find((turn) => turn.plan)?.plan ?? null
  const answers = turns.filter((turn) => turn.role === 'user').length

  const send = useCallback(async (said, { planNow = false, auto = false } = {}) => {
    const words = String(said ?? '').trim()
    if (!words || waiting) return false
    // the history the server reads: the person's and the agent's turns only (status lines are the server's own, for the eye)
    const history = startHistoryFor(now.current.filter((turn) => turn.role !== 'status').map((turn) => ({ role: turn.role, content: turn.plan ? planTurnText(turn.plan) : turn.content })))
    const mine = { id: newId(), role: 'user', content: words, ...(auto && { auto: true }) }
    store([...now.current, mine])
    setError(null)
    setRefusal(null)
    const planning = planNow || Boolean(plan) || answers + 1 >= START_LIMITS.talkPlanBy
    setWaiting(planning ? 'plan' : 'ask')
    try {
      const out = await Meteor.callAsync(M.interview.turn, { shareId, message: words, history, planNow })
      const status = (out.siteStatus || []).filter((line) => typeof line === 'string' && line).map((line) => ({ id: newId(), role: 'status', content: line }))
      // the agent could not answer: the server put the job board their words name on this slate (the page draws it live);
      // Slatebox says so in its own words, and the talk goes on
      const reply = out.fallback
        ? { id: newId(), role: 'assistant', content: START_TALK_WORDS.fallbackBoard.replace('{title}', out.plan?.title || 'your board'), fallback: true }
        : out.plan
        ? { id: newId(), role: 'assistant', content: planTurnLines(out.plan).lead, plan: out.plan }
        : { id: newId(), role: 'assistant', content: out.reply, ...(Array.isArray(out.suggestions) && out.suggestions.length && { suggestions: out.suggestions.slice(0, 4) }) }
      store([...now.current, ...status, reply])
      return true
    } catch (requestError) {
      // the turn that did not go is taken away (the first message stays on the canvas as the slate's note, and above the talk)
      store(now.current.filter((turn) => turn.id !== mine.id))
      const code = requestError?.error
      if (isCreditRefusal(code) || isGuestRefusal(requestError)) setRefusal({ error: code, reason: requestError.reason, details: requestError.details, message: words })
      else setError({ code, message: reasonOf(requestError, START_WORDS.failed) })
      return false
    } finally {
      setWaiting(null)
    }
  }, [shareId, waiting, plan, answers, brief, store])

  // The first message is their words from /new: sent once, when the talk has no turns yet.
  useEffect(() => {
    if (sentFirst.current || !brief || now.current.length) return
    sentFirst.current = true
    send(brief)
  }, [brief])

  const build = useCallback(async ({ auto = false } = {}) => {
    if (waiting) return
    setWaiting('build')
    setError(null)
    setRefusal(null)
    try {
      const out = await Meteor.callAsync(M.talk.build, { shareId, ...(auto === true && { auto: true }) })
      setBuilt(true)
      // a guest the meter refused: the job board their words name is on the slate instead, and the way on is saving
      if (out.fallback) { setError({ code: 'guest', message: START_TALK_WORDS.guestBoard }); return }
      store([...now.current, { id: newId(), role: 'status', content: out.drawBrief ? START_TALK_WORDS.drawing : START_TALK_WORDS.building }])
      // the boards are drawn in place as they land (Canvas.jsx); the drawing's brief goes to Ask Slatebox in memory
      onBuilt?.(out)
    } catch (requestError) {
      const code = requestError?.error
      if (code === 'guest') setError({ code, message: START_TALK_WORDS.buildSave })
      else if (isCreditRefusal(code)) setRefusal({ error: code, reason: requestError.reason, details: requestError.details, message: null })
      else setError({ code, message: reasonOf(requestError, START_WORDS.failed) })
    } finally {
      setWaiting(null)
    }
  }, [shareId, waiting, store, onBuilt])

  // Something on the slate within the first exchange (growth tick 61): what the talk does next on its own, counted down
  // a second at a time; typing, a tap, Not yet or Change something stops it (useTalkAuto.js, shared with the start page's talk).
  const { auto, hold } = useTalkAuto({ turns, waiting, error, refusal, built, typing, go: (next) => {
    if (next.kind === 'plan') send(AUTO_GO, { planNow: true, auto: true })
    else build({ auto: true })
  } })

  return { turns, plan, waiting, error, refusal, answers, send, build, auto, hold, full: answers >= START_LIMITS.talkAnswers }
}
