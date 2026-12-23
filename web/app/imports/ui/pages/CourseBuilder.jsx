// Build a public course by talking with the agent (/courses/new?topic=..., public courses u07). Anyone can: a visitor
// becomes a guest on their first send, as on /new. On the right, Ask Slatebox in course-builder mode: the topic, the
// interview's chips, the agent at work, each drafted part as a suggestion to keep, discard or revise, what is left of
// the build's agent time in plain words, the quality checklist with Fix this, and Publish. On the left, the course AS
// the slate it compiles to (a course IS a slate: compileCourse() is the only renderer), live on the canvas and
// read-only (CourseLiveSlate: the presenter's read-only mount, the native boards), redrawn as parts are kept,
// discarded or revised, the camera flying to the part the conversation is on. Play the course enters the preview:
// the presenter's learn mode under the course bar, its answers checked and saved nowhere. A phone keeps the compact
// pane (title, what the course holds, Play) with See the slate to open the live slate.
// noindex (a person's work in progress; the server says so in the page head too).
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useLocation } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { BUILDER_WORDS, RESOURCE_WORDS, draftFromQuery, resourcesFromQuery, topicFromQuery } from '../../api/common/learn/course-builder-ui.mjs'
import { usePaySheet } from '../components/billing/pay/PaySheetHost'
import { LIVE_WORDS, arrivingSection, liveFocus, regionChips, sectionRegions } from '../../api/common/learn/course-builder-slate.mjs'
import ConversationPanel, { ConversationComposer } from '../components/ConversationPanel'
import { STUDENT_LOCKS, isStudentAccount } from '../../api/common/classroom.mjs'
import CourseBuilderTurns from '../components/learn/builder/CourseBuilderTurns'
import CoursePublishDialog from '../components/learn/builder/CoursePublishDialog'
import useCourseBuild from '../components/learn/builder/useCourseBuild'
import { lazyInside as lazy } from '../common/guarded'

// The preview loads the engine, so it comes with its own chunk when there is a course to play.
const CoursePreviewPlayer = lazy(() => import('../components/learn/builder/CoursePreviewPlayer'))
CoursePreviewPlayer.what = 'The preview'
// The live slate loads the engine too: its own chunk, once there is a course to show.
const CourseLiveSlate = lazy(() => import('../components/learn/builder/CourseLiveSlate'))
CourseLiveSlate.what = 'The course'

// Writes carry an idempotency key, so a retried send (a reconnect) runs once.
const WRITES = new Set(['courses.build.start', 'courses.build.answer', 'courses.build.revise', 'courses.build.keep', 'courses.build.discard', 'courses.publish', 'courses.resources.add', 'courses.build.talk', 'courses.build.improve'])
// the files a person may attach to make a course from (PDF, Word and PowerPoint wait for their readers)
const ATTACH_TYPES = '.txt,.md,.markdown,.html,.htm,.vtt,.srt'
const readFileBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result || '').replace(/^data:[^,]*,/, ''))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})
const call = (method, input) => (WRITES.has(method) ? Meteor.callAsync(method, input, { idempotencyKey: Random.id(24) }) : Meteor.callAsync(method, input))

