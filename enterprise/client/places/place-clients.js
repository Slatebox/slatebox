// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The only per-entry browser code Agent places has: small named steps an entry's `client` names, for what
// only the browser can do before the server runs it. Registered once here; an entry names one, never code.
//   render: what a built-in action into the person's own Google takes, drawn here from the slate as it is:
//           Drive the picture (PNG), the PDF or nothing for the slate file (the server writes it); Docs the
//           slate's picture; Slides one picture per step of the slate's presentation. draw(format) is the
//           host's own drawing (the Export dialog's, or the Present menu's from the slate on this page).
import { Meteor } from 'meteor/meteor'

const CLIENTS = new Map()
const CHOICES = new Map()

export function registerPlaceClient(name, fn) {
  if (CLIENTS.has(name)) throw new Error(`places: client ${name} is registered twice`)
  CLIENTS.set(name, fn)
}

/**
 * A choice an entry's card asks before Approve (Google Docs: a new Doc, or update the one made last from
 * this slate), from the entry's client step: [{ value, label }] or [] for none.
 */
export async function clientChoices(entry, context) {
  const fn = entry.client ? CHOICES.get(entry.client) : null
  if (!fn) return []
  try {
    return (await fn(entry, context)) || []
  } catch {
    return []
  }
}

/** The args a client step adds to the entry's run ({} when the entry names none). */
export async function clientArgs(entry, context) {
  // No browser step: an entry offering one format (Canva's design or graphic) runs with it.
  if (!entry.client) return entry.formats?.length === 1 ? { format: entry.formats[0] } : {}
  const fn = CLIENTS.get(entry.client)
  if (!fn) throw new Error('This needs a part of Slatebox this page does not have. Reload the page and try again.')
  return (await fn(entry, context)) || {}
}

const drawn = async (draw, format) => {
  if (typeof draw !== 'function') throw new Error('Open Export to send a picture of the slate.')
  const data = await draw(format)
  if (!data || (Array.isArray(data) && !data.length)) throw new Error(format === 'slides' ? 'This slate has no presentation yet. Press Present to make one.' : 'The picture of the slate could not be drawn.')
  return data
}

registerPlaceClient('render', async (entry, { format, draw, choice }) => {
  if (entry.action === 'google.exportDoc') return { image: await drawn(draw, 'png'), ...(choice === 'update' && { update: true }) }
  if (entry.action === 'google.exportSlides') return { slides: await drawn(draw, 'slides') }
  if (!format || format === 'slate' || format === 'slatebox') return { format: 'slatebox' }
  return { format, data: await drawn(draw, format) }
})

// Google Docs: write over the Doc made last from this slate, or make a new one (the first is new).
CHOICES.set('render', async (entry, { shareId }) => {
  if (entry.action !== 'google.exportDoc' || !shareId) return []
  const last = await Meteor.callAsync('google.lastDoc', { shareId })
  return last?.url ? [{ value: 'new', label: 'A new Google Doc' }, { value: 'update', label: 'Update the Doc you made last from this slate' }] : []
})
