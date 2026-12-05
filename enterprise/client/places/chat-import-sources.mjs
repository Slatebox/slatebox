// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Ask Slatebox's import sources (conversational parity unit 2): every import.from entry that picks from a
// connected tool (Canva's designs, Miro's boards, a past Zoom meeting), from the gallery's data, as the
// chat's picker card reads them (web/app/imports/api/common/chat-intents/import-flow.mjs). The same entries
// places.list gives agents. connect: the browser's own sign-in where a tool has one (Miro's import);
// connectHref: its tile on Integrations otherwise. SharePoint and OneDrive join them where their switch is on.
import { GALLERY, NATIVE_CARDS } from '../../common/gallery.mjs'
import { entriesFor, PLACE_PICK_SHAPES } from '../../common/places.mjs'
import { hrefFor, tileIdOf } from '../../common/integrations-overview.mjs'
import { MICROSOFT_CHAT_OFF } from '../../common/microsoft-words.mjs'

// SharePoint and OneDrive (enterprise/server/microsoft): not a gallery card's entry (the Microsoft 365 card is
// Microsoft's own MCP server), and dark until settings.connectors.microsoftImport.enabled, so the chat gets it
// only where the switch is on. microsoft.browse lists your recent files, or files across SharePoint and OneDrive
// matching the words; only files Slatebox can draw are listed, and the one picked is imported by its drive
// and item ids. Read only by the person, in their own session: never an agent's or a token's.
export const MICROSOFT_PICK_SHAPE = Object.freeze({
  list: 'entries', title: 'name', when: 'modifiedAt', noun: 'diagram', queryMax: 120, status: 'microsoft.status',
  keys: Object.freeze(['driveId', 'itemId']),
  ask: Object.freeze({ where: 'recent' }),
  askQuery: Object.freeze({ where: 'search' }),
  only: Object.freeze({ kind: 'file', importable: true }),
})
const MICROSOFT_SAY = Object.freeze(['SharePoint', 'Share Point', 'OneDrive', 'One Drive', 'Microsoft'])

/** SharePoint and OneDrive as one of the chat's import sources. connect({ shareId }): the person's own sign-in. */
export function microsoftChatSource({ connect = null } = {}) {
  return Object.freeze({
    entryId: 'microsoft.sharepoint-import',
    cardId: 'microsoft',
    name: 'SharePoint and OneDrive',
    // one file comes from one of them: "Pick a SharePoint or OneDrive diagram to bring in."
    pickName: 'SharePoint or OneDrive',
    connectName: 'Microsoft',
    say: MICROSOFT_SAY,
    label: 'From SharePoint or OneDrive',
    pick: 'microsoft.browse',
    run: 'microsoft.importFile',
    shape: MICROSOFT_PICK_SHAPE,
    personOnly: true,
    personOnlyReason: 'SharePoint and OneDrive files are read only by you, in Slatebox',
    // its own sign-in (Microsoft's page, back to this chat), not an Integrations card's
    ownConnect: true,
    connectNote: 'Microsoft asks to let Slatebox read files you can open. Slatebox reads only the file you pick, and anyone who can see the slate sees what is drawn.',
    ...(connect && { connect }),
  })
}

/**
 * What the chat says for an import this server has not turned on: SharePoint and OneDrive while
 * settings.connectors.microsoftImport.enabled is off. → [{ name, say, reply, actionId }]
 */
export function chatImportUnavailable({ microsoftOn = false } = {}) {
  if (microsoftOn) return Object.freeze([])
  return Object.freeze([Object.freeze({ name: 'SharePoint and OneDrive', say: MICROSOFT_SAY, reply: MICROSOFT_CHAT_OFF, actionId: 'microsoft.status' })])
}

/**
 * connects: a pick's own sign-in in this browser ({ 'miro.boards': connectMiro }). microsoft: { connect } where
 * SharePoint and OneDrive are switched on (null or missing: off, so the chat has no such source).
 */
export function chatImportSources(cards = [...GALLERY, ...NATIVE_CARDS], { connects = {}, microsoft = null } = {}) {
  const fromCards = entriesFor(cards, 'import.from')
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
    }))
  return Object.freeze(microsoft ? [...fromCards, microsoftChatSource(microsoft)] : fromCards)
}
