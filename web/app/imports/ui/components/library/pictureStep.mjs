// Which one step a presentation is shown by when it is not playing, and what of its slate that step shows. Its slate holds
// the words of every step at once, so a picture of the whole slate is a heap of words (gallery cards, My library, the
// review queue: all LibraryStill). Drawn from the presentation's own data, so a self-hosted server has it too. The same
// rule as slatebox.com's gallery (slatebox-home assets/library/step.js).

/** Its steps as the player has them: what each frames (box), hides, and brings of its own. */
export const stepsOf = content => [content?.deck?.deck?.steps, content?.deck?.viewpoints].find(list => Array.isArray(list) && list.length) || []

/** What each step is about, in a few plain words: its heading, its name, or the beginning of what is said there. */
export const stepTitles = content => stepsOf(content).map(step => {
  const words = [step.kicker, step.name, String(step.narrative ?? '').trim().split('\n')[0]].map(one => String(one ?? '').replace(/\s+/g, ' ').trim()).find(Boolean) || ''
  return words.length > 120 ? `${words.slice(0, words.lastIndexOf(' ', 118) > 0 ? words.lastIndexOf(' ', 118) : 118)}…` : words
}).filter(Boolean)

// Multiple steps can have the same heading. Moving a different step should
// leave the original list items in place for a screen reader.
export function stepOutline(content) {
  const seen = new Map()
  return stepTitles(content).map(heading => {
    const occurrence = (seen.get(heading) || 0) + 1
    seen.set(heading, occurrence)
    return { key: `${occurrence}:${heading}`, heading }
  })
}

const optionsOf = content => (content?.slate?.nodes || []).map(node => node?.options || {}).filter(o => o.id != null)
const numbers = o => ({x: Number(o.xPos) || 0, y: Number(o.yPos) || 0, width: Number(o.width) || 0, height: Number(o.height) || 0})
const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** A step's box on the slate: its own, or the one around its notes (its "…-frame" note, the page it is drawn on, first). */
export function stepBox(content, index) {
  const step = stepsOf(content)[index]
  if (!step) return null
  if (step.box?.width > 0 && step.box?.height > 0) return {...step.box}
  const ids = new Set((step.nodeIds || []).map(String)), notes = optionsOf(content).filter(o => ids.has(String(o.id))), page = notes.find(o => /-frame$/.test(o.id))
  const boxes = (page ? [page] : notes).map(numbers).filter(box => box.width > 0 && box.height > 0)
  if (!boxes.length) return null
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return {x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y}
}

/** The notes of a step: those it lights and those made for it, never one it hides; of a step that lights all, what is in its box. */
export function stepNotes(content, index) {
  const step = stepsOf(content)[index], box = stepBox(content, index), ids = list => new Set((Array.isArray(list) ? list : []).map(String))
  if (!box) return []
  const hidden = ids(step.hide), lit = Array.isArray(step.lit) ? ids([...step.lit, ...(step.own || [])]) : step.lit === 'all' ? null : ids(step.nodeIds)
  return optionsOf(content).filter(o => !hidden.has(String(o.id)) && (lit ? lit.has(String(o.id)) : meets(numbers(o), box)))
}

/**
 * The rule: the first step after the title that holds both a drawing and words, ten notes or more and few enough to read
 * failing that, the first with any drawing (three shapes, or a picture) beside its words. Never the closing step.
 */
export function pictureStep(content) {
  const steps = stepsOf(content), middle = steps.map((step, index) => index).slice(1, steps.length > 2 ? -1 : undefined).filter(index => steps[index].layout !== 'title')
  const held = middle.map(index => { const notes = stepNotes(content, index), words = notes.filter(o => String(o.text || '').trim()).length; return {index, all: notes.length, words, drawn: notes.some(o => o.image) ? 3 : notes.length - words}; }).filter(one => one.words && one.all <= 60)
  return (held.find(one => one.all >= 10) || held.find(one => one.drawn >= 3) || held[0] || {index: middle[0] ?? 0}).index
}

/** What a picture of the step frames: its own notes; a step that lights all, its box. */
export function stepFrame(content, index = pictureStep(content)) {
  const box = stepBox(content, index), boxes = stepsOf(content)[index]?.lit === 'all' ? [] : stepNotes(content, index).map(numbers).filter(each => each.width > 0 && each.height > 0)
  if (!boxes.length) return box
  const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y))
  return {x, y, width: Math.max(...boxes.map(b => b.x + b.width)) - x, height: Math.max(...boxes.map(b => b.y + b.height)) - y}
}

/** That frame with a little ground around it, in proportion, so nothing that reaches past its note's box is cut at the edge. */
export function pictureFrame(content, index = pictureStep(content)) {
  const frame = stepFrame(content, index), room = frame && Math.max(frame.width, frame.height) * .04
  return frame && {x: frame.x - room, y: frame.y - room, width: frame.width + 2 * room, height: frame.height + 2 * room}
}

/** The slate of one step: its notes and the lines between them, on the presentation's own ground. */
export function stepSlate(content, index = pictureStep(content)) {
  const keep = new Set(stepNotes(content, index).map(o => String(o.id)))
  return {...content.slate, nodes: (content.slate.nodes || []).filter(node => keep.has(String(node?.options?.id)))}
}

/** What a presentation's picture draws: one step's slate and what of it to frame. Null for anything else, or with no steps. */
export function stepPicture(content) {
  if (content?.kind !== 'presentation' || !content.slate || !stepsOf(content).length) return null
  const index = pictureStep(content), slate = stepSlate(content, index), frame = pictureFrame(content, index)
  return slate.nodes.length && frame ? { index, slate, frame } : null
}

/**
 * The step a presentation's page opens on when its slate is no picture of its own: words of other steps lie over the first
 * step (a presentation played on one spot). { slate, ids }, or null: its first step stands clear, so the page shows the
 * whole slate, opened there (previewFrame.mjs firstStepNotes).
 */
export function openingStep(content) {
  const picture = stepPicture(content), first = picture && stepFrame(content, 0)
  // one that starts on an overview is laid out to be seen whole
  if (!first || stepsOf(content)[0].layout === 'overview' || stepsOf(content)[0].move === 'overview') return null
  const own = new Set(stepNotes(content, 0).map(o => String(o.id)))
  if (!optionsOf(content).some(o => !own.has(String(o.id)) && String(o.text || '').trim() && meets(numbers(o), first))) return null
  return { slate: picture.slate, ids: picture.slate.nodes.map(node => String(node.options.id)) }
}
