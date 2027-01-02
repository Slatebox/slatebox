import { useCallback, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import CONSTANTS from '../../../api/common/constants'
import { isGuestRefusal } from '../../../api/common/guest-save.mjs'
import { isCreditRefusal } from '../PayNotice'
import { AUTO_GO, START_LIMITS, START_TALK_WORDS, START_WORDS, builtWords, planTurnLines, planTurnText, startHistoryFor, talkWords } from '../../../api/common/start-interview.mjs'
import useTalkAuto from './useTalkAuto'
import { ownerOf, wordsBelong } from '../../../api/common/clear-browser-storage.mjs'
import { dropRefused, keepRefused, readRefused, readTalk, storeKey } from './keptTalk.mjs'
import { countRefused } from '../../../api/client/ownCounts'
import { askNamed, leaveAsks } from '../../../api/client/leftAsks'
import { PANE_WORDS, filesSent, keepRows, withLeftOut } from '../../../api/common/ask-pane.mjs'

export { readTalk }

// The start conversation on a new slate (slate mode of start.interview.turn): the person's words from /new are the
// first message, sent once when the panel first opens; each answer after is one turn; the plan the agent proposes is
// kept on the slate by the server, so Build it names only the slate (start.talk.build). The transcript is kept in this
// browser (slatebox.startTalk.<shareId>), so a reload keeps the talk; the server never takes it back as its own words.
const M = CONSTANTS.methods.start
let counter = 0
const newId = () => { counter += 1; return `talk-${Date.now().toString(36)}-${counter}` }

const keepTalk = (shareId, rows, whose) => { if (wordsBelong(whose, Meteor.userId())) try { keepRows(localStorage, storeKey(shareId), rows) } catch { /* private browsing: the talk lasts this visit */ } }

const BUILD = 'Build it'
const reasonOf = (error, fallback) => error?.reason || error?.message || fallback

export default function useStartTalk({ shareId, brief, onBuilt, typing = false }) {
  const [turns, setTurns] = useState(() => readTalk(shareId))
  const [waiting, setWaiting] = useState(null) // null | 'ask' | 'plan' | 'build'
  const [error, setError] = useState(null) // { code, message }
  // (refused before the page was loaded again: said again, and nothing is asked for it)
  const [refusal, setRefusal] = useState(() => readRefused(shareId, Meteor.userId()))
  const now = useRef(turns)
  const whose = useRef(null)
  whose.current ??= ownerOf(Meteor.userId())
  const sentFirst = useRef(false)
  // which turn is waited for (Stop: its answer is dropped), and the files it waits for first
  const turnNo = useRef(0)
  const [waitsFor, setWaitsFor] = useState(null)
  // growth tick 61: whether this talk is built (the countdowns never run again after it)
  const [built, setBuilt] = useState(false)

  const store = useCallback((next) => { now.current = next; setTurns(next); keepTalk(shareId, next, whose.current) }, [shareId])
  // what a guest was refused is kept in this browser, and goes on once they have saved their work (useSentAgain). → whether it will
  const keepsRefused = (error, one) => isGuestRefusal(error) && wordsBelong(whose.current, Meteor.userId()) && keepRefused(shareId, { ...one, who: Meteor.userId() })
  const plan = [...turns].reverse().find((turn) => turn.plan)?.plan ?? null
  const answers = turns.filter((turn) => turn.role === 'user').length

  // batch: the files sent with it (useChatFiles take). sent: files of this message that were sent already (Try again).
  const send = useCallback(async (said, { planNow = false, auto = false, batch = null, sent = null } = {}) => {
    const words = String(said ?? '').trim()
    if (!words || waiting) return false
    // the history the server reads: the person's and the agent's turns only (status lines are the server's own, for the eye)
    const history = startHistoryFor(now.current.filter((turn) => turn.role !== 'status').map((turn) => ({ role: turn.role, content: turn.plan ? planTurnText(turn.plan) : turn.content })))
    const mine = { id: newId(), role: 'user', content: words, ...(auto && { auto: true }), ...((batch?.files || sent) && { files: batch?.files ?? sent }) }
    // the server remembers no file from one message to the next: every one of this talk goes along again
    const before = filesSent(now.current)
    const no = ++turnNo.current
    store([...now.current, mine])
    setError(null)
    setRefusal(null)
    dropRefused(shareId)
    const planning = planNow || Boolean(plan) || answers + 1 >= START_LIMITS.talkPlanBy
    setWaiting(planning ? 'plan' : 'ask')
    try {
      let files = null
      if (batch) {
        if (!batch.done) setWaitsFor(batch.names)
        files = await batch.ready().catch(() => null)
        if (no !== turnNo.current) return true
        setWaitsFor(null)
        if (!files) {
          batch.back()
          store(now.current.filter((turn) => turn.id !== mine.id))
          setError({ code: 'files', message: PANE_WORDS.notUploaded(...batch.missing()) })
          return false
        }
        store(now.current.map((turn) => (turn.id === mine.id ? { ...turn, files: files.map(({ id, name, kind }) => ({ id, name, kind })) } : turn)))
      }
      const own = files ?? sent ?? [], along = filesSent([{ files: before }, { files: own }])
      const turnWith = (list) => askNamed(shareId, (ask) => Meteor.callAsync(M.interview.turn, { ask, shareId, message: words, history, planNow, ...(list.length > 0 && { files: list.map(({ id }) => id) }) }))
      // (one of an earlier message that is no longer kept is left out)
      const out = await turnWith(along).catch((failure) => { if (failure?.error === 'file-gone' && along.length > own.length) return turnWith(own); throw failure })
      // stopped meanwhile: what it says is dropped
      if (no !== turnNo.current) return true
      const status = (out.siteStatus || []).filter((line) => typeof line === 'string' && line).map((line) => ({ id: newId(), role: 'status', content: line }))
      // the agent could not answer: the server put the board they asked for on this slate, with no card (the page draws it live);
      // Slatebox says so in its own words, and the talk goes on
      const reply = out.fallback
        ? { id: newId(), role: 'assistant', content: START_TALK_WORDS.fallbackBoard, fallback: true }
        : out.plan
        ? { id: newId(), role: 'assistant', content: planTurnLines(out.plan).lead, plan: out.plan }
        : { id: newId(), role: 'assistant', content: withLeftOut(out.reply, out.files), ...(out.waits === true && { waits: true }), ...(Array.isArray(out.suggestions) && out.suggestions.length && { suggestions: out.suggestions.slice(0, 4) }) }
      store([...now.current, ...status, reply])
      return true
    } catch (requestError) {
      if (no !== turnNo.current) return true
      // the turn that did not go is taken away (the first message stays above the talk)
      const went = now.current.find((turn) => turn.id === mine.id)?.files?.filter(({ id }) => id) ?? []
      // (its files are with the words again)
      batch?.back()
      store(now.current.filter((turn) => turn.id !== mine.id))
      const code = requestError?.error
      countRefused(requestError)
      if (isCreditRefusal(code) || isGuestRefusal(requestError)) {
        const refused = { error: code, reason: requestError.reason, details: requestError.details, message: words, ...(went.length && { files: went }) }
        setRefusal({ ...refused, goesOn: keepsRefused(requestError, { ...refused, id: mine.id, planNow, auto }) })
      }
      // (again: Try again sends the same words)
      else setError({ code, message: reasonOf(requestError, START_WORDS.failed), again: () => send(words, { planNow, auto, sent: went.length ? went : null }), words })
      return false
    } finally {
      if (no === turnNo.current) { setWaiting(null); setWaitsFor(null) }
    }
  }, [shareId, waiting, plan, answers, brief, store])

  // Stop: what is being thought of is dropped, and their words stay said, to send again or to say another way.
  const stop = useCallback(() => {
    turnNo.current += 1
    leaveAsks(shareId)
    setWaiting(null)
    setWaitsFor(null)
    store([...now.current, { id: newId(), role: 'status', content: PANE_WORDS.stopped, stopped: true }])
  }, [shareId, store])
  const again = useCallback(() => {
    const last = now.current.findLast((turn) => turn.role === 'user')
    if (!last || waiting) return
    store(now.current.filter((turn) => turn.id !== last.id && !turn.stopped))
    send(last.content, { sent: last.files?.some(({ id }) => id) ? last.files : null })
  }, [send, store, waiting])

  // The first message is their words from /new: sent once, when the talk has no turns yet.
  useEffect(() => {
    // (refused already: useSentAgain sends it once they have saved their work)
    if (sentFirst.current || !brief || now.current.length || readRefused(shareId, Meteor.userId())) return
    sentFirst.current = true
    send(brief)
  }, [brief])

  const build = useCallback(async ({ auto = false } = {}) => {
    if (waiting) return
    setWaiting('build')
    setError(null)
    setRefusal(null)
    dropRefused(shareId)
    try {
      const out = await Meteor.callAsync(M.talk.build, { shareId, ask: Random.id(), ...(auto === true && { auto: true }) })
      setBuilt(true)
      store([...now.current, { id: newId(), role: 'status', content: out.missing?.length ? talkWords('drawingWithout', { names: out.missing.join(', ') }) : out.drawBrief ? START_TALK_WORDS.drawing : START_TALK_WORDS.building },
        ...(out.boards > 0 ? [{ id: newId(), role: 'assistant', content: builtWords(plan, out.boards) }] : [])])
      // the boards are drawn in place as they land (Canvas.jsx); the drawing's brief goes to Ask Slatebox in memory
      onBuilt?.(out)
    } catch (requestError) {
      const code = requestError?.error
      countRefused(requestError)
      const refused = { error: code, reason: requestError?.reason, details: requestError?.details, message: null, build: true }
      if (isGuestRefusal(requestError)) setRefusal({ ...refused, goesOn: keepsRefused(requestError, { ...refused, id: newId(), message: plan?.title || brief || BUILD, auto }) })
      else if (isCreditRefusal(code)) setRefusal(refused)
      else setError({ code, message: reasonOf(requestError, START_WORDS.failed) })
    } finally {
      setWaiting(null)
    }
  }, [shareId, waiting, store, onBuilt, plan, brief])

  // Something on the slate within the first exchange (growth tick 61): what the talk does next on its own, counted down
  // a second at a time; typing, a tap, Not yet or Change something stops it (useTalkAuto.js, shared with the start page's talk).
  const { auto, going, hold, reach } = useTalkAuto({ turns, waiting, error, refusal, built, typing, go: (next) => {
    if (next.kind === 'plan') send(AUTO_GO, { planNow: true, auto: true })
    else build({ auto: true })
  } })

  return { turns, plan, waiting, waitsFor, error, refusal, answers, send, stop, again, stopped: turns.at(-1)?.stopped === true, build, auto, going, hold, reach, full: answers >= START_LIMITS.talkAnswers }
}
