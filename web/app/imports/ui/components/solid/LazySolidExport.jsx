// 3D's files load after the Export dialog's own, and only where 3D is turned on. Same props as SolidExport.
import React, { Suspense } from 'react'
import { lazyInside as lazy } from '../../common/guarded'

const SolidExport = lazy(() => import('./SolidExport'))
SolidExport.what = '3D and fabrication'

export default function LazySolidExport(props) {
  return <Suspense fallback={null}><SolidExport {...props} /></Suspense>
}
