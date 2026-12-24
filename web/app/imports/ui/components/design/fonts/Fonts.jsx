import React from 'react'
import { Meteor } from 'meteor/meteor'
import { lazyInside as lazy } from '../../../common/guarded'

const FontShelf = lazy(() => import('./FontShelf.jsx'))
FontShelf.what = 'The fonts'

/** Every font by feeling (the design studio, designHere): fetched when it is opened. */
export default function Fonts({ options, send }) {
  const sizeOf = (o) => Number(o.fontSize) || 18
  const sizes = options.map(sizeOf)
  const family = options[0]?.fontFamily || 'Manrope'
  const set = (name) => ({ type: 'onNodeTextChanged', data: { fontFamily: name } })
  return (
    <React.Suspense fallback={<p role="status" className="sb-value">Loading fonts…</p>}>
      <FontShelf current={options.every((o) => (o.fontFamily || 'Manrope') === family) ? family : null} sizes={sizes}
        base={Meteor.settings?.public?.fonts?.url}
        onFont={(name) => send([set(name)])}
        onPair={(pair) => send((node) => [set(sizeOf(node.options) === Math.max(...sizes) ? pair.heading : pair.text)])} />
    </React.Suspense>
  )
}
