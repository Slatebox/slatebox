// Which of the listed projects keep themselves up to date (recipes on a schedule or on events): the
// enterprise code fills the projects.live slot with one subscription for the list and calls children(live),
// live a Map of drive id to { running, lastRunAt }. Where enterprise code does not run, or recipes are off,
// every project answers nothing and its dot stays the static color dot.
import React, { useSyncExternalStore } from 'react'
import { enterpriseSlots } from '../../../api/client/enterprise-slots.mjs'

const NONE = new Map()

export default function ProjectsLive({ drives, children }) {
  const Live = useSyncExternalStore(enterpriseSlots.subscribe, () => enterpriseSlots.get('projects.live'))
  if (!Live) return children(NONE)
  // a drive whose recipes are paused never pulses, so it is not asked about
  const driveIds = (drives || []).filter((d) => d && !d.recipesPaused).map((d) => d._id)
  return <Live driveIds={driveIds}>{children}</Live>
}
