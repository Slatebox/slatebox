// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The only per-entry browser code Agent places has: small named steps an entry's `client` names, for what
// only the browser can do before the server runs it. Registered once here; an entry names one, never code.
//   render: the picture of the slate the person picked a format for (PNG or PDF, drawn by the export
//           dialog's own draw); the slate file needs none (the server writes it).
const CLIENTS = new Map()

export function registerPlaceClient(name, fn) {
  if (CLIENTS.has(name)) throw new Error(`places: client ${name} is registered twice`)
  CLIENTS.set(name, fn)
}

/** The args a client step adds to places.run ({} when the entry names none). */
export async function clientArgs(entry, context) {
  if (!entry.client) return {}
  const fn = CLIENTS.get(entry.client)
  if (!fn) throw new Error('This needs a part of Slatebox this page does not have. Reload the page and try again.')
  return (await fn(entry, context)) || {}
}

registerPlaceClient('render', async (entry, { format, draw }) => {
  if (!format || format === 'slate' || format === 'slatebox') return { format: format === 'slate' ? 'slatebox' : format }
  if (typeof draw !== 'function') throw new Error('Open Export to send a picture of the slate.')
  const data = await draw(format)
  if (!data) throw new Error('The picture of the slate could not be drawn.')
  return { format, data }
})
