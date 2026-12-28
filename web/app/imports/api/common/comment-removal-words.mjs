// What is asked before another person's comment is removed: the drawer (ui/components/comment-rights.mjs) and Ask Slatebox
// (chat-intents/facilitation-run.mjs) ask the same.

// a long name is stored cut ("Quinn Quie..."): the first name then
const shownName = (author) => {
  const name = String(author ?? '').trim()
  return name.endsWith('...') ? name.split(/\s+/)[0].replace(/\.+$/, '') : name
}

/** → { title, message } for a comment whose author is shown as this. */
export function removalWords(author) {
  const name = shownName(author)
  return { title: name ? `Remove ${name}'s comment?` : 'Remove this comment?', message: "This can't be undone." }
}

/** Whether the words name this author: the whole name as shown, or the first name alone. */
export function namesAuthor(words, author) {
  const want = String(words ?? '').trim().toLowerCase()
  const name = shownName(author).toLowerCase()
  return Boolean(want && name) && (want === name || want === name.split(/\s+/)[0])
}
