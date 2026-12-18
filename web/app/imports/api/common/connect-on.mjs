// Slatebox Cloud Connect's install flag (connect-protocol.mjs re-exports it): the app's routes read it in the first load
// (SBRoutes.jsx, the Cloud Connect admin route), so it lives apart from the protocol (perf/eager-headroom-1218).
import { editionOf } from './edition.mjs'

/** The install's flag (settings.public.selfhost.cloudConnect): shows the admin page and the Path 1 card. Never on Cloud. */
// eslint-disable-next-line import/prefer-default-export
export const installConnectOn = (settings) => editionOf(settings) !== 'cloud' && settings?.public?.selfhost?.cloudConnect === true
