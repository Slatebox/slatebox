// Which shared link a visitor is on when they become a guest, read from the page's own address. The server checks that
// the link really opens (server/common/link-guests.mjs) and counts those starts apart from guests who come from nowhere,
// so a class behind one school address gets in. Pure.
export const GUEST_FROM_KINDS = Object.freeze(['slate', 'link', 'project', 'library', 'shared'])
const ID = /^[A-Za-z0-9_-]{1,120}$/
export const isGuestFrom = (from) => Boolean(from) && typeof from === 'object' && GUEST_FROM_KINDS.includes(from.kind) && typeof from.id === 'string' && ID.test(from.id)

const PLACES = [[/^\/p\/([^/]+)\/?$/, 'project'], [/^\/projects\/([^/]+)(?:\/[^/]+)?\/?$/, 'in-project'], [/^\/link\/([^/]+)\/?$/, 'link'], [/^\/library\/([^/]+)(?:\/play)?\/?$/, 'library'], [/^\/s\/([^/]+)\/copy\/?$/, 'shared'], [/^\/canvas\/([^/]+)(?:\/|$)/, 'slate']]

/** ({ pathname, search }) → { kind, id } or null: a project's link, a link with a password, a library item or course, a slate, a copy from a shared link. */
export function guestFrom({ pathname = '', search = '' } = {}) {
  const query = new URLSearchParams(search)
  const found = []
  for (const [shape, kind] of PLACES) {
    const id = shape.exec(pathname)?.[1]
    // a slate of a project opened with the project's link, or the project's own page with its link's key
    if (id && ['slate', 'in-project'].includes(kind) && query.get('p')) found.push({ kind: 'project', id: query.get('p') })
    if (id) found.push({ kind, id })
  }
  // the account page a slate or a course sent them to
  if (pathname === '/signup') {
    if (query.get('slate')) found.push({ kind: 'slate', id: query.get('slate') })
    if (query.get('course')) found.push({ kind: 'library', id: query.get('course') })
  }
  return found.find(isGuestFrom) || null
}
