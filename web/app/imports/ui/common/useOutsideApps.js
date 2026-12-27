// Whether this page may offer an app outside Slatebox (api/client/outside-apps.mjs): not to a student account, nor on a
// class's slate to somebody in the class.
import { useSyncExternalStore } from 'react'
import { enterpriseSlots } from '../../api/client/enterprise-slots.mjs'

export default function useOutsideApps() {
  return useSyncExternalStore(enterpriseSlots.subscribe, () => !enterpriseSlots.limited())
}
