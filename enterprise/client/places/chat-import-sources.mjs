// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Ask Slatebox's import sources (conversational parity unit 2): every import.from entry that picks from a
// connected tool (Canva's designs, Miro's boards, a past Zoom meeting), from the gallery's data, as the
// chat's picker card reads them (web/app/imports/api/common/chat-intents/import-flow.mjs). The same entries
// places.list gives agents. connect: the browser's own sign-in where a tool has one (Miro's import);
// connectHref: its tile on Integrations otherwise.
import { GALLERY, NATIVE_CARDS } from '../../common/gallery.mjs'
import { entriesFor, PLACE_PICK_SHAPES } from '../../common/places.mjs'
import { hrefFor, tileIdOf } from '../../common/integrations-overview.mjs'

export function chatImportSources(cards = [...GALLERY, ...NATIVE_CARDS], { connects = {} } = {}) {
  return Object.freeze(entriesFor(cards, 'import.from')
    .filter(({ entry }) => entry.action && entry.pick && entry.verb === 'import' && PLACE_PICK_SHAPES[entry.pick])
    .map(({ card, entry, entryId }) => Object.freeze({
      entryId,
      cardId: card.id,
      name: card.name,
      label: entry.label,
      pick: entry.pick,
      run: entry.action,
      shape: PLACE_PICK_SHAPES[entry.pick],
      ...(connects[entry.pick] ? { connect: connects[entry.pick] } : { connectHref: hrefFor({ open: tileIdOf(card.id) }) }),
    })))
}
