import React from 'react'
import useNewest from './useNewest.mjs'

/** What stands under the newest reply, kept in sight while it comes in. */
export default function Newest({ children }) {
  return <div ref={useNewest()}>{children}</div>
}
