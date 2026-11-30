// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Zoom's Apps SDK (@zoom/appssdk), loaded only on the side panel inside Zoom, and configured once a
// page with the capabilities the panel uses. → { sdk, config: { runningContext, clientVersion, ... }, meetingUuid }
// rejects outside Zoom (the SDK finds no Zoom client, or does not answer within 5 seconds).
import { ZOOM_SDK_CAPABILITIES } from './zoom-panel-model.mjs'

let configured = null
// outside Zoom the SDK may never answer: after this long the page is not inside Zoom
const CONFIG_WAIT_MS = 5000

export function zoomClient() {
  if (!configured) {
    let timer = null
    const late = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(new Error('not in Zoom')), CONFIG_WAIT_MS) })
    configured = Promise.race([late, (async () => {
      const mod = await import('@zoom/appssdk')
      const sdk = mod.default || mod.zoomSdk || mod
      const config = await sdk.config({ capabilities: [...ZOOM_SDK_CAPABILITIES], version: '0.16' })
      let meetingUuid = null
      if (config?.runningContext === 'inMeeting') meetingUuid = (await sdk.getMeetingUUID())?.meetingUUID || null
      return { sdk, config, meetingUuid }
    })()]).finally(() => clearTimeout(timer))
    configured.catch(() => { configured = null })
  }
  return configured
}
