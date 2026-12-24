import React, { useEffect, useMemo, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useLocation, useNavigate } from '../../../router'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import learnApi from '../../../../api/client/learn'
import coursesApi from '../../../../api/client/courses'
import FlagOutlinedIcon from '@mui/icons-material/FlagOutlined'
import CourseReportDialog from './CourseReportDialog'
import { canReport } from './courseModeration.mjs'
import { isCloudEdition } from '../../../../api/common/edition.mjs'
import { courseAward } from './courseAward.mjs'
import { TABLETOP_BASE } from '../../../../api/common/learn/team-tabletops.mjs'
import TeamTabletops from './TeamTabletops'
import CourseHero from './CourseHero'
import { offersQuick, quickFirst, quickRunPath } from '../../../../api/common/learn/course-quick.mjs'
import { CourseTabList, CourseTabPanel } from './CourseTabs'
import CourseOverviewStage from './CourseOverviewStage'
import CoursePathTrack from './CoursePathTrack'
import CourseAbout from './CourseAbout'
import CourseKeepGoing from './CourseKeepGoing'
import { CourseRecall } from '../ContinueCourses'
import { courseFaceLoads, courseLook, courseThemeOptions, facesSettled, scriptOf } from './courseTheme.mjs'
import { courseCounts } from './courseCounts.mjs'
import useInTurns from '../../../common/useInTurns'
import {
  courseActions, coursePlayerPath, enrollmentProgress, overviewChapters, pathBands, pathTrack, resumePlace, tabFromHash, tabHash,
} from './coursePageModel.mjs'

/**
 * The learner's enrollment in a library course (the course player's record: progress, answers, badge, tied to the
 * published version), or null before they start. Read through learn.course (learnApi.player.course), which refuses
 * with not_enrolled before Start course: that person, and a visitor, sees Start course.
 */
function useCourseEnrollment(itemId) {
  const userId = useTracker(() => Meteor.userId(), [])
  const [enrollment, setEnrollment] = useState(null)
  useEffect(() => {
    setEnrollment(null)
    if (!itemId || !userId) return undefined
    let gone = false
    learnApi.player.course({ itemId }).then((state) => {
      if (!gone && state?.enrollment) setEnrollment({ ...state.enrollment, progress: state.progress, recall: state.recall || null })
    }, () => {})
    return () => { gone = true }
  }, [itemId, userId])
  return enrollment
}

/**
 * A library course's page (Slatebox Learn, course v2): a hero in the course's own type and era palette, then three
 * tabs: Overview (the course in chapters on a stage), Path (the era-colored track with the learner's place) and About
 * (description, badge, artifacts, credits, sources). Start course enrolls and opens the guided player; the course's
 * slates stay read-only for learners. Copy this course to edit it is the separate author's action (library.fork).
 * Works on a phone: stacked, and Start course plays there too.
 */
