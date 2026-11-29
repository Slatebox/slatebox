// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Zoom's Apps SDK (@zoom/appssdk), loaded only on the side panel inside Zoom, and configured once a
// page with the capabilities the panel uses. → { sdk, config: { runningContext, clientVersion, ... }, meetingUuid }
// rejects outside Zoom (the SDK finds no Zoom client).
import { ZOOM_SDK_CAPABILITIES } from './zoom-panel-model.mjs'

let configured = null

export function zoomClient() {
  if (!configured) {
    configured = (async () => {
      const mod = await import('@zoom/appssdk')
      const sdk = mod.default || mod.zoomSdk || mod
      const config = await sdk.config({ capabilities: [...ZOOM_SDK_CAPABILITIES], version: '0.16' })
      let meetingUuid = null
      if (config?.runningContext === 'inMeeting') meetingUuid = (await sdk.getMeetingUUID())?.meetingUUID || null
      return { sdk, config, meetingUuid }
    })()
    configured.catch(() => { configured = null })
  }
  return configured
}
