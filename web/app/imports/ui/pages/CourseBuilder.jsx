// Build a public course by talking with the agent (/courses/new?topic=..., public courses u07). Anyone can: a visitor
// becomes a guest on their first send, as on /new. On the right, Ask Slatebox in course-builder mode: the topic, the
// interview's chips, the agent at work, each drafted part as a suggestion to keep, discard or revise, what is left of
// the build's agent time in plain words, the quality checklist with Fix this, and Publish. On the left, the preview:
// the course as the slates it will be published as (a course IS a slate: compileCourse() is the only renderer),
// played in the presenter's learn mode under the course bar, its answers checked and saved nowhere.
// noindex (a person's work in progress; the server says so in the page head too).
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useLocation } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { BUILDER_WORDS, topicFromQuery } from '../../api/common/learn/course-builder-ui.mjs'
import ConversationPanel, { ConversationComposer } from '../components/ConversationPanel'
import CourseBuilderTurns from '../components/learn/builder/CourseBuilderTurns'
import CoursePublishDialog from '../components/learn/builder/CoursePublishDialog'
import useCourseBuild from '../components/learn/builder/useCourseBuild'

// The preview loads the engine, so it comes with its own chunk when there is a course to play.
const CoursePreviewPlayer = lazy(() => import('../components/learn/builder/CoursePreviewPlayer'))

// Writes carry an idempotency key, so a retried send (a reconnect) runs once.
const WRITES = new Set(['courses.build.start', 'courses.build.answer', 'courses.build.revise', 'courses.build.keep', 'courses.build.discard', 'courses.publish'])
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
  const initialTopic = useMemo(() => topicFromQuery(location.search), [])
  const build = useCourseBuild({ call, ensureUser: async () => { if (!Meteor.userId()) await createAnonymousUser() }, initialTopic, reducedMotion: reduced() })
  const { draft, preview, mode } = build
  const [panelOpen, setPanelOpen] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [today, setToday] = useState(null)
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
  const canSubmit = !build.busy && (mode.mode === 'angle' || ((mode.mode === 'topic' || mode.mode === 'revise') && build.value.trim().length > 0))
  const pendingTitle = build.previewing ? draft?.sections?.find((s) => s.sectionId === build.previewing)?.pending?.title : null

  const composer = mode.mode === 'idle'
    ? (
      <Box sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2" color="text.secondary">{mode.helper}</Typography>
        <Button variant="outlined" onClick={build.reset} sx={{ justifySelf: 'start', textTransform: 'none' }} data-builder-new="">{BUILDER_WORDS.newCourse}</Button>
      </Box>
    )
    : (
      <ConversationComposer shareId="course-builder" inputRef={inputRef} value={build.value} onChange={build.setValue} onSubmit={build.send}
        hold={hold} canSubmit={canSubmit} submitLabel={mode.submitLabel || 'Send'} placeholder={mode.placeholder} maxLength={mode.maxLength}
        helperText={mode.mode === 'revise' ? 'Say how it should change, in plain words.' : undefined}
        extra={mode.mode === 'revise' ? <Button size="small" onClick={() => build.setTarget(null)} sx={{ textTransform: 'none' }}>Cancel</Button> : null}
        notice={busyDay ? <Alert severity="warning" sx={{ py: 0 }} data-builder-busy="">{busyDay}</Alert> : null} />
    )

  return (
    <Box data-course-builder="" sx={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <Box component="header" sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1.5, px: 2, height: 52, borderBottom: 1, borderColor: 'divider' }}>
        <Box component="a" href="/" sx={{ fontWeight: 800, color: 'text.primary', textDecoration: 'none' }}>Slatebox</Box>
        <Typography component="h1" variant="subtitle1" sx={{ fontWeight: 650 }}>{BUILDER_WORDS.title}</Typography>
        <Box sx={{ flex: 1 }} />
        {!panelOpen && (
          <Button size="small" startIcon={<AutoAwesome />} onClick={() => setPanelOpen(true)} data-conversation-toggle="" sx={{ textTransform: 'none' }}>Ask Slatebox</Button>
        )}
      </Box>
      <Box sx={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', '@media (min-width:1000px)': { flexDirection: 'row' } }}>
        <Box component="section" aria-label="Course preview" data-builder-preview={preview ? 'ready' : 'empty'} sx={{ position: 'relative', flex: '1 1 auto', minHeight: 280, overflow: 'hidden', bgcolor: '#15110e', color: '#f6efe3' }}>
          {preview && playing ? (
            <Suspense fallback={null}>
              <CoursePreviewPlayer key={JSON.stringify([preview.draftId, preview.sectionId, preview.course?.stats])} preview={preview} onTry={build.tryAnswer} onLeave={() => setPlaying(false)} />
            </Suspense>
          ) : (
            <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}>
              <Box sx={{ maxWidth: 460, display: 'grid', gap: 1.5, justifyItems: 'center' }}>
                <Typography variant="h5" component="h2" sx={{ fontFamily: 'Fraunces, Georgia, serif', fontWeight: 700 }}>{preview?.title || draft?.title || 'Your course'}</Typography>
                <Typography variant="body2" sx={{ opacity: 0.8 }}>
                  {preview ? `${preview.slates.stops} stops on ${preview.slates.slates === 1 ? 'one slate' : `${preview.slates.slates} slates`}, with ${preview.slates.boards} smart component${preview.slates.boards === 1 ? '' : 's'} to answer.` : BUILDER_WORDS.previewEmpty}
                </Typography>
                {pendingTitle && <Typography variant="body2" sx={{ color: '#f3c969' }}>{BUILDER_WORDS.previewPending(pendingTitle)}</Typography>}
                {preview && <Button variant="contained" disableElevation onClick={() => setPlaying(true)} data-builder-play="" sx={{ textTransform: 'none', bgcolor: '#f3c969', color: '#15110e', '&:hover': { bgcolor: '#f7d98c' } }}>{BUILDER_WORDS.play}</Button>}
              </Box>
            </Box>
          )}
        </Box>
        {panelOpen && (
          <ConversationPanel title="Ask Slatebox" onClose={() => setPanelOpen(false)} composer={composer} anchor="bottom">
            {build.notice && !build.notice.busy && <Alert severity={build.notice.tone === 'warn' ? 'warning' : 'error'} sx={{ my: 1 }} onClose={() => build.setNotice(null)} data-builder-notice="">{build.notice.text}</Alert>}
            <CourseBuilderTurns draft={draft} shown={build.shown} picks={build.picks} busy={build.busy} previewing={build.previewing} published={build.published}
              onPick={build.pick} onSkip={build.skip} onAction={build.act} onFix={build.fix} onPublish={() => setPublishing(true)} onRetry={build.retry} onNew={build.reset} />
          </ConversationPanel>
        )}
      </Box>
      <CoursePublishDialog open={publishing} draftId={draft?.draftId} title={draft?.title || ''} guest={guest} defaultName={accountName}
        onPublish={build.publish} onClose={() => setPublishing(false)} onDone={(out) => { build.done(out); setPublishing(false) }} />
    </Box>
  )
}
