// Whether this server keeps versions of a slate by itself: while people and agents work on it (server/slate-versions/auto.mjs) and
// before an earlier one is put back (before.mjs). It does unless the operator says no in the settings: slateVersions: false, or
// slateVersions: { on: false } (or in the other words and forms the 3D switch takes, solids/flag.mjs). Anything else that is no yes leaves it on, and
// the server's log says so once, at the start. Off, neither is kept, and the Versions panel, Ask Slatebox and the actions' contract say
// no word of them. An undo's versions, and the one kept before most of the notes go (emptied.mjs), are there either way. Pure.
const YES = ['1', 'true', 'on', 'yes'], NO = ['0', 'false', 'off', 'no']
const wordOf = (value) => String(value ?? '').trim().toLowerCase()
const read = (value) => (YES.includes(wordOf(value)) ? true : NO.includes(wordOf(value)) ? false : null)
const not = (value) => (value === null ? null : !value)
const isObject = (value) => Boolean(value) && typeof value === 'object'
/** What one place in the settings says: true, false, or null where it says nothing we know. */
const said = (value) => (isObject(value) ? read(value.on) ?? read(value.enabled) ?? not(read(value.off)) ?? not(read(value.disabled)) : read(value))
// (whatever stands there is something said, but a remark, "//", or an "on" left empty)
const unknown = (value) => said(value) === null && (isObject(value) ? Object.keys(value).some((key) => key !== '//' && (key !== 'on' || wordOf(value.on))) : wordOf(value) !== '')

export const keepsVersions = (settings) => said(settings?.slateVersions) ?? said(settings?.public?.slateVersions) ?? true

/** The same for the running server, or for the page (which reads what the server published). Asked at each use. */
export const keepsVersionsHere = () => keepsVersions(globalThis.Meteor?.settings)

export const NOT_KNOWN = 'The setting slateVersions is not understood, so this server keeps versions of slates by itself. To turn that off, write "slateVersions": false or "slateVersions": { "on": false }.'
/** Once at the server's start: tells its pages which it is, in the public half of the settings, the one object they are sent. */
export function publishKeptVersions(settings, log = (line) => console.warn(line)) {
  const on = keepsVersions(settings)
  if (on && (unknown(settings.slateVersions) || unknown(settings.public?.slateVersions))) log(NOT_KNOWN)
  ;(settings.public ??= {}).slateVersions = { on }
}
