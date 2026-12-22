// Tells our own server that a page broke (docs/offline.md, "When a page breaks"): the five words of page-errors.mjs, a few
// a page and each kind once, nothing with Do Not Track or Global Privacy Control on. client/main.html notes what breaks from
// the first script on; this loads after the page (client/main.jsx) and takes up what was noted before.
//
// Nothing of an error's leaves the page, and nothing named in one is asked for: its name counts only from a fixed list, its
// file only where the app itself holds one of that name, and the one address read is the page's own built script.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { archOf } from '../common/client-arch.mjs'
import { OTHER, cleanBreak, errorName, fileOf, placesOf } from '../common/page-errors.mjs'
import { privacySignal } from '../common/privacy-signal.mjs'
import release from '../../ui/common/release.json'

// Of each, what one page tells at most: a run of one sort leaves room for the others.
export const AT_MOST = Object.freeze({ page: 1, part: 2, script: 1, promise: 1 })

// eslint-disable-next-line no-underscore-dangle
const build = () => [release.version, window.__meteor_runtime_config__?.autoupdate?.versions?.[archOf(Meteor.isModern)]?.version?.slice(0, 8)].filter(Boolean).join('+')

// The app's built script, from the browser's own cache: only to find which file broke. Its address is the page's, never an error's.
let script = null
const read = (url) => {
  const src = document.querySelector('script[src*="meteor_js_resource=true"]')?.src
  // (Safari writes it into a stack without what follows its "?")
  if (!src || (url !== src && url !== src.split('?')[0])) return null
  script ??= fetch(src, { cache: 'force-cache' }).then((answer) => (answer.ok ? answer.text() : null)).catch(() => null)
  return script
}
/** Whether the app holds this file: Meteor's own list of its modules. */
const own = (id) => {
  try {
    return module.resolve(id) === id
  } catch {
    return false
  }
}

const page = window.sbPage
const told = new Set()
const sent = {}
let next = 0

async function tell({ how, error, stack, path }) {
  const report = cleanBreak({ how, error: errorName(error), file: await fileOf(stack || placesOf(error), { own, read }), route: path, build: build() })
  // a promise of the browser's or an extension's: nothing says that it was ours
  if (!report || (how === 'promise' && report.file === OTHER)) return
  const kind = JSON.stringify(report)
  if (told.has(kind) || (sent[how] ?? 0) >= AT_MOST[how]) return
  told.add(kind)
  sent[how] = (sent[how] ?? 0) + 1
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
