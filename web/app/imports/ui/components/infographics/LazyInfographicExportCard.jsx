// The infographic export card loads with the Export panel of a slate that holds an infographic, not with the page
// (it brings the infographic compiler and its art: 2026-12-06 first-load fix). Same props as InfographicExportCard.
import React, { Suspense } from 'react'
import { lazyInside as lazy } from '../../common/guarded'

const InfographicExportCard = lazy(() => import('./InfographicExportCard.jsx'))
InfographicExportCard.what = "The infographic's export"

export default function LazyInfographicExportCard(props) {
  return <Suspense fallback={null}><InfographicExportCard {...props} /></Suspense>
}
