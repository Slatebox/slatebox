// Tells our own server that a page broke (docs/offline.md, "When a page breaks"): the words of page-errors.mjs, at most
// SENT_AT_MOST a page and each kind once, nothing with Do Not Track or Global Privacy Control on. client/main.html notes
// what breaks from the first script on; this loads after the page (client/main.jsx) and takes up what was noted before.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { archOf } from '../common/client-arch.mjs'
import { cleanBreak, errorName, fileOf } from '../common/page-errors.mjs'
import { privacySignal } from '../common/privacy-signal.mjs'
import release from '../../ui/common/release.json'

const SENT_AT_MOST = 3

// eslint-disable-next-line no-underscore-dangle
const build = () => [release.version, window.__meteor_runtime_config__?.autoupdate?.versions?.[archOf(Meteor.isModern)]?.version?.slice(0, 8)].filter(Boolean).join('+')

// The app's built script, from the browser's own cache: only to find which file broke.
const scripts = new Map()
const read = (url) => {
  if (!url.startsWith(`${window.location.origin}/`)) return null
  if (!scripts.has(url)) scripts.set(url, fetch(url, { cache: 'force-cache' }).then((answer) => (answer.ok ? answer.text() : null)).catch(() => null))
  return scripts.get(url)
}

const page = window.sbPage
const told = new Set()
let next = 0
let sent = 0

async function tell({ how, error, stack, path }) {
  const report = cleanBreak({ how, error: errorName(error), file: await fileOf(stack || error?.stack, read), route: path, build: build() })
  const kind = JSON.stringify(report)
  // (the one that ended the page always counts)
  if (told.has(kind) || (sent >= SENT_AT_MOST && how !== 'page')) return
  told.add(kind)
  sent += 1
  Meteor.callAsync(CONSTANTS.methods.connection.report, { broke: report }).catch(() => {})
}

function send() {
  if (privacySignal()) return
  for (; next < page.errors.length; next += 1) tell(page.errors[next]).catch(() => {})
}

if (page) {
  page.send = send
  send()
}
