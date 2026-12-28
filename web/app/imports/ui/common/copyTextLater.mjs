// Copy text that is still being made (a drawing) from inside a click. A browser takes a clipboard write only
// while the click lasts, so the write starts at once and is handed the text as a promise; a browser without
// that (no ClipboardItem, or one that takes no promise) is given the text when it is ready.
export async function copyTextLater(making, { clipboard = globalThis.navigator?.clipboard, Item = globalThis.ClipboardItem } = {}) {
  const text = Promise.resolve(making)
  if (clipboard?.write && Item) {
    try {
      await clipboard.write([new Item({ 'text/plain': text.then((words) => new Blob([words], { type: 'text/plain' })) })])
      return
    } catch {
      // the text itself failing is thrown below; anything else gets the plain way
    }
  }
  const words = await text
  if (!clipboard?.writeText) throw new Error('This browser does not allow copying here.')
  await clipboard.writeText(words)
}
