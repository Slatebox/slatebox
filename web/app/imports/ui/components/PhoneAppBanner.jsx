// On a phone, once per device until dismissed: slates open in view mode here and Edit makes changes;
// with a store listing set it also points to the app. The store buttons come from settings.public.mobile
// (phoneView.mjs phoneBanner). Only on a slate the phone is viewing in view mode (Canvas.jsx sets phoneViewSlate:
// never on My slates, a page, the pay sheet or a 404, growth tick 64), and "Tap Edit" only where Edit is offered.
// Not on the sign-in pages the phone app opens (bannerHiddenOn).
// A slate's link served with the canvas shell paints the same box first, its lines a little larger
// (server/first-load/canvas-shell.mjs PHONE_NOTICE): this one, drawn after the app has loaded, is never the larger paint.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useLocation } from '../router'
import { useAtomValue } from 'jotai'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import usePhoneView from '../common/usePhoneView'
import { bannerHiddenOn, dismissPhoneBanner, phoneBanner } from '../common/phone-view-shell.mjs'
import { isSlateEmbedded, phoneViewSlate } from '../jotai/atoms'
import { shownBox } from '../../api/client/shown-box.mjs'

const storage = () => { try { return window.localStorage } catch { return null } }

// A presentation, an embedded slate or a page inside another site's frame shows the slate alone.
function embeddedView({ pathname, search }) {
  if (pathname.startsWith('/present/') || pathname.startsWith('/s/')) return true
  if (/^\/canvas\/[^/]+\/[^/]+\/[^/]+/.test(pathname)) return true
  if (new URLSearchParams(search).get('isEmbedded') === 'true') return true
  try { return window.self !== window.top } catch { return true }
}

// While it shows, --sb-phone-banner holds the room it takes, so a page's own top (main.css [data-app-page]) starts
// below it. The canvas lies under it: the slate pans clear of it, and it can be dismissed.
function useRoomFor(ref, shown) {
  React.useLayoutEffect(() => {
    const root = document.documentElement.style
    const el = ref.current
    if (!shown || !el) { root.removeProperty('--sb-phone-banner'); return undefined }
    // hidden by an ad blocker, it takes no room
    const place = () => {
      const box = shownBox(el)
      if (box) root.setProperty('--sb-phone-banner', `${Math.ceil(box.height) + 8}px`)
      else root.removeProperty('--sb-phone-banner')
    }
    place()
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    watch?.observe(el)
    return () => { watch?.disconnect(); root.removeProperty('--sb-phone-banner') }
  }, [shown])
}

export default function PhoneAppBanner() {
  const phoneView = usePhoneView()
  const location = useLocation()
  const embedded = useAtomValue(isSlateEmbedded)
  // Its words are about a slate in view mode: only while the canvas says this phone views one ({ offerEdit, offerComment }). A slate
  // the phone is editing (one it made, or after Edit), a course's step and every page without a slate leave it null.
  const viewing = useAtomValue(phoneViewSlate)
  const offerEdit = Boolean(viewing?.offerEdit)
  const offerComment = Boolean(viewing?.offerComment)
  const join = Boolean(viewing?.join)
  const [closed, setClosed] = React.useState(false)
  const banner = React.useMemo(() => phoneBanner({ settings: Meteor.settings, storage: storage(), offerEdit, offerComment, join }), [offerEdit, offerComment, join])
  const shown = Boolean(phoneView && viewing && !closed && banner && !embedded && !embeddedView(location) && !bannerHiddenOn(location.pathname))
  const ref = React.useRef(null)
  useRoomFor(ref, shown)
  if (!shown) return null
  const dismiss = () => { dismissPhoneBanner(storage()); setClosed(true) }
  return (
    <Alert ref={ref} data-testid="phone-app-banner" role="region" aria-label="Slatebox app" severity="info" icon={false}
      onClose={dismiss} closeText="Dismiss"
      sx={{
        position: 'fixed', zIndex: 1150, top: 'calc(64px + env(safe-area-inset-top))', left: 8, right: 8,
        py: 0.25, px: 1.5, borderRadius: 2, boxShadow: 3, alignItems: 'center',
        '& .MuiAlert-message': { py: 0.75, minWidth: 0 }, '& .MuiAlert-action': { pt: 0, mr: -0.5 },
      }}>
      <Typography component="p" sx={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.3 }}>{banner.text}</Typography>
      {banner.editLines.map((line) => (
        <Typography key={line} component="p" sx={{ fontSize: 12.5, lineHeight: 1.3 }}>
          {line}
        </Typography>
      ))}
      {banner.stores.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.75 }}>
          {banner.stores.map((store) => (
            <Button key={store.href} href={store.href} target="_blank" rel="noopener" size="small" variant="contained"
              disableElevation sx={{ borderRadius: 4, textTransform: 'none' }}>
              {store.label}
            </Button>
          ))}
        </Box>
      )}
    </Alert>
  )
}
