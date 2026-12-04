// Ask Slatebox's import cards (conversational parity U2; U1's registry is index.jsx): the card a matched intent (imports/api/common/
// chat-intents) answers with, by name, one line each. Every card is prop-driven: { call, shareId, onDone,
// ... }, call being the registry action call (Meteor.callAsync in the app).
import PickerCard from './PickerCard.jsx'
import FileImportCard from './FileImportCard.jsx'
import GoogleImportCard from './GoogleImportCard.jsx'

export const CHAT_CARDS = {
  picker: PickerCard,
  file: FileImportCard,
  google: GoogleImportCard,
}

/** The card registered under a name, or null. */
export const chatCard = (name) => (typeof name === 'string' && Object.hasOwn(CHAT_CARDS, name) ? CHAT_CARDS[name] : null)
