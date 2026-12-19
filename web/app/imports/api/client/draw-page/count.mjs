// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The growth funnel's two counts for a diagram link opened without the app (Slatebox Cloud only): the page's visit, as the
// app's beacon reports it (ui/components/GrowthBeacon.jsx), and the link opened (ui/common/drawLinkGrowth.js), with the same
// rules: nothing on a self-hosted server, with Do Not Track or Global Privacy Control, or from a crawler; never the diagram,
// its name or its size. They are the app's own two methods, called over the app's own connection address in Meteor's plain
// protocol (DDP: JSON messages over a WebSocket), so the server counts and limits them as it always did.
import { firstVisit, forgetRemembered, growthOn, planVisit, privacySignal, readRemembered, remember, uncountedBrowser } from '../../common/growth.mjs'

const VISIT = 'growth.visit'
const DRAW = 'growth.drawLink'

/** Reports the visit and (opened) the link opened. → whether the visit was sent. */
export function countOpen(win, { opened = true } = {}) {
  try {
    const config = win.__meteor_runtime_config__ || {}
    if (!growthOn({ public: config.PUBLIC_SETTINGS || {} })) return false
    if (privacySignal()) { forgetRemembered(); return false }
    const location = { search: win.location.search, path: win.location.pathname, referrer: win.document.referrer }
    if (uncountedBrowser({ location, remembered: readRemembered() })) return false
    const plan = planVisit({ location, remembered: readRemembered() })
    const calls = [[VISIT, firstVisit(plan)]]
    if (opened) calls.push([DRAW, { step: 'open', source: plan.send.source, campaign: plan.send.campaign, probe: plan.send.probe === true }])
    // someone signed in is counted as themselves, as in the app
    const token = win.localStorage.getItem('Meteor.loginToken')
    if (token) calls.unshift(['login', { resume: token }])
    const address = new URL(`${config.ROOT_URL_PATH_PREFIX || ''}/websocket`, win.location.href)
    address.protocol = address.protocol.replace('http', 'ws')
    address.hash = ''
    address.search = ''
    const socket = new win.WebSocket(address)
    const end = win.setTimeout(() => socket.close(), 15000)
    const send = (message) => socket.send(JSON.stringify(message))
    const next = () => {
      const call = calls.shift()
      if (call) send({ msg: 'method', id: `${calls.length}`, method: call[0], params: [call[1]] })
      else { win.clearTimeout(end); socket.close() }
    }
    socket.onopen = () => send({ msg: 'connect', version: '1', support: ['1'] })
    socket.onmessage = ({ data }) => {
      let message
      try { message = JSON.parse(data) } catch { return }
      // one after the other: the sign-in first, when there is one
      if (message.msg === 'connected' || message.msg === 'result') next()
      else if (message.msg === 'ping') send({ msg: 'pong', id: message.id })
    }
    remember(plan.keep)
    return true
  } catch {
    return false // never in the person's way
  }
}
