// A place in the app the enterprise/ code may fill (imports/api/client/enterprise-slots.mjs).
// Renders nothing until, and unless, enterprise code fills it (Slatebox Cloud, and every self-hosted
// install whose build carries it); where enterprise code does not run it always renders nothing.
import React, { useSyncExternalStore } from 'react'
import Typography from '@mui/material/Typography'
import { enterpriseSlots } from '../../api/client/enterprise-slots.mjs'
import { STUDENT_NO_APPS } from '../../api/common/student-account.mjs'
import useOutsideApps from './useOutsideApps'

export default function EnterpriseSlot({ name, ...props }) {
  const Component = useSyncExternalStore(enterpriseSlots.subscribe, () => enterpriseSlots.get(name))
  const outsideApps = useOutsideApps()
  if (Component) return <Component {...props} />
  // a whole page that is a slot (finishing Add to Slack): for a student account, why there is nothing to do here
  return !outsideApps && name.startsWith('page.') ? <Typography component="main" sx={{ p: 3 }} data-page-student="">{STUDENT_NO_APPS}</Typography> : null
}
