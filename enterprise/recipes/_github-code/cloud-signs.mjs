// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// How what runs in a cloud is known on a slate, or in a file made of one, with nothing else at hand: a copy has no row that
// says who drew it, and may be in another project, of another person. The recipe's own words say it (DRIFT_WORDS, CHECKED),
// and its notes' ids do, which a copy keeps: the frame round what no repository declares, the line of what was checked,
// and each note of a running resource, whose id is made of its cloud, its kind and its name (views.mjs liveNode).
// An id alone proves nothing else: most keys repeat from team to team.
import { sha1Hex } from '/imports/api/common/mermaid/canonical.mjs'
import { INFRA_PROVIDERS, RESOURCE_KINDS } from '../../common/recipes/infra-providers.mjs'

export const DRIFT_WORDS = Object.freeze({ missing: 'In the repo, not running', unmanaged: 'Running, not in any repository' })
export const CHECKED = 'Checked against what runs in'
export const ID_PREFIX = 'gi'
export const LIVE_FRAME = 'live:unmanaged'
export const LIVE_NOTE = 'live'
/** The key of a running resource no repository declares. */
export const liveKey = (item) => `live:${item.provider}:${item.kind}:${item.name}`
/** What a yes names for a copy: that slate itself. Which account it is from, nothing says any more. */
export const copyOf = (shareId) => `copy:${shareId}`
/** Whether a recipe's row (store.notes key) is for something a cloud said. */
export const cloudRow = (key) => /^[a-z]+:live(:|$)/.test(`${key ?? ''}`)

const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567'
/** The id a note of this recipe has (server/recipes/reconcile.mjs noteId, which needs node's crypto). */
export function idFor(key) {
  const bits = Array.from(sha1Hex(key).slice(0, 16), (digit) => parseInt(digit, 16).toString(2).padStart(4, '0')).join('')
  return `${ID_PREFIX}_${Array.from({ length: 12 }, (_, i) => LETTERS[parseInt(bits.slice(i * 5, i * 5 + 5), 2)]).join('')}`
}
const FIXED = [idFor(`frame:${LIVE_FRAME}`), idFor(`note:${LIVE_NOTE}`)]
const WORDS = [...Object.values(DRIFT_WORDS), CHECKED]
const OURS = new RegExp(`^${ID_PREFIX}_[a-z2-7]{12}$`)

/** Whether this note is a running resource's: its id is the one its first line's name gives. */
function namesOne(id, text) {
  const name = text.split('\n')[0].trim()
  if (!name || !OURS.test(id)) return false
  const said = INFRA_PROVIDERS.filter((p) => text.includes(p.name))
  return (said.length ? said : INFRA_PROVIDERS).some((p) => RESOURCE_KINDS.some((kind) => idFor(`node:${liveKey({ provider: p.id, kind, name })}`) === id))
}

/** Whether a slate's notes hold something a cloud said. */
export function cloudOnSlate(slate) {
  const notes = (Array.isArray(slate?.nodes) ? slate.nodes : []).map((node) => ({ id: `${node?.options?.id ?? ''}`, text: `${node?.options?.text ?? ''}` }))
  return notes.some(({ id, text }) => FIXED.includes(id) || WORDS.some((words) => text.includes(words))) || notes.some(({ id, text }) => namesOne(id, text))
}

const PLAIN = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&', '#quot;': '"', '#35;': '#' }
/** The same of a file made of a slate (Mermaid, draw.io, Excalidraw, a page): its ids and words stand in it. */
export function cloudInFile(content) {
  const text = `${content ?? ''}`
  if (WORDS.some((words) => text.includes(words)) || FIXED.some((id) => text.includes(id))) return true
  // each id with the words that stand after it: gi_…["name<br>server · …"]
  for (const [, id, words] of text.matchAll(/\b(gi_[a-z2-7]{12})\b[^"\n]{0,12}"([^"\n]*)"/g)) {
    if (namesOne(id, words.replace(/<br\s*\/?>/g, '\n').replace(/&(?:lt|gt|quot|#39|amp);|#(?:quot|35);/g, (code) => PLAIN[code]))) return true
  }
  return false
}
