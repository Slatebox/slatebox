// The app's sign-in or account form taking over from the same form the server painted (api/common/auth-hand-off.mjs says
// what goes across). Drawn last inside the form's page, so the fields are there when its layout effect runs, before the
// browser paints: the person sees one form, and nothing they typed or pressed is lost. Draws nothing.
import React, { useLayoutEffect, useRef } from 'react'
import { takeOverAuthShell } from '../../api/common/auth-hand-off.mjs'

/** page: 'login' | 'signup'; within: the app's page, a selector of an ancestor; ready: whether its buttons are all there. */
export default function AuthTakeOver({ page, within, ready }) {
  const at = useRef(null)
  useLayoutEffect(() => takeOverAuthShell({ root: at.current?.closest(within), page, ready }), [])
  return <span ref={at} hidden />
}
