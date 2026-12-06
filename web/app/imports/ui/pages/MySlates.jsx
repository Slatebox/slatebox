import React from 'react'
import DisplaySlates from '../components/DisplaySlates'
import DeviceSlates from '../components/DeviceSlates'
import ContinueCourses from '../components/learn/ContinueCourses'
import ClassroomStrip from '../components/education/ClassroomStrip'

export default function MySlates() {
  return (
    <>
      {/* With no connection: the slates kept on this device (docs/offline.md). */}
      <DeviceSlates />
      {/* a course left part way: back to the stop (the era and the step) where it was left; two at most here, the rest
          on My courses (See all my courses) */}
      {/* a verified educator: start a class, browse courses, a live poll, where Share to Classroom is */}
      <ClassroomStrip />
      <ContinueCourses surface="my-slates" limit={2} seeAll />
      <DisplaySlates type="mine" />
    </>
  )
}
