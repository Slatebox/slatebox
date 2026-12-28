// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The links an agent (or the Share window) hands a person for a slate: which there are, what each is called, who can open
// it and for how long, always in the same order, and one ready sentence. A link that would not open for whoever reads it
// is left out. Pure. The shape is what links.get and links.share answer, and what the pages read.
import { exportFileName } from '../../imports/api/common/export-layout.mjs'
import { inOrder } from './core.mjs'

export const SHARED_PATH = '/s'
export const ANYONE = 'anyone_with_link'
export const PEOPLE = 'people_on_slate'
export const UNTIL_OFF = 'until_turned_off'
export const ALWAYS = 'always'
const FILES = { png: 'diagram.png', svg: 'diagram.svg', pdf: 'diagram.pdf', pptx: 'slides.pptx' }
export const FILE_FORMS = Object.freeze(Object.fromEntries(Object.entries(FILES).map(([form, name]) => [name, form])))
const LABELS = { view: 'View diagram', png: 'Download PNG', pptx: 'Download PowerPoint', present: 'Present', edit: 'Edit in Slatebox', svg: 'Download SVG', pdf: 'Download PDF', invite: 'Invite link' }
// the order they are handed over in; the first five make the sentence
const ORDER = ['view', 'png', 'pptx', 'present', 'edit', 'svg', 'pdf', 'invite']
const SAID = new Set(ORDER.slice(0, 5))

/** The address of one form of a shared link. save: the address that downloads a picture instead of showing it. */
export function sharedUrl(origin, linkId, form = 'view', { save = false } = {}) {
  const tail = form === 'view' ? '' : form === 'present' ? '/present' : form === 'copy' ? '/copy' : form === 'card' ? '/card.png' : `/${FILES[form]}`
  return new URL(`${SHARED_PATH}/${linkId}${tail}${save && form !== 'pptx' ? '?dl=1' : ''}`, origin).href
}

/** What a file is saved as: the slate's name, never an id. */
export const savedName = (name, form) => exportFileName(name, '', form, form === 'pptx' ? 'presentation' : '')

const byOrder = (a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)

/**
 * origin: this server's address. slate: { shareId, name, isPublic }. link: the slate's shared link that is on (its row),
 * or null. never, unsure: the forms of it that can never be made, and those nobody knows of yet (core.notMade). outdated:
 * the slate changed since. leftOut: what its files leave out, in the exports' own words. paused: it opens for nobody now (core.mjs open), so none of its addresses is handed over. hasDeck: this person has a presentation of it to play. published: anyone can
 * play its published presentation. canShare: the reader may make a link anyone can open. invite: { url } of its invite link, when the reader may hand it on.
 * → { shareId, name, links, say }
 */
export function linksFor({ origin, slate, link: whole = null, paused = false, never = [], unsure = [], leftOut = [], outdated = false, hasDeck = false, published = false, invite = null, canShare = true }) {
  const link = paused ? null : whole
  const at = (path) => new URL(path, origin).href
  const canvas = `/canvas/${encodeURIComponent(slate.shareId)}`
  const rows = new Map()
  const put = (key, row) => { if (!rows.has(key)) rows.set(key, { key, ...row }) }
  const isFile = (form) => Object.hasOwn(FILES, form)
  if (link) {
    const shared = { access: ANYONE, lasts: UNTIL_OFF, ...(link.endsAt && { endsAt: new Date(link.endsAt).toISOString() }), ...(outdated && { outdated: true }) }
    for (const form of inOrder(link.forms).filter((one) => !never.includes(one))) {
      if (isFile(form)) put(form, { kind: 'file', format: form, url: sharedUrl(origin, link._id, form, { save: true }), ...(form !== 'pptx' && { src: sharedUrl(origin, link._id, form) }), ...shared })
      else put(form, { kind: form, url: sharedUrl(origin, link._id, form), ...shared })
    }
  }
  // the slate's own addresses, for the people on it (for anyone, while the slate itself is public)
  const own = slate.isPublic ? { access: ANYONE, lasts: UNTIL_OFF } : { access: PEOPLE, lasts: ALWAYS }
  if (slate.isPublic) put('view', { kind: 'view', url: at(canvas), ...own })
  put('edit', { kind: 'edit', url: at(canvas), access: PEOPLE, lasts: ALWAYS })
  if (published) put('present', { kind: 'present', url: at(`/present/${encodeURIComponent(slate.shareId)}`), access: ANYONE, lasts: UNTIL_OFF })
  if (hasDeck) put('present', { kind: 'present', url: at(`${canvas}?present=1`), access: PEOPLE, lasts: ALWAYS })
  put('png', { kind: 'file', format: 'png', url: at(`${canvas}?download=png`), ...own })
  if (hasDeck) put('pptx', { kind: 'file', format: 'pptx', url: at(`${canvas}?download=pptx`), access: PEOPLE, lasts: ALWAYS })
  if (invite?.url) put('invite', { kind: 'invite', url: invite.url, access: ANYONE, lasts: UNTIL_OFF })
  const links = [...rows.values()].sort(byOrder).map(({ key, kind, format, url, ...rest }) => ({ kind, ...(format && { format }), label: LABELS[key], url, ...rest }))
  return { shareId: slate.shareId, name: slate.name, links, say: `${sentence([...rows.values()].sort(byOrder), links, link, canShare, unsure)}${link && leftOut.length ? ` ${leftOut.join(' ')}` : ''}${whole && paused ? ' The link for anyone is paused: a board on the slate hides a note that it shows, or asks about cards that it shows. Share the slate again to open it.' : ''}` }
}

function sentence(rows, links, link, canShare, unsure) {
  const said = links.filter((_, i) => SAID.has(rows[i].key))
  const shown = said.map((row) => `[${row.label}](${row.url})`).join(' | ')
  const open = said.filter((row) => row.access === ANYONE)
  const facts = []
  if (!open.length) facts.push('These open for people on the slate.', ...(canShare ? ['A link that anyone can open needs your OK.'] : []))
  else {
    const all = open.length === said.length - 1
    const until = link?.endsAt ? `until ${new Date(link.endsAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} or until the link is turned off` : 'until the link is turned off'
    facts.push(all && link ? `Anyone with these links can open them ${until}.` : `Anyone can open ${open.map((row) => row.label).join(', ')}.`)
    facts.push(all ? 'Editing is for people on the slate.' : 'The others open for people on the slate.')
    if (links.some((row) => row.outdated)) facts.push('The link shows an earlier version of the slate.')
    if (unsure.includes('svg')) facts.push('The SVG is made when somebody first opens it, and this slate may turn out too large for one.')
  }
  return `${shown}. ${facts.join(' ')}`
}

/** What the person who may share sees of the link itself (the Share window, links.list): never who opened it. */
export const linkSummary = (row, { outdated = false, paused = false, leftOut = [] } = {}) => ({
  linkId: row._id,
  version: row.version,
  forms: inOrder(row.forms),
  copy: row.copy === true,
  in3d: row.in3d === true,
  endsAt: row.endsAt ? new Date(row.endsAt).toISOString() : null,
  createdAt: new Date(row.createdAt).toISOString(),
  updatedAt: new Date(row.updatedAt).toISOString(),
  madeBy: { kind: row.madeBy?.kind === 'agent' ? 'agent' : 'person', name: row.madeBy?.name || null },
  opens: row.opens || 0,
  outdated,
  ...(paused && { paused }),
  ...(leftOut.length && { leftOut }),
})
