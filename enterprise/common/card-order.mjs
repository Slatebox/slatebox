// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The order an invited agent's changes are listed in, on the server and on its chip: one still to decide
// (waiting, failed, or not sure it was made) or being made is never pushed out of sight by newer ones that
// are done, since for a change that can spend money the chip is the only place it is.
export const UNDECIDED = Object.freeze(['waiting', 'failed', 'unclear', 'running'])
export const isUndecided = (card) => UNDECIDED.includes(card?.state)

/** cards newest first → those to decide, then the others, up to max; every one to decide, however many. */
export function openFirst(cards, max) {
  const open = cards.filter(isUndecided)
  return [...open, ...cards.filter((card) => !isUndecided(card)).slice(0, Math.max(0, max - open.length))]
}
