// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What an invited agent's change outside Slatebox is called in a list (its chip's), from its card as the server sends it
// (server/outside.mjs publicCard). The words of the card's note on the slate (cardText).
const WORDS = { waiting: 'Waiting', running: 'Sending', done: 'Done', failed: 'Failed', unclear: 'Not sure it was made', declined: 'Declined' }

/** Started and still being made is not done, and neither is a change Slatebox stopped waiting for. */
export function changeWords(card) {
  if (card.following) return `Making it in ${card.system || 'the service'}...`
  return card.stopped ? 'Stopped waiting' : WORDS[card.state] || card.state
}
