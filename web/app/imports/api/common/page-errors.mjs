// A page that broke, as the server is told of it (client/main.html notes it, imports/api/client/page-errors.js sends it,
// server/metrics/page-errors.mjs counts it). Five words and nothing else:
//   how     'page' the whole app went, 'part' one part beside the slate did (ui/common/Beside.jsx), 'script' any other error,
//           'promise' a promise that failed and nothing answered
//   error   one of the names below, or React's number for it ('React 299'), never its message: that can hold someone's words
//   file    the app's file it came from
//   route   the page's pattern ('/canvas/:id'), never its address
//   build   the version and build the page runs
// Each is one of a fixed set, never text taken from an error: a name, a message, a cause, a stack or a file in it can all
// hold somebody's words. MIT, no Meteor, no React (scripts/page-errors.test.mjs, with 10,000 errors full of secrets).

import { unreached } from './unreached.mjs'

export const HOWS = Object.freeze(['page', 'part', 'script', 'promise'])
export const OTHER = 'other'

// JavaScript's own names, the browser's (DOMException), and 'Unreached': a part of the app that could not be fetched.
export const NAMES = Object.freeze(('Error TypeError ReferenceError RangeError SyntaxError EvalError URIError AggregateError InternalError '
  + 'AbortError ConstraintError DataCloneError DataError EncodingError HierarchyRequestError InUseAttributeError IndexSizeError InvalidAccessError '
  + 'InvalidCharacterError InvalidModificationError InvalidNodeTypeError InvalidStateError NamespaceError NetworkError NoModificationAllowedError '
  + 'NotAllowedError NotFoundError NotReadableError NotSupportedError OperationError QuotaExceededError ReadOnlyError SecurityError TimeoutError '
  + 'TransactionInactiveError UnknownError VersionError WrongDocumentError Unreached').split(' '))
const KNOWN = new Set(NAMES)
const REACT = /^React [1-9]\d{0,2}$/
const FILE = /^(?=.{1,120}$)[\w-]+(?:\.[\w-]+)*(?:\/[\w-]+(?:\.[\w-]+)*){0,9}\.(?:jsx?|mjs|cjs)$/
const BUILD = /^[\w.+-]{1,40}$/

// (Meteor builds its errors itself: they are Errors by their prototype only)
const isError = (error) => error instanceof Error || /^\[object (?:Error|DOMException)\]$/.test(Object.prototype.toString.call(error))

/**
 * A real error's name where it is one of NAMES, or 'React 299' for one of React's own in a built app (its message is only
 * that number and a link). 'other' for any name of somebody's making, and for a thing thrown that is no error.
 */
export function errorName(error) {
  if (unreached(error)) return 'Unreached'
  if (!isError(error)) return OTHER
  const react = /^Minified React error #([1-9]\d{0,2}); visit https:\/\/react\.dev\/errors\/\1(?!\d)/.exec(String(error.message))
  if (react) return `React ${react[1]}`
  return KNOWN.has(error.name) ? error.name : OTHER
}

/**
 * The part of an error's stack that is places: Chrome writes the name and the message above them, and a message can hold
 * anything, a row that looks like a place too.
 */
export function placesOf(error) {
  if (!isError(error) || typeof error.stack !== 'string') return ''
  const words = String(error.message)
  const at = words ? error.stack.indexOf(words) : -1
  return at < 0 ? error.stack : error.stack.slice(at + words.length)
}

// Every fixed word in the app's routes (client/main.jsx, ui/SBRoutes.jsx; the test holds them equal). Anything else in an
// address is somebody's: a slate, a person, a key, a name.
const WORDS = new Set(('account-review admin ai audit branding business c canvas checking class classes classroom cloud-connect consent copy courses credits '
  + 'device done draw education email enroll-account feedback growth i infographics install installed installs integrations invitation join learn library link login '
  + 'login-link lti map messages mine more new oauth p panel phones pick play present presentations pro profile projects recipes recover registration rejoin '
  + 'reset-password results review s schools settings shared-links sign-in signed-in signup slack slate slates sso start teach team team-move tips trash updates '
  + 'verify verify-email workshops zoom').split(' '))

