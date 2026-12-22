import React, { Suspense } from 'react'
import { lazy } from '../../common/guarded'

// The library's place on a canvas. A builder slate (slate.library.mode 'build', made by
// library.branch) shows the build bar; a reviewer's private review copy ('review', made by
// library.review.open) shows the review panel. Any other slate shows nothing and loads nothing.
const BuildBar = lazy(() => import('./build/BuildBar'))
BuildBar.what = 'The build bar'
const ReviewPanel = lazy(() => import('./review/ReviewPanel'))
ReviewPanel.what = 'The review panel'

export default function LibrarySlot({ slate = null }) {
  const mode = slate?.library?.mode
  if (mode !== 'build' && mode !== 'review') return null
  return (
    <Suspense fallback={null}>
      {mode === 'build' ? <BuildBar slate={slate} /> : <ReviewPanel slate={slate} />}
    </Suspense>
  )
}
