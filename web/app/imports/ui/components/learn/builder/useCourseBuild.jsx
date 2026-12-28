// The course builder page's state (public courses u07): one build through courses.build.* (the same actions MCP, the
// API and the CLI call), the preview's slates (courses.build.preview) and the publish (courses.publish). The calls are
// handed in (`call(method, input)`) and so is `ensureUser()` (the page makes a guest on the first send, as /new does),
// so tests drive it with stand-ins. .jsx so plain node tests load it.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useReleaseHold } from '../../../../api/client/release-hold.mjs'
import { BUILDER_WORDS, TOPIC_MAX, answerInput, composerMode, isGoNow, refusalWords, sharedIn, skipInput, upgradeCard } from '../../../../api/common/learn/course-builder-ui.mjs'

const POLL_MS = 4000
const BEAT_MS = 450

export default function useCourseBuild({ call, ensureUser = async () => {}, initialTopic = '', initialSlate = '', initialDraftId = null, reducedMotion = false, poll = POLL_MS, beat = BEAT_MS }) {
  const [draft, setDraft] = useState(null)
  // a course from the person's own resources (owner 2026-12-05), before it starts: what they shared and said
  // ({ message, items: [resource views], unreadable: [...], brief, go }), files they attached, the upgrade card, and the
  // talk's turns as they were said (the server keeps the plan; the page keeps the words)
  const [shared, setShared] = useState(null)
  const [attachments, setAttachments] = useState([])
  // a slate Ask Slatebox sent here ("make this slate a course"): read with the rest when the person sends
  const [slate, setSlate] = useState(initialSlate || '')
  const [upgrade, setUpgrade] = useState(null)
  const [said, setSaid] = useState([])
  const [value, setValue] = useState(initialTopic)
  const [target, setTarget] = useState(null)
  const [picks, setPicks] = useState({ audience: null, minutes: null })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [shown, setShown] = useState(0)
  const [preview, setPreview] = useState(null)
  const [previewing, setPreviewing] = useState(null)
  const [published, setPublished] = useState(null)
  // (the talk's words, what was shared and the previews are only on this page)
  useReleaseHold(busy || previewing || value.trim() || attachments.length || shared || ((said.length || draft) && !published))
  // the part the author last changed (kept, discarded, revised, fixed): the live slate follows it, and a change that
  // waits on it (a revision) is what the slate shows in place
  const [touched, setTouchedState] = useState(null)
  const touchedRef = useRef(null)
  const setTouched = useCallback((id) => { touchedRef.current = id; setTouchedState(id) }, [])
  const draftRef = useRef(null)
  draftRef.current = draft
  const callRef = useRef(call)
  callRef.current = call

  const heard = useCallback((next) => {
    if (!next) return
    setDraft(next)
    if (next.stage !== 'ready') setShown(0)
  }, [])
  const refused = useCallback((error) => {
    // courses from your own posts not open here: the upgrade card (Cloud), or the administrator's words (self-host)
    const card = upgradeCard(error)
    if (card) { setUpgrade(card); return }
    setNotice({ ...refusalWords(error), tone: error?.error === 'course_busy' ? 'warn' : 'error' })
  }, [])
  const run = useCallback(async (fn) => {
    setBusy(true)
    setNotice(null)
    try { return await fn() } catch (error) { refused(error); return null } finally { setBusy(false) }
  }, [refused])

  // A build reopened from My courses (Edit, Keep building): read once, then it carries on as if it never left.
  useEffect(() => {
    if (!initialDraftId) return undefined
    let live = true
    run(() => callRef.current('courses.build.status', { draftId: initialDraftId })).then((out) => {
      const found = out?.drafts?.[0]
      if (live && found) { heard(found); setValue('') }
    })
    return () => { live = false }
  }, [initialDraftId]) // eslint-disable-line react-hooks/exhaustive-deps

  // While the agent works, the build is read again now and then: a long answer may outlive its call.
  useEffect(() => {
    if (draft?.stage !== 'working' || !draft.draftId) return undefined
    const timer = setInterval(async () => {
      try {
        const out = await callRef.current('courses.build.status', { draftId: draftRef.current.draftId })
        const fresh = out?.drafts?.[0]
        if (fresh && fresh.stage !== 'working') heard(fresh)
        else if (fresh?.working && fresh.working !== draftRef.current?.working) setDraft(fresh)
      } catch { /* the next look tries again */ }
    }, poll)
    return () => clearInterval(timer)
  }, [draft?.stage, draft?.draftId, poll])

  // The drafted parts arrive one by one (all at once under reduced motion).
  const count = draft?.stage === 'ready' ? (draft.sections || []).length : 0
  useEffect(() => {
    if (!count) return undefined
    if (reducedMotion || shown >= count) { if (shown < count) setShown(count); return undefined }
    const timer = setTimeout(() => setShown((n) => Math.min(count, n + 1)), shown === 0 ? 0 : beat)
    return () => clearTimeout(timer)
  }, [count, shown, reducedMotion, beat])

  // The preview follows the draft: every change to it is played as the slates it would publish as. A revision just
  // asked for is shown in place (the slate the author keeps or discards it from); otherwise the course as it stands.
  const loadPreview = useCallback(async (sectionId = null) => {
    const now = draftRef.current
    if (now?.stage !== 'ready' || !now.draftId) return
    try {
      const out = await callRef.current('courses.build.preview', { draftId: now.draftId, ...(sectionId && { sectionId }) })
      setPreview(out)
      setPreviewing(out?.pending ? sectionId : null)
    } catch (error) {
      setPreview(null)
      refused(error)
    }
  }, [refused])
  const version = draft?.stage === 'ready' ? JSON.stringify((draft.sections || []).map((s) => [s.sectionId, s.status, s.versions, Boolean(s.pending)])) : ''
  useEffect(() => {
    if (!version) return
    const id = touchedRef.current
    const waiting = id && (draftRef.current?.sections || []).some((s) => s.sectionId === id && s.pending)
    loadPreview(waiting ? id : null)
  }, [version])

  const mode = composerMode(draft, target)

  /**
   * The person shared their own material (links, a long paste, attached files): each is read and kept
   * (courses.resources.add), one chip each; then the one step "go now" never skips, the inline "I wrote this or have
   * the right to use it", shown on the conversation (startShared sends it).
   */
  const share = useCallback(async (words, files, slateId = '') => {
    const found = sharedIn(words)
    const inputs = [...(slateId ? [{ slateId }] : []), ...found.urls.map((url) => ({ url })), ...(found.paste ? [{ text: found.paste }] : []), ...files.map((f) => ({ upload: { name: f.name, base64: f.base64 } }))]
    const go = isGoNow(words)
    setUpgrade(null)
    const echo = words.length > 400 ? `${words.slice(0, 380).replace(/\s+\S*$/, '')}…` : words
    setShared({ message: [echo, ...files.map((f) => f.name)].filter(Boolean).join(' · '), items: [], unreadable: [], brief: found.words, go, reading: inputs.length })
    setDraft(null); setPreview(null); setPublished(null); setTouched(null); setSaid([])
    const out = await run(async () => {
      await ensureUser()
      const items = []
      const unreadable = []
      for (const input of inputs) {
        // one at a time: each read counts against today's reads, and the chips arrive in the order shared
        const read = await callRef.current('courses.resources.add', input) // eslint-disable-line no-await-in-loop
        if (read?.readable) items.push(read)
        else unreadable.push({ label: input.url || input.upload?.name || (input.slateId ? 'This slate' : 'Your text'), message: read?.message || 'Slatebox could not read that.' })
      }
      return { items, unreadable }
    })
    if (!out) { setShared(null); return }
    setShared((had) => ({ ...had, ...out, reading: 0 }))
    setValue('')
    setAttachments([])
    setSlate('')
  }, [run, ensureUser, setTouched])

  /** The person confirmed the shared resources are theirs to use: start the course (go: build straight away). */
  const startShared = useCallback(async ({ go = false, credit = '' } = {}) => {
    const now = shared
    if (!now?.items?.length) return
    const out = await run(() => callRef.current('courses.build.start', {
      resources: now.items.map((r) => r.resourceId), attest: true, ...(now.brief && { brief: now.brief.slice(0, 600) }), ...(go && { go: true }), ...(credit && { credit: credit.slice(0, 120) }),
    }))
    if (out) { heard(out); setPicks({ audience: null, minutes: null }) }
  }, [shared, run, heard])

  const send = useCallback(async () => {
    const words = value.trim()
    if (mode.mode === 'topic') {
      // links, a long paste or attached files: a course from the person's own material
      const found = sharedIn(words)
      if (found.urls.length || found.paste || attachments.length || slate) { await share(words, attachments, slate); return }
      if (!words) return
      if (words.length > TOPIC_MAX) { setNotice({ text: BUILDER_WORDS.topicTooLong, tone: 'error' }); return }
      const out = await run(async () => {
        await ensureUser()
        return callRef.current('courses.build.start', { topic: words })
      })
      if (out) {
        heard(out.draftId ? out : { ...out, topic: words })
        setPicks({ audience: null, minutes: null })
        setPublished(null)
        setPreview(null)
        setTouched(null)
        if (out.stage !== 'declined') setValue('')
      }
    } else if (mode.mode === 'angle') {
      const now = draftRef.current
      setDraft({ ...now, stage: 'working', working: 'research' })
      const out = await run(() => callRef.current('courses.build.answer', answerInput(now.draftId, { ...picks, angle: words })))
      if (out) { heard(out); setValue('') } else setDraft(now)
    } else if (mode.mode === 'talk') {
      if (!words) return
      const now = draftRef.current
      setSaid((had) => [...had, words])
      const out = await run(() => callRef.current('courses.build.talk', { draftId: now.draftId, message: words }))
      if (out) { heard(out); setValue('') } else setSaid((had) => had.slice(0, -1))
    } else if (mode.mode === 'revise') {
      if (!words) return
      const out = await run(() => callRef.current('courses.build.revise', { draftId: draftRef.current.draftId, sectionId: mode.sectionId, message: words }))
      if (out) { setTouched(mode.sectionId); heard(out); setValue(''); setTarget(null) }
    }
  }, [value, mode.mode, mode.sectionId, picks, run, heard, ensureUser, setTouched, attachments, share, slate])

  const skip = useCallback(async () => {
    const now = draftRef.current
    setDraft({ ...now, stage: 'working', working: 'research' })
    // "Just build it" keeps the audience and the length already picked: it skips only what is left (the angle)
    const out = await run(() => callRef.current('courses.build.answer', skipInput(now.draftId, picks)))
    if (out) heard(out)
    else setDraft(now)
  }, [run, heard, picks])

  const retry = useCallback(async () => {
    const now = draftRef.current
    const interview = now.interview || {}
    const input = interview.skipped || !interview.audience ? skipInput(now.draftId, interview) : answerInput(now.draftId, interview)
    setDraft({ ...now, stage: 'working', working: 'research' })
    const out = await run(() => callRef.current('courses.build.answer', input))
    if (out) heard(out)
    else setDraft(now)
  }, [run, heard])

  const choose = useCallback(async (method, sectionId) => {
    const out = await run(() => callRef.current(method, { draftId: draftRef.current.draftId, sectionId }))
    if (out) { setTouched(sectionId); heard(out) }
  }, [run, heard, setTouched])

  /** A suggested part's button (course-builder-ui.mjs sectionActions). */
  const act = useCallback(async (action, sectionId) => {
    if (action === 'keep' || action === 'bringBack' || action === 'keepChange') return choose('courses.build.keep', sectionId)
    if (action === 'discard' || action === 'discardChange') return choose('courses.build.discard', sectionId)
    if (action === 'revise') { setTarget(sectionId); return null }
    if (action === 'showChange') return loadPreview(sectionId)
    return null
  }, [choose, loadPreview])

  /** A checklist item's Fix this: keep the part back, or revise the part it names with the item's own hint. */
  const fix = useCallback(async (item) => {
    if (item.action === 'keep') return choose('courses.build.keep', item.sectionId)
    const out = await run(() => callRef.current('courses.build.revise', { draftId: draftRef.current.draftId, sectionId: item.sectionId, message: item.message }))
    if (out) { setTouched(item.sectionId); heard(out) }
    return out
  }, [choose, run, heard, setTouched])

  /**
   * The author's own fix for what keeps the course from being shared (coaching's manual, fix/builder-coach-blocker):
   * a question for a section's knowledge check, or the source a step rests on (courses.build.component, no agent
   * call, kept at once: the checklist comes back read again), or leaving the section out.
   */
  const fixMyself = useCallback(async (manual, input) => {
    const now = draftRef.current
    if (!now?.draftId || !manual) return null
    if (manual.action === 'discard') return choose('courses.build.discard', manual.sectionId)
    const out = await run(() => callRef.current('courses.build.component', { draftId: now.draftId, ...input }))
    if (out) { setTouched(manual.sectionId); heard(out) }
    return out
  }, [choose, run, heard, setTouched])

  /**
   * The person's yes to the coaching (owner 2026-12-05: the quality bar never refuses; Slatebox makes the course better
   * in the conversation): the improvements offered are made, kept, and the course reviewed again.
   */
  const improve = useCallback(async () => {
    const now = draftRef.current
    if (!now?.draftId) return null
    const out = await run(() => callRef.current('courses.build.improve', { draftId: now.draftId }))
    if (out) { (out.improved?.applied || []).forEach((a) => setTouched(a.sectionId)); heard(out) }
    return out
  }, [run, heard, setTouched])

  /** The preview's answer to one component: checked against the draft's keys, saved nowhere. */
  const tryAnswer = useCallback((input) => callRef.current('courses.build.try', { draftId: draftRef.current.draftId, ...(previewing && { sectionId: previewing }), ...input }), [previewing])

  const publish = useCallback((input) => callRef.current('courses.publish', input), [])
  const done = useCallback((out) => setPublished(out), [])

  const reset = useCallback(() => {
    setDraft(null); setPreview(null); setPreviewing(null); setPublished(null); setTarget(null); setValue(''); setNotice(null); setShown(0); setTouched(null)
    setShared(null); setAttachments([]); setUpgrade(null); setSaid([]); setSlate('')
  }, [setTouched])

  /** A file the person attached (read in the browser as base64; the server reads and checks it). */
  const attach = useCallback((file) => setAttachments((had) => [...had.filter((f) => f.name !== file.name), file].slice(0, 5)), [])
  const unattach = useCallback((name) => setAttachments((had) => had.filter((f) => f.name !== name)), [])

  return {
    draft, value, setValue, target, setTarget, picks, pick: (name, v) => setPicks((had) => ({ ...had, [name]: v })), busy, notice, setNotice, shown,
    preview, previewing, published, touched, mode, send, skip, retry, act, fix, improve, fixMyself, tryAnswer, publish, done, reset, loadPreview,
    shared, setShared, share, startShared, attachments, attach, unattach, upgrade, setUpgrade, said, slate, setSlate,
  }
}
