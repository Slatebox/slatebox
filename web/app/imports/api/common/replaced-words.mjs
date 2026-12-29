// Words of a person's that a teammate's save went over, as the Versions panel offers them (ui/components/slate/ReplacedWords.jsx;
// kept by server/slate-versions/core.mjs keepFor). MIT, no Meteor.

/** Words shortened to read in a list; Copy and Put back take all of them. */
export const shortWords = (text, most = 280) => { const said = String(text ?? '').replace(/\s+/g, ' ').trim(); return said.length > most ? `${said.slice(0, most - 1)}…` : said }

/**
 * The note these words (`{ id, text }`) go back into, as offlineCanvas.js putWordsBack takes it: just the words where the note is on the
 * slate, the note as it was with them where it is gone (`version`: the slate as it was), or null where nothing knows it any more.
 */
export function noteWith({ id, text }, onSlate, version) {
  if (onSlate) return { options: { id, text }, relationships: { associations: [] } }
  const was = (version?.nodes ?? []).find((note) => note?.options?.id === id)
  return was ? { ...was, options: { ...was.options, text } } : null
}

export const REPLACED_WORDS = Object.freeze({
  title: 'Your words that were replaced',
  about: 'A teammate wrote in the same note before they had seen these, or put an earlier version back. They are kept for three days, and only you see them here.',
  newest: 'These are the newest 20.',
  notNow: 'They can\'t be put back just now. Copy them instead.',
  back: 'Your words are back in the note. Undo takes them out again.',
  gone: 'That note is no longer on the slate. Copy your words instead.',
  notRead: 'These words could not be read just now. Try again, or copy them.',
  copied: 'Copied',
  notCopied: 'Your browser did not let Slatebox copy. Select the words and copy them.',
  ask: 'Put the whole slate back as it was then? Everything changed since goes back too, also what others did. The slate as it is now is kept in Versions, so you can undo this.',
})
