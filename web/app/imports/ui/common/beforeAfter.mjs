// Which of the two the canvas shows while a change waits for Keep: the slate as it would be ('after'), or as it is ('before').
// The switch (components/BeforeAfter.jsx) says it, the preview on the canvas (components/useConversationPreview.js) hears it.
export const LOOK = 'slatebox:look'
export const lookAt = (at) => { window.dispatchEvent(new window.CustomEvent(LOOK, { detail: { at } })) }
/** Whether a draft changes what is there, so that there is a before to look at. */
export const hasBefore = (draft) => Boolean(draft?.canvas?.background || draft?.canvas?.changed?.length || draft?.canvas?.gone?.length || draft?.canvas?.lines?.length)
/** The card's lists without what its lines (draft.what, api/common/what-changed.mjs) say already: → { labels, changes }. */
export function besideWhat({ labels = [], changes = [], what } = {}) {
  if (!what?.length) return { labels, changes }
  const whole = changes.length === 1 && [changes[0].before, changes[0].after].every((text) => String(text ?? '').trim().length <= 60)
  return { labels: labels.filter((label) => !/^(?:Moves or restyles|Changes) \d+ /.test(label)), changes: whole ? [] : changes }
}
