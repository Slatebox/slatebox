// The dwell step (growth.mjs viewer-engaged, viewer-copy.mjs viewerDwellCounted): someone with no saved account who stays
// 20 s (page visible) on a slate someone else made is counted once per slate in a tab, by surface (share, public, embed)
// or 'edit' (an edit link, a workshop joined), card or not. Launch-watch's shared path reads it between opens and the
// cards. Draws nothing. Never for the owner, their team or a saved account; Slatebox Cloud only.
import { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { accountKind } from '../../api/common/account-kind.mjs'
import { isCloudEdition } from '../../api/common/edition.mjs'
import { viewerDwellCounted, viewerDwelled, viewerEngagedKind } from '../../api/common/viewer-copy.mjs'
import { reportViewer } from './viewerCopyReport'

export const dwellKey = (shareId) => `sb-viewer-engaged:${shareId}`

export default function ViewerDwell({ shareId, loaded = false, overlay = false, embedded = false, isPublic = false, isOwner = false, sameTeam = false, editor = false }) {
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const counted = viewerDwellCounted({ cloud: isCloudEdition(Meteor.settings), account, loaded, overlay, isOwner, sameTeam })
  const kind = viewerEngagedKind({ embedded, isPublic, editor })
  useEffect(() => {
    if (!counted || !shareId || typeof window === 'undefined') return undefined
    try { if (sessionStorage.getItem(dwellKey(shareId))) return undefined } catch { /* blocked storage: counted once per page */ }
    let visibleMs = 0
    let last = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      if (document.visibilityState === 'visible') visibleMs += now - last
      last = now
      if (!viewerDwelled({ visibleMs })) return
      clearInterval(timer)
      try { sessionStorage.setItem(dwellKey(shareId), '1') } catch { /* counted once per page */ }
      reportViewer('engaged', kind)
    }, 1000)
    return () => clearInterval(timer)
  }, [counted, shareId, kind])
  return null
}
