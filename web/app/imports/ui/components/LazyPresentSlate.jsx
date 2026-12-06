// The presenter (PresentSlate and the infographic deck it can play) loads when someone first presents, not with
// the page: a first slate never presents, and the presenter is one of the largest parts of the app
// (2026-12-06 first-load fix). Same props as PresentSlate.
import React, { Suspense, lazy } from 'react'
import SlateLoading from './SlateLoading'

const PresentSlate = lazy(() => import('./PresentSlate'))

export default function LazyPresentSlate(props) {
  return <Suspense fallback={<SlateLoading label="Opening the presentation…" fill={false} />}><PresentSlate {...props} /></Suspense>
}
