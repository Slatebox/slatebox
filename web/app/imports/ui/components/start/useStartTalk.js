import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../api/common/constants'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import { isCreditRefusal } from '../PayNotice'
import { AUTO_GO, START_LIMITS, START_TALK_WORDS, START_WORDS, planTurnLines, planTurnText, startHistoryFor, talkAutoStep } from '../../../api/common/start-interview.mjs'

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
/** The drawing a Build it left to draw, once the page has reloaded with its boards (Canvas.jsx hands it to Ask Slatebox). */
export const DRAW_KEY = (shareId) => `slatebox.startTalk.draw.${shareId}`

const reasonOf = (error, fallback) => error?.reason || error?.message || fallback

export default function useStartTalk({ shareId, brief, onBuilt, typing = false }) {
  const [turns, setTurns] = useState(() => readTalk(shareId))
  const [waiting, setWaiting] = useState(null) // null | 'ask' | 'plan' | 'build'
  const [error, setError] = useState(null) // { code, message }
  const [refusal, setRefusal] = useState(null)
  const now = useRef(turns)
  const sentFirst = useRef(false)
  // growth tick 61: the turn the person held (Not yet, Change something, typing), and whether this talk is built
  const [held, setHeld] = useState(null)
  const [built, setBuilt] = useState(false)
  const [left, setLeft] = useState(null)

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
      const reply = out.plan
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
      store([...now.current, { id: newId(), role: 'status', content: out.drawBrief ? START_TALK_WORDS.drawing : START_TALK_WORDS.building }])
      if (out.drawBrief) { try { localStorage.setItem(DRAW_KEY(shareId), out.drawBrief) } catch { /* drawn from the button below instead */ } }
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
  // a second at a time; typing, a tap, Not yet or Change something stops it (talkAutoStep).
  const step = talkAutoStep({ turns, waiting, error, refusal, built, held, typing })
  const stepKey = step ? `${step.kind}:${step.turnId}` : null
  const go = useRef(null)
  go.current = (next) => {
    if (next.kind === 'plan') send(AUTO_GO, { planNow: true, auto: true })
    else build({ auto: true })
  }
  useEffect(() => {
    if (!step) { setLeft(null); return undefined }
    let n = step.seconds
    setLeft(n)
    if (n <= 0) { go.current(step); return undefined }
    const timer = setInterval(() => {
      n -= 1
      setLeft(n)
      if (n <= 0) { clearInterval(timer); go.current(step) }
    }, 1000)
    return () => clearInterval(timer)
  }, [stepKey])
  const hold = useCallback(() => { if (step) setHeld(step.turnId) }, [stepKey])
  const auto = step && left !== null ? { kind: step.kind, left: Math.max(0, left) } : null

  return { turns, plan, waiting, error, refusal, answers, send, build, auto, hold, full: answers >= START_LIMITS.talkAnswers }
}
