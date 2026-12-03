// Which page /new opens (client/main.jsx CreationEntry). Pure, so the routing is tested in node.
//   'retired'  a hash naming a source that no longer exists (the old Friday sample): back to /new,
//              never "could not be found"
//   'brief'    a hash with a brief or a source that exists: NewCreativeSlate, as before
//   'first'    the first run (FirstSlate): nobody here has answered it yet, ?again=1, a ?job= deep link, a link
//              that says what they want (?say=, linkedWords), or a person who keeps tiles of their own there
//              (profile.startTiles: their talks' tiles, under "Yours")
//   'blank'    a blank slate (GetStarted): they answered before, a member, ?empty=1, or an old template link
import { nativeDiagramSources } from './native-diagram-brief.mjs'
import { hasStarted } from './first-slate.mjs'

const knownSources = new Set([...nativeDiagramSources, 'pilot-budget'])

// The words a link carries for "Or say it in your own words" (?say=, or ?q=): an answer engine or an agent hands
// someone a link that continues what they asked (https://app.slatebox.com/new?say=plan%20our%20team%20retro).
// The field is only filled in, never sent: nothing is built or spent until the person presses Make it.
// Control characters go (a line break stays), and the words are cut to the field's 1,200 characters.
export const LINKED_WORDS_MAX = 1200

export function linkedWords(search = '') {
  let params
  try {
    params = new URLSearchParams(search)
  } catch {
    return ''
  }
  const raw = params.get('say') ?? params.get('q') ?? ''
  const plain = [...raw.replace(/\r\n?/g, '\n')].map((ch) => {
    const code = ch.codePointAt(0)
    return (code < 32 && code !== 10) || code === 127 ? ' ' : ch
  }).join('')
  return plain.trim().slice(0, LINKED_WORDS_MAX).trim()
}

export function creationRoute({ hash = '', search = '', profileStart = null, member = false, stored = null, tiles = 0 }) {
  if (hash && hash !== '#') {
    const source = new URLSearchParams(hash.replace(/^#/, '')).get('source')
    return source !== null && !knownSources.has(source) ? 'retired' : 'brief'
  }
  const params = new URLSearchParams(search)
  if (params.has('template') || params.has('templateId') || params.get('empty') === '1') return 'blank'
  if (params.get('again') === '1' || params.has('job') || params.get('talk') === '1' || linkedWords(search)) return 'first'
  if (Number.isInteger(tiles) && tiles > 0) return 'first'
  return member || hasStarted(profileStart, stored) ? 'blank' : 'first'
}