export default function CoursePage({ item, version, content, onCopy, onTabletop, busy, failure, phone, onShown }) {
  const location = useLocation()
  const navigate = useNavigate()
  const { signedIn, guest } = useTracker(() => ({ signedIn: Boolean(Meteor.userId()), guest: Boolean(Meteor.user()?.isAnonymous) }), [])
  const enrollment = useCourseEnrollment(item.id)
  const tab = tabFromHash(location.hash)
  const drillsFirst = new URLSearchParams(location.search).get('tabletops') === '1'
  const drills = item.id === TABLETOP_BASE && <TeamTabletops onCreate={onTabletop} busy={busy} failure={failure} signedIn={signedIn && !guest} />

  const script = scriptOf(content)
  const course = content?.course || {}
  const award = courseAward(course, {
    signed:Meteor.settings.public?.courseCertificates === true,
    slatebox:item.origin === 'builtin' && isCloudEdition(Meteor.settings),
  })
  const bands = useMemo(() => pathBands({ content, script }), [content, script])
  const look = useMemo(() => courseLook({ script, eras: script ? null : bands }), [script, bands])
  const theme = useMemo(() => (outer) => createTheme(outer, courseThemeOptions(look)), [look])
  const counts = useMemo(() => courseCounts({ content, script }), [content, script])
  const progress = useMemo(() => enrollmentProgress(course, enrollment, script), [course, enrollment, script])
  const track = useMemo(() => pathTrack({ content, script, progress }), [content, script, progress])
  const chapters = useMemo(() => overviewChapters({ content, script, item }), [content, script, item])
  const place = progress && !progress.complete ? resumePlace(content, progress, script) : null
  // a course over 20 steps offers its quick run beside the full course (course-quick.mjs): the run stored with it, the
  // same one the player plays (never a fresh pick the player would not play)
  const quick = useMemo(() => offersQuick(script), [script])
  // settings.public.learn.quickFirst (off unless true): the quick run is the main button for a learner who has not started
  const actions = courseActions({ progress, place, signedIn, guest, phone, quick, quickFirst: quickFirst(Meteor.settings) })

  // shown once its own faces are here (courseTheme.mjs facesSettled): the library page lays it out hidden until onShown
  const [shown, setShown] = useState(false)
  useEffect(() => {
    let on = true
    facesSettled({ fonts: typeof document === 'undefined' ? null : document.fonts, faces: courseFaceLoads(look) })
      .then(() => { if (on) setShown(true) })
    return () => { on = false }
  }, [look])
  useEffect(() => { if (shown) onShown?.() }, [shown])

  const [reporting, setReporting] = useState(false)
  // below the first screen: drawn a turn after the hero, the tabs and the open tab (api/client/in-turns.mjs)
  const belowFold = useInTurns(2, item.id, { first: 1, step: 1 }) > 1
  const choose = (key) => navigate({ search: location.search, hash: tabHash(key) }, { replace: true })

  return (
    <ThemeProvider theme={theme}>
      <Box data-course-page="" data-course-faces={shown ? 'shown' : 'waiting'} sx={{ minWidth: 0 }}>
        <Button component={RouterLink} to="/library?kind=course" startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1.5 }}>Library</Button>
        {drillsFirst && drills}
        <CourseHero
          award={award}
          item={item}
          course={course}
          look={look}
          counts={counts}
          actions={actions}
          playerTo={coursePlayerPath(item, actions.primary.stepId)}
          quickTo={actions.quick ? quickRunPath(item.slug || item.id) : null}
          onCopy={onCopy}
          busy={busy}
          failure={failure}
          sceneId={script?.hero?.scene || (script?.steps || []).find((s) => s.kind === 'chapter' && s.hero?.scene)?.hero.scene || null}
          place={place}
        />
        {!drillsFirst && drills}
        <CourseRecall item={item} recall={enrollment?.recall} />
        <CourseTabList value={tab} onChange={choose} look={look} />
        <CourseTabPanel tab="overview" value={tab}><CourseOverviewStage item={item} chapters={chapters} look={look} badge={course.badge} /></CourseTabPanel>
        <CourseTabPanel tab="path" value={tab}><CoursePathTrack item={item} track={track} look={look} /></CourseTabPanel>
        <CourseTabPanel tab="about" value={tab}><CourseAbout award={award} item={item} version={version} content={content} script={script} look={look} /></CourseTabPanel>
        {/* the next step from here: related courses, presentations and infographics, and make your own */}
        {belowFold && <CourseKeepGoing item={item} look={look} />}
        {/* a person's public course: anyone but its author can report it (courses.report; a visitor becomes a guest) */}
        {canReport(item) && <>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button size="small" color="inherit" startIcon={<FlagOutlinedIcon />} onClick={() => setReporting(true)} data-course-report-open="">Report this course</Button>
          </Box>
          <CourseReportDialog open={reporting} title={item.title} onClose={() => setReporting(false)} onSend={(input) => coursesApi.report({ itemId: item.id, ...input })} />
        </>}
      </Box>
    </ThemeProvider>
  )
}
