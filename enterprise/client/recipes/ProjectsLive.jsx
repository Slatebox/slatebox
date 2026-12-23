// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Fills the app's projects.live slot (web/app/imports/ui/components/projects/ProjectsLive.jsx): one
// subscription for the drives a list shows, and children(live) with the answer per drive, so the sidebar
// and /projects show which projects keep themselves up to date. Reactive: a run starting or ending
// changes the row, with no polling.
import { useMemo } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { RecipeLive } from '../collections'
import { liveByDrive, liveDriveIds } from '../../common/recipes/live-projects.mjs'

export default function ProjectsLive({ driveIds, children }) {
  const key = liveDriveIds(driveIds).join(',')
  const rows = useTracker(() => {
    if (!key) return []
    const ids = key.split(',')
    Meteor.subscribe('recipes.liveProjects', ids).ready() // read, so that one the server ends is asked for again
    return RecipeLive.find({ driveId: { $in: ids } }, { fields: { driveId: 1, auto: 1, lastRunAt: 1, running: 1 } }).fetch()
  }, [key])
  const live = useMemo(() => liveByDrive(rows), [rows])
  return children(live)
}