/** An address's pattern: its fixed words, and ':id' for everything else. The pattern of a pattern is itself. */
export function routeOf(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return OTHER
  return `/${path.split(/[?#]/)[0].split('/').filter(Boolean).slice(0, 6).map((part) => (WORDS.has(part) ? part : ':id')).join('/')}`
}

/** A stack's places, first to last: [{ url, line, column }]. Chrome's ("at X (place)"), Firefox's and Safari's ("X@place"). */
export function framesOf(stack) {
  return String(stack ?? '').split('\n').slice(0, 60).flatMap((row) => {
    if (row.length > 1000) return []
    const at = /(?:^\s*at (?:.*[\s(])?|@)((?:https?:\/)?\/[^\s()@]+?):(\d{1,9}):(\d{1,9})\)?\s*$/.exec(row)
    return at ? [{ url: at[1], line: Number(at[2]), column: Number(at[3]) }] : []
  })
}

// A file that loaded on its own (a dynamic import): the browser names it (packages/dynamic-import client.js, sourceURL).
const OWN_FILE = /^(?:https?:\/\/[^/]+)?\/((?:imports|client|enterprise)\/[\w./-]+)$/

/** The file whose code is at a place of the app's one built script, where each file is written as "Name.jsx":[…,function. */
export function fileInScript(text, line, column) {
  let start = 0
  for (let n = 1; n < line; n += 1) {
    start = text.indexOf('\n', start) + 1
    if (!start) return null
  }
  const before = text.slice(0, start + column)
  let found = null
  // (its key is not far above: look back in steps, never through the whole script at once)
  for (let from = before.length; from > 0 && !found; from -= 200000) {
    const names = before.slice(Math.max(0, from - 200200), from).match(/"[\w.-]+\.(?:jsx?|mjs|cjs)":(?=[[f{])/g)
    if (names) found = names.at(-1).slice(1, -2)
  }
  return found
}

/**
 * The app's file a stack comes from. A stack only points: the name is always the app's own.
 *   own(id)     whether the app holds a file of that name ('/imports/ui/pages/Canvas.jsx')
 *   read(url)   the text of the app's built script where the place is in it, or null for any other address (which must
 *               never be asked for: it came out of an error)
 * What came with the page is one file, so its places are looked up there. Of those, a component (.jsx) comes before a
 * library under it.
 */
export async function fileOf(stack, { own: holds, read }) {
  let first = null
  // (the guard around a part is never what broke)
  const guard = (name) => /(?:^|\/)(?:Beside|guarded|PartStopped)\.jsx$|(?:^|\/)ready-part\.mjs$/.test(name)
  for (const { url, line, column } of framesOf(stack)) {
    const own = OWN_FILE.exec(url)
    if (own) {
      if (guard(own[1]) || !holds(`/${own[1]}`)) continue // eslint-disable-line no-continue
      return own[1].replace(/^imports\//, '')
    }
    if (/^https?:/.test(url)) {
      const text = await read(url) // eslint-disable-line no-await-in-loop
      const name = text ? fileInScript(text, line, column) : null
      if (name && !guard(name)) {
        if (name.endsWith('.jsx')) return name
        first ??= name
      }
    }
  }
  return first ?? OTHER
}

/** A report, checked: these five and nothing else, or null. The browser makes it and the server checks it again. */
export function cleanBreak(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !HOWS.includes(raw.how)) return null
  const word = (value, shape) => (typeof value === 'string' && shape.test(value) ? value : OTHER)
  return {
    how: raw.how,
    error: KNOWN.has(raw.error) ? raw.error : word(raw.error, REACT),
    file: word(raw.file, FILE),
    route: routeOf(raw.route),
    build: word(raw.build, BUILD),
  }
}
