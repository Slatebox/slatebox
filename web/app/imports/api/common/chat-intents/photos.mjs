// The person's own photos, asked for in Ask Slatebox: "add my photos", "upload a photo", "let guests add photos", "make a
// link for photos". The first answers with a button that opens the picker (the same as the canvas's Photos button); the
// second with the slate's photo link (photoLinks.*). Only a plain request and nothing else in the sentence: a photo to be
// found is pictures.mjs, and anything to be done with a photo stays the agent's. Each only where its tools are turned on
// (common/photos/flag.mjs). Pure: no Meteor, no React.
import { designHere, photoLinksHere } from '../photos/flag.mjs'

const ASK = String.raw`(?:please\s+|(?:can|could|would)\s+(?:you|i|we)\s+(?:please\s+)?|i\s+(?:want|need|would\s+like|'d\s+like)\s+to\s+|how\s+(?:do|can)\s+i\s+|let\s+me\s+)?`
const PHOTO = String.raw`(?:photos?|pictures?|images?|pics?)`
const HERE = String.raw`(?:\s+(?:to|on|onto|for)\s+(?:this|the|my|our)\s+(?:slate|board|canvas))?(?:\s+please)?`
const PEOPLE = String.raw`(?:people|guests|others|everyone|everybody|anyone|anybody|friends|family|the\s+team|my\s+(?:guests|friends|family|team)|our\s+(?:guests|friends|family|team))`

const OWN = new RegExp(String.raw`^${ASK}(?:(?:add|use|insert|put\s+in)\s+(?:my|our|some\s+of\s+my|one\s+of\s+my)(?:\s+own)?\s+${PHOTO}|upload\s+(?:(?:a|an|my|our|some|a\s+few)\s+)?(?:own\s+)?${PHOTO})(?:\s+from\s+my\s+(?:phone|computer|camera|library))?${HERE}$`, 'i')
const LINK = new RegExp(String.raw`^${ASK}(?:(?:let|have|invite|ask)\s+${PEOPLE}\s+(?:to\s+)?(?:add|upload|send|share)\s+(?:(?:their|some|in)\s+)?(?:own\s+)?${PHOTO}|(?:collect|gather)\s+${PHOTO}\s+from\s+${PEOPLE}|(?:make|create|get|give\s+me|show\s+me|open)\s+(?:a|the|my)\s+(?:photo\s+link|link\s+(?:for|to\s+(?:add|collect|upload))\s+${PHOTO}))${HERE}$`, 'i')

const plain = (text) => String(text ?? '').trim().replace(/\s*[.?!]+$/, '').replace(/\u2019/g, "'")
export const matchOwnPhotos = (text) => OWN.test(plain(text))
export const matchPhotoLink = (text) => LINK.test(plain(text))

export const PHOTO_ROWS = Object.freeze([
  {
    intent: 'photos.add',
    match: (text, ctx) => (ctx?.shareId !== null && designHere() && matchOwnPhotos(text) ? { args: {} } : null),
    actionId: 'slates.addPhoto',
    card: 'photos',
    mcpTool: null,
    personOnly: true,
    personOnlyReason: 'The photos are on the person\'s own phone or computer, so the person picks them. An agent that has a photo calls slates.addPhoto with it.',
    guestReason: 'Save your work first: adding photos needs an account.',
    reply: () => 'Choose your photos and they land on the slate, laid out in rows.',
  },
  {
    intent: 'photos.link',
    match: (text, ctx) => (ctx?.shareId !== null && photoLinksHere() && matchPhotoLink(text) ? { args: {} } : null),
    actionId: 'photoLinks.start',
    card: 'photos',
    mcpTool: null,
    personOnly: true,
    personOnlyReason: 'The person presses Make a link, then sends it to the people they choose. An agent calls photoLinks.start and hands them the link.',
    guestReason: 'Save your work first: a photo link needs an account.',
    reply: () => 'Photos people add by link wait here until you put them on the slate.',
  },
])
