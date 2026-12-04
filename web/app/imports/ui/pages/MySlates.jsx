import React from 'react'
import DisplaySlates from '../components/DisplaySlates'
import DeviceSlates from '../components/DeviceSlates'
import ContinueCourses from '../components/learn/ContinueCourses'

export default function MySlates() {
  return (
    <>
      {/* With no connection: the slates kept on this device (docs/offline.md). */}
      <DeviceSlates />
      {/* a course left part way: back to the stop (the era and the step) where it was left */}
      <ContinueCourses surface="my-slates" />
      <DisplaySlates type="mine" />
    </>
  )
}