function useNoindex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    meta.setAttribute('data-course-builder-robots', '')
    document.head.appendChild(meta)
    document.title = 'Build a course · Slatebox'
    return () => meta.remove()
  }, [])
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function CourseBuilder() {
  useNoindex()
  const location = useLocation()
  // ?topic= starts the words; ?from=<link to the person's post> puts the link in the message box (nothing is read or
  // built until they send it)
  // (and Ask Slatebox's Make it a course card: ?also= more links, ?slate= this slate, ?go=1 "go now": read at once, so
  // the one click left is the confirmation)
  const asked = useMemo(() => resourcesFromQuery(location.search), [])
  const initialTopic = useMemo(() => [asked.from, ...(asked.also || [])].filter(Boolean).concat(asked.go && (asked.from || asked.slate) ? ['go now'] : []).join(' ') || topicFromQuery(location.search), [])
  // Edit or Keep building on My courses reopens that build (?draft=<id>)
  const initialDraftId = useMemo(() => draftFromQuery(location.search), [])
  const paySheet = usePaySheet()
  const fileRef = useRef(null)
  const build = useCourseBuild({ call, ensureUser: async () => { if (!Meteor.userId()) await createAnonymousUser() }, initialTopic, initialSlate: asked.slate || '', initialDraftId, reducedMotion: reduced() })
  // "Build it now" from Ask Slatebox: what it named is read straight away (nothing is built until the person confirms)
  useEffect(() => { if (asked.go && (asked.from || asked.slate)) build.send() }, [])
  const { draft, preview, mode } = build
  const [panelOpen, setPanelOpen] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [today, setToday] = useState(null)
  // the part's card the author points at or tabs into (the live slate flies there), and a phone's See the slate
  const [hovered, setHovered] = useState(null)
  const [seeSlate, setSeeSlate] = useState(false)
  const phone = useMediaQuery('(max-width:599.95px)')
  const inputRef = useRef(null)

  // A busy day says so before anyone starts (signed in or a guest already: a visitor is not made a guest to ask).
  useEffect(() => {
    if (!Meteor.userId()) return
    Meteor.callAsync('learn.publicCourses.today', {}).then(setToday).catch(() => {})
  }, [])
  // Revise this step puts the cursor in the message box, ready for the change.
  useEffect(() => { if (mode.mode === 'revise') requestAnimationFrame(() => inputRef.current?.focus()) }, [mode.mode, mode.sectionId])
  // a new course plays from its cover
  useEffect(() => { if (!preview) setPlaying(false) }, [preview])

  const user = Meteor.user?.()
  const guest = !user || Boolean(user.isAnonymous)
  const accountName = guest ? '' : [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ')
  const busyDay = build.notice?.busy ? build.notice.text : today?.busy ? today.words : null
  const hold = mode.mode === 'held' ? { reason: mode.reason, actions: null } : null
  const canSubmit = !build.busy && (mode.mode === 'angle' || (mode.mode === 'topic' && (build.attachments.length > 0 || Boolean(build.slate))) || ((mode.mode === 'topic' || mode.mode === 'revise' || mode.mode === 'talk') && build.value.trim().length > 0))
  // a file the person attaches is read here and sent with the message (the server reads and checks it)
  const onFiles = async (event) => {
    const files = [...(event.target.files || [])].slice(0, 5)
    event.target.value = ''
    for (const file of files) {
      if (file.size > 2 * 1024 * 1024) { build.setNotice({ text: `${file.name} is larger than Slatebox reads (2 MB). Paste the part you want instead.`, tone: 'error' }); continue }
      try { build.attach({ name: file.name, base64: await readFileBase64(file) }) } catch { build.setNotice({ text: `Could not read ${file.name}.`, tone: 'error' }) }
    }
  }
  const attachControls = mode.mode === 'topic' ? (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.75 }}>
      <input ref={fileRef} type="file" accept={ATTACH_TYPES} multiple hidden onChange={onFiles} data-builder-file="" />
      <Button size="small" onClick={() => fileRef.current?.click()} disabled={build.busy} data-builder-attach="" sx={{ textTransform: 'none' }}>{RESOURCE_WORDS.attach}</Button>
      {build.slate && <Chip size="small" label="This slate" onDelete={() => build.setSlate('')} data-builder-attached="slate" />}
      {build.attachments.map((f) => <Chip key={f.name} size="small" label={f.name} onDelete={() => build.unattach(f.name)} data-builder-attached={f.name} />)}
    </Box>
  ) : null
  const pendingTitle = build.previewing ? draft?.sections?.find((s) => s.sectionId === build.previewing)?.pending?.title : null
  // The live slate follows the conversation: the card pointed at, the part being revised, the change on the slate, the
  // part last changed, the part that just arrived (while they arrive one by one).
  const regions = useMemo(() => sectionRegions(preview?.course), [preview])
  const arriving = draft?.stage === 'ready' && build.shown < (draft.sections || []).length ? arrivingSection(draft, build.shown) : null
  const focus = liveFocus({ hovered, target: mode.mode === 'revise' ? mode.sectionId : null, previewing: build.previewing, touched: build.touched, arriving, regions })
  const chips = useMemo(() => regionChips(draft, regions), [draft, regions])
  const [picked, setPicked] = useState(null)
  // a chip the author pressed holds until the conversation moves on
  useEffect(() => { setPicked(null) }, [hovered, build.touched, build.previewing, mode.mode])
  const shownFocus = picked !== null ? (picked || null) : focus
  const live = Boolean(preview) && !playing && (!phone || seeSlate)
  // the left pane: the learn-mode preview (Play the course), the live slate, or the compact cover (a phone, no course yet)
  let pane = 'cover'
  if (preview && playing) pane = 'play'
  else if (live) pane = 'live'
  const previewState = live ? 'live' : 'ready'
  const stats = preview ? `${preview.slates.stops} stops on ${preview.slates.slates === 1 ? 'one slate' : `${preview.slates.slates} slates`}, with ${preview.slates.boards} smart component${preview.slates.boards === 1 ? '' : 's'} to answer.` : null
  const playButton = preview && (
    <Button variant="contained" disableElevation onClick={() => setPlaying(true)} data-builder-play="" sx={{ textTransform: 'none', bgcolor: '#f3c969', color: '#15110e', '&:hover': { bgcolor: '#f7d98c' } }}>{BUILDER_WORDS.play}</Button>
  )

  // a student account builds no course (the server refuses it too: public-builder.mjs refuseStudent)
  const composer = isStudentAccount(user)
    ? <Typography variant="body2" color="text.secondary" data-builder-student="">{STUDENT_LOCKS.buildCourses}</Typography>
    : mode.mode === 'idle' ? (
      <Box sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2" color="text.secondary">{mode.helper}</Typography>
        <Button variant="outlined" onClick={build.reset} sx={{ justifySelf: 'start', textTransform: 'none' }} data-builder-new="">{BUILDER_WORDS.newCourse}</Button>
      </Box>
    )
    : (
      <ConversationComposer shareId="course-builder" inputRef={inputRef} value={build.value} onChange={build.setValue} onSubmit={build.send}
        hold={hold} canSubmit={canSubmit} submitLabel={mode.submitLabel || 'Send'} placeholder={mode.placeholder} maxLength={mode.maxLength}
        helperText={mode.mode === 'revise' ? 'Say how it should change, in plain words.' : undefined}
        extra={mode.mode === 'revise' ? <Button size="small" onClick={() => build.setTarget(null)} sx={{ textTransform: 'none' }}>Cancel</Button> : attachControls}
        notice={busyDay ? <Alert severity="warning" sx={{ py: 0 }} data-builder-busy="">{busyDay}</Alert> : null} />
    )

  return (
    // the page fills the app's main area (MainPaper, position relative), never the whole window: drawn fixed over the
    // window, the app's own navigation and header lay over its left and top and cut the slate's titles
    // overflow hidden: nothing inside can widen the app's main area and let it scroll the page sideways
    <Box data-course-builder="" sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', bgcolor: 'background.default' }}>
      <Box component="header" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1.5, px: 2, height: 52, borderBottom: 1, borderColor: 'divider' }}>
        <Box component="a" href="/" sx={{ fontWeight: 800, color: 'text.primary', textDecoration: 'none' }}>Slatebox</Box>
        <Typography component="h1" variant="subtitle1" sx={{ fontWeight: 650 }}>{BUILDER_WORDS.title}</Typography>
        <Box sx={{ flex: 1 }} />
        {!panelOpen && (
          <Button size="small" startIcon={<AutoAwesome />} onClick={() => setPanelOpen(true)} data-conversation-toggle="" sx={{ textTransform: 'none' }}>Ask Slatebox</Button>
        )}
      </Box>
      <Box sx={{ flex: '1 1 auto', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', '@media (min-width:1000px)': { flexDirection: 'row' } }}>
        {/* minWidth 0: the slate pane shrinks with the window (a flex item never narrower than its content otherwise) */}
        <Box component="section" aria-label="Course preview" data-builder-preview={preview ? previewState : 'empty'} sx={{ position: 'relative', flex: '1 1 auto', minWidth: 0, minHeight: live && phone ? '58vh' : 280, overflow: 'hidden', bgcolor: '#15110e', color: '#f6efe3' }}>
          {pane === 'play' && (
            <Suspense fallback={null}>
              <CoursePreviewPlayer key={JSON.stringify([preview.draftId, preview.sectionId, preview.course?.stats])} preview={preview} onTry={build.tryAnswer} onLeave={() => setPlaying(false)} />
            </Suspense>
          )}
          {pane === 'live' && (
            <>
              <Suspense fallback={null}>
                <CourseLiveSlate key={preview.draftId} preview={preview} focus={shownFocus} reduced={reduced()} />
              </Suspense>
              <Box data-builder-live-head="" sx={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 2, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 1.5, pointerEvents: 'none' }}>
                {/* a phone's short pane keeps the slate in view: the title and counts stay in the conversation */}
                {!phone && (
                  <Box sx={{ minWidth: 0, flex: '0 1 auto', px: 1.5, py: 1, borderRadius: 1.5, bgcolor: 'rgba(21,17,14,0.82)', maxWidth: 560 }}>
                    <Typography variant="subtitle1" component="h2" sx={{ fontFamily: 'Fraunces, Georgia, serif', fontWeight: 700, lineHeight: 1.25 }}>{preview.title || draft?.title || 'Your course'}</Typography>
                    <Typography variant="body2" sx={{ opacity: 0.8 }} data-builder-live-stats="">{stats}</Typography>
                    {pendingTitle && <Typography variant="body2" sx={{ color: '#f3c969', mt: 0.25 }} data-builder-live-pending="">{LIVE_WORDS.pending(pendingTitle)}</Typography>}
                  </Box>
                )}
                <Box sx={{ flex: 'none', display: 'flex', gap: 1, ml: 'auto', pointerEvents: 'auto' }}>
                  {phone && <Button variant="outlined" onClick={() => setSeeSlate(false)} data-builder-see-slate="hide" sx={{ textTransform: 'none', color: '#f6efe3', borderColor: 'rgba(246,239,227,0.5)', bgcolor: 'rgba(21,17,14,0.82)' }}>{LIVE_WORDS.hide}</Button>}
                  {playButton}
                </Box>
              </Box>
              {chips.length > 1 && (
                <Box role="group" aria-label={LIVE_WORDS.regions} data-builder-live-regions="" sx={{ position: 'absolute', left: 12, right: 12, bottom: 12, zIndex: 2, display: 'flex', flexWrap: 'wrap', gap: 0.75, justifyContent: 'center' }}>
                  {chips.map((c) => {
                    const on = (shownFocus || null) === c.id
                    return (
                      <Chip key={c.id || 'whole'} label={c.label} size="small" clickable aria-pressed={on} onClick={() => setPicked(c.id || '')} data-live-region={c.id || 'whole'}
                        sx={{ color: on ? '#15110e' : '#f6efe3', bgcolor: on ? '#f3c969' : 'rgba(21,17,14,0.82)', border: '1px solid rgba(246,239,227,0.35)', '&:hover': { bgcolor: on ? '#f7d98c' : 'rgba(46,38,32,0.95)' } }} />
                    )
                  })}
                </Box>
              )}
            </>
          )}
          {pane === 'cover' && (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}>
              <Box sx={{ maxWidth: 460, display: 'grid', gap: 1.5, justifyItems: 'center' }}>
                <Typography variant="h5" component="h2" sx={{ fontFamily: 'Fraunces, Georgia, serif', fontWeight: 700 }}>{preview?.title || draft?.title || 'Your course'}</Typography>
                <Typography variant="body2" sx={{ opacity: 0.8 }}>
                  {stats || BUILDER_WORDS.previewEmpty}
                </Typography>
                {pendingTitle && <Typography variant="body2" sx={{ color: '#f3c969' }}>{BUILDER_WORDS.previewPending(pendingTitle)}</Typography>}
                {preview && (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, justifyContent: 'center' }}>
                    {playButton}
                    {phone && <Button variant="outlined" onClick={() => setSeeSlate(true)} data-builder-see-slate="" sx={{ textTransform: 'none', color: '#f6efe3', borderColor: 'rgba(246,239,227,0.5)' }}>{LIVE_WORDS.see}</Button>}
                  </Box>
                )}
              </Box>
            </Box>
          )}
        </Box>
        {panelOpen && (
          <ConversationPanel title="Ask Slatebox" onClose={() => setPanelOpen(false)} composer={composer} anchor="bottom">
            {build.notice && !build.notice.busy && <Alert severity={build.notice.tone === 'warn' ? 'warning' : 'error'} sx={{ my: 1 }} onClose={() => build.setNotice(null)} data-builder-notice="">{build.notice.text}</Alert>}
            <CourseBuilderTurns draft={draft} shown={build.shown} picks={build.picks} busy={build.busy} previewing={build.previewing} published={build.published}
              onPick={build.pick} onSkip={build.skip} onAction={build.act} onFix={build.fix} onPublish={() => setPublishing(true)} onImprove={build.improve} onFixMyself={build.fixMyself} onRetry={build.retry} onNew={build.reset} onFocusSection={setHovered}
              shared={build.shared} said={build.said} upgrade={build.upgrade} onStart={build.startShared}
              onGetPro={() => paySheet.open({ action: 'pro', reason: 'Make courses from your own posts and files.', from: 'profile', surface: 'course-builder' })}
              onYourPro={() => paySheet.open({ action: 'manage', from: 'profile', surface: 'course-builder' })} />
          </ConversationPanel>
        )}
      </Box>
      <CoursePublishDialog open={publishing} draftId={draft?.draftId} title={draft?.title || ''} guest={guest} defaultName={accountName} belowBar={draft?.quality?.meetsBar === false} creditCheck={draft?.creditCheck || null}
        onPublish={build.publish} onClose={() => setPublishing(false)} onDone={(out) => { build.done(out); setPublishing(false) }} />
    </Box>
  )
}
