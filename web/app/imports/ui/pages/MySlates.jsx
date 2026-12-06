import React, { Suspense, lazy } from 'react'
import DisplaySlates from '../components/DisplaySlates'
import DeviceSlates from '../components/DeviceSlates'
import ClassroomStrip from '../components/education/ClassroomStrip'

// Courses left part way load after the page (with their recall and journey code): most people have none, and the
// slates come first (first load, 2026-12-06).
const ContinueCourses = lazy(() => import('../components/learn/ContinueCourses'))

export default function MySlates() {
  return (
    <>
      {/* With no connection: the slates kept on this device (docs/offline.md). */}
      <DeviceSlates />
      {/* a course left part way: back to the stop (the era and the step) where it was left; two at most here, the rest
          on My courses (See all my courses) */}
      {/* a verified educator: start a class, browse courses, a live poll, where Share to Classroom is */}
      <ClassroomStrip />
      <Suspense fallback={null}><ContinueCourses surface="my-slates" limit={2} seeAll /></Suspense>
      <DisplaySlates type="mine" />
    </>
  )
}
