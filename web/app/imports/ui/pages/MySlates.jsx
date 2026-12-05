import React from 'react'
import DisplaySlates from '../components/DisplaySlates'
import DeviceSlates from '../components/DeviceSlates'
import ContinueCourses from '../components/learn/ContinueCourses'

export default function MySlates() {
  return (
    <>
      {/* With no connection: the slates kept on this device (docs/offline.md). */}
      <DeviceSlates />
      {/* a course left part way: back to the stop (the era and the step) where it was left; two at most here, the rest
          on My courses (See all my courses) */}
      <ContinueCourses surface="my-slates" limit={2} seeAll />
      <DisplaySlates type="mine" />
    </>
  )
}
