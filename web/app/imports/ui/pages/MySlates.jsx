import React from 'react'
import DisplaySlates from '../components/DisplaySlates'
import DeviceSlates from '../components/DeviceSlates'

export default function MySlates() {
  return (
    <>
      {/* With no connection: the slates kept on this device (docs/offline.md). */}
      <DeviceSlates />
      <DisplaySlates type="mine" />
    </>
  )
}
