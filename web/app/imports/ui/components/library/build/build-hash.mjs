/**
 * The link that opens a builder: `/new#build` (from scratch) or `/new#build=<itemId>` (a copy of a component
 * to change). `{ itemId: 'new' }` or `{ itemId }`, or null for any other hash. An item id is an id or a slug.
 */
export function readBuildHash(hash) {
  const text = String(hash ?? '').replace(/^#/, '')
  if (text === 'build' || text === 'build=' || text === 'build=new') return { itemId: 'new' }
  const match = /^build=([A-Za-z0-9][A-Za-z0-9_:-]{0,99})$/.exec(text)
  return match ? { itemId: decodeURIComponent(match[1]) } : null
}
