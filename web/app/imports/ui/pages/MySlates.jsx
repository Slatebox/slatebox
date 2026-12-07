import React from 'react'
import DisplaySlates from '../components/DisplaySlates'
import DeviceSlates from '../components/DeviceSlates'
import ClassroomStrip from '../components/education/ClassroomStrip'

// Courses left part way are not shown here (owner, 2026-12-07): the menu's My courses says how many are in flight,
// "My courses (2)", and the My courses page picks them up. The slates come first.
export default function MySlates() {
  return (
    <>
      {/* With no connection: the slates kept on this device (docs/offline.md). */}
      <DeviceSlates />
      {/* a verified educator: start a class, browse courses, a live poll, where Share to Classroom is */}
      <ClassroomStrip />
      <DisplaySlates type="mine" />
    </>
  )
}
