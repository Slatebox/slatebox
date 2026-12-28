// What a change does to what is there already, in one or two plain lines for its card, beside Keep: read from the slate before
// and after, never from what the agent says it did. Only what was there counts: what is added is listed by the card itself.
// Pure.
import { swapWill, thingLabel, titleOf } from './design/swap.mjs'
import { colourName, toHex } from './note-style.mjs'
import { edgeSeen, groundSeen, partNames, shapeWord } from './part-names.mjs'

const wordsOf = (o) => String(o?.text ?? '').replace(/\s+/g, ' ').trim()
// (its own last period goes: the line around it has one)
const cut = (text, most = 60) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text.replace(/([^.])\.$/, '$1'))
const json = JSON.stringify
const at = (o) => [o.x ?? o.xPos, o.y ?? o.yPos].map((n) => Math.round(Number(n) || 0))
const size = (o) => [o.width, o.height].map((n) => Math.round(Number(n) || 0))
const some = (keys, a, b) => keys.some((key) => json(a[key] ?? null) !== json(b[key] ?? null))
const pictureOf = (o) => o.artwork?.svg ?? o.svgContent ?? o.image ?? null

/** A note by what it is called or says: the title, the border, “Doors at 7”, the drawing. names: partNames of the slate. */
function named(o, names) {
  const part = names.get(o.id)
  if (part) return `the ${part}`
  const words = wordsOf(o)
  if (words) return `“${cut(words, 36)}”`
  if (o.artwork) return `the ${thingLabel(titleOf(o)).replace(/^./, (c) => c.toLowerCase())}`
  if (pictureOf(o)) return 'the picture'
  return 'a note'
}
const Cap = (text) => text.replace(/^\p{L}/u, (c) => c.toUpperCase())
const a = (word) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`
const plural = (word) => (/(?:ss|sh|ch|x|z)$/.test(word) ? `${word}es` : `${word}s`)

/** A color as people say it: gold, dark green, cream. */
export function colorSaid(value) {
  const hex = toHex(value)
  if (!hex) return null
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), top = Math.max(r, g, b), low = Math.min(r, g, b), light = (top + low) / 2
  const hue = top === low ? 0 : ((top === r ? (g - b) / (top - low) : top === g ? (b - r) / (top - low) + 2 : (r - g) / (top - low) + 4) * 60 + 360) % 360
  const strong = top === low ? 0 : (top - low) / (1 - Math.abs(2 * light - 1))
  if (hue >= 36 && hue <= 54 && strong >= 0.4 && light >= 0.3 && light <= 0.6) return 'gold'
  if (hue >= 28 && hue <= 65 && light >= 0.88 && light < 0.985 && top - low > 0.02) return 'cream'
  if (hue >= 12 && hue < 40 && light >= 0.12 && light < 0.38 && strong >= 0.25) return 'brown'
  return colourName(hex).toLowerCase()
}
const changed = (key, was, now) => json(was[key] ?? null) !== json(now[key] ?? null)

/** What is another way about one note, each as [one of it, several of them]: “is gold now”, “are gold now”. Only what is really so. */
function clauses(was, now, names) {
  const out = [], part = names.get(was.id) ?? '', bare = !groundSeen(now) && !edgeSeen(now)
  const is = (what) => out.push([`is ${what}`, `are ${what}`]), has = (what) => out.push([`has ${what}`, `have ${what}`])
  const shape = shapeWord(now)
  if (some(['shape', 'vectorPath', 'shapeHint'], was, now) && shape !== shapeWord(was)) shape ? out.push([`is ${a(shape)} now`, `are ${plural(shape)} now`]) : has('another shape')
  const frame = part === 'border'
  if (frame && some(['borderColor', 'backgroundColor', 'gradient'], was, now)) is(`${colorSaid(changed('borderColor', was, now) && edgeSeen(now) ? now.borderColor : now.backgroundColor) ?? 'another color'} now`)
  else {
    if (changed('gradient', was, now) && now.gradient) has('a color gradient now')
    else if (some(['backgroundColor', 'backgroundOpacity', 'gradient'], was, now) && (groundSeen(was) || groundSeen(now))) groundSeen(now) ? changed('backgroundColor', was, now) || !groundSeen(was) || changed('gradient', was, now) ? is(`${colorSaid(now.backgroundColor) ?? 'another color'} now`) : is('more or less see-through now') : has('no color behind it now')
    if (edgeSeen(was) !== edgeSeen(now)) edgeSeen(now) ? has(`a ${[colorSaid(now.borderColor), 'border'].filter(Boolean).join(' ')} now`.replace(/^a (?=[aeiou])/, 'an ')) : has('no border now')
    else if (edgeSeen(now) && changed('borderColor', was, now)) has(`a ${colorSaid(now.borderColor) ?? 'different'} border now`.replace(/^a (?=[aeiou])/, 'an '))
  }
  if (edgeSeen(was) && edgeSeen(now) && changed('borderWidth', was, now)) { const how = Number(now.borderWidth) > Number(was.borderWidth) ? 'thicker' : 'thinner'; frame ? is(how) : has(`a ${how} border`) }
  if (json(was.artwork?.tokens ?? null) !== json(now.artwork?.tokens ?? null)) out.push(['has other colors now', 'have other colors now'])
  if (wordsOf(now)) {
    const words = bare || part === 'title'
    if (changed('foregroundColor', was, now)) { const color = colorSaid(now.foregroundColor); words ? is(`${color ?? 'another color'} now`) : has(`${color ?? 'other'} ${color ? 'words now' : 'colors in its words'}`) }
    if (changed('fontSize', was, now)) { const how = Number(now.fontSize) > Number(was.fontSize) ? 'bigger' : 'smaller'; words ? is(how) : has(`${how} words`) }
    if (changed('fontFamily', was, now)) is('in another typeface')
    if (changed('fontWeight', was, now)) { const heavy = (o) => (o.fontWeight === 'bold' ? 700 : Number(o.fontWeight) || 400); if (heavy(was) !== heavy(now)) is(heavy(now) > heavy(was) ? (heavy(now) >= 600 ? 'bold now' : 'a little bolder') : 'less bold') }
    if (changed('fontStyle', was, now)) is(now.fontStyle === 'italic' ? 'in italics now' : 'no longer in italics')
    if (changed('textXAlign', was, now)) is({ middle: 'centered now', center: 'centered now', start: 'on the left now', left: 'on the left now', end: 'on the right now', right: 'on the right now' }[now.textXAlign] ?? 'lined up another way')
    if (some(['textYAlign', 'textCase', 'letterSpacing', 'lineHeight', 'underline'], was, now)) has('its words set another way')
  }
  const [w, h] = size(was), [w2, h2] = size(now)
  // (words set larger take a larger box: that is said once)
  if ((w !== w2 || h !== h2) && !out.some(([one]) => /bigger|smaller/.test(one))) is(w2 * h2 === w * h ? 'another size' : w2 * h2 > w * h ? 'larger' : 'smaller')
  if (json(at(was)) !== json(at(now)) && !out.length) out.push(['moves', 'move'])
  if (!out.length) out.push(['looks a little different', 'look a little different'])
  return out.slice(0, 3)
}
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] ?? '')
/** “is gold now and is a cloud now” is said as “is gold and a cloud now”. */
function together(list) {
  const now = list.some((one) => / now$/.test(one)), parts = list.map((one) => one.replace(/ now$/, '')), verb = /^(\S+) /.exec(parts[0])?.[1]
  return `${and(parts.map((one, i) => (i && verb && one.startsWith(`${verb} `) ? one.slice(verb.length + 1) : one)))}${now ? ' now' : ''}`
}

function reworded(was, now, names) {
  const before = wordsOf(was), after = wordsOf(now), it = names.get(was.id)
  if (!before) return `A note without words says “${cut(after)}” now.`
  if (!after) return `The words “${cut(before)}” are taken out.`
  return `${it ? `The ${it}` : 'It'} says “${cut(after)}” instead of “${cut(before)}”.`
}

/** The notes that were there and are another way after, or gone: [{ was, now or null }]. */
export function changedNotes(before, after) {
  const next = new Map((after ?? []).map((node) => [node?.options?.id, node?.options]))
  return (before ?? []).map((node) => node?.options).filter((o) => o?.id && !o.isComment).map((was) => ({ was, now: next.get(was.id) ?? null }))
    .filter(({ was, now }) => !now || json(was) !== json(now))
}

/** → [] when nothing that was there changes; one line, or two. before, after: the slate's notes. */
export function whatChanged(before, after) {
  const all = changedNotes(before, after)
  if (!all.length) return []
  const names = partNames((before ?? []).map((node) => node?.options))
  const words = all.filter(({ was, now }) => now && wordsOf(was) !== wordsOf(now)), drawn = all.filter(({ was, now }) => now && !words.some((one) => one.was === was) && pictureOf(was) !== pictureOf(now))
  const gone = all.filter(({ now }) => !now), other = all.filter((one) => one.now && !words.includes(one) && !drawn.includes(one))
  const lines = [] // [how many notes a line is about, the line]
  if (words.length) lines.push([words.length, words.length === 1 ? reworded(words[0].was, words[0].now, names) : `${words.length} notes say something else.`])
  if (drawn.length) lines.push([drawn.length, drawn.length === 1 ? swapWill(titleOf(drawn[0].was), titleOf(drawn[0].now)) : `${drawn.length} drawings are drawn another way.`])
  if (gone.length) lines.push([gone.length, gone.length === 1 ? `${Cap(named(gone[0].was, names))} is taken out.` : `${gone.length} notes are taken out.`])
  // those that change alike are said together, by name where there is one of them or two; what stands out on a slate comes first
  const groups = new Map()
  for (const { was, now } of other) { const said = clauses(was, now, names), key = json(said); groups.set(key, { said, notes: [...(groups.get(key)?.notes ?? []), was] }) }
  const first = ({ notes }) => Math.min(...notes.map((o) => (names.has(o.id) ? 0 : 1)))
  const said = [...groups.values()].sort((x, y) => first(x) - first(y)).map(({ said: list, notes }) => ({ count: notes.length,
    text: `${notes.length === 1 ? named(notes[0], names) : notes.length === 2 ? and(notes.map((o) => named(o, names))) : `${notes.length} notes`} ${together(list.map((one) => one[notes.length === 1 ? 0 : 1]))}` }))
  if (said.length && said.length <= 2) lines.push([other.length, `${Cap(and(said.map(({ text }) => text)))}.`])
  else lines.push(...said.map(({ count, text }) => [count, `${Cap(text)}.`]))
  if (lines.length < 3) return lines.map(([, line]) => line)
  const rest = all.length - lines[0][0]
  return [lines[0][1], `${rest} other notes change too.`]
}

/** The background a slate shows, as it is stored (containerStyle), or null when it is the plain one. */
const ground = (slate) => slate?.options?.containerStyle ?? null
/** Whether the slate's background is another one after. */
export const groundChanged = (before, after) => groundLook(before) !== groundLook(after)
const groundLook = (slate) => {
  const cs = ground(slate) ?? {}, blends = Boolean(cs.backgroundColorAsGradient)
  return json([toHex(cs.backgroundColor) ?? cs.backgroundColor ?? '#ffffff', blends && [cs.backgroundGradientType ?? 'linear', cs.backgroundGradientStops ?? cs.backgroundGradientColors ?? [], cs.backgroundGradientAngle ?? cs.backgroundGradientStrategy ?? null],
    cs.backgroundImage ? [cs.backgroundImage, cs.backgroundSize ?? 'cover', cs.backgroundDim ?? 0] : null, cs.backgroundGlows ?? null, cs.backgroundGrain ?? null])
}
/** What a change does to the slate itself: its background, its name, the rest of its settings. before, after: { options }. */
export function slateChanged(before, after) {
  const was = before?.options ?? {}, now = after?.options ?? {}, out = []
  if (groundChanged(before, after)) {
    const cs = ground(after) ?? {}, color = colorSaid(cs.backgroundColor)
    out.push(cs.backgroundColorAsGradient ? 'The background has a color gradient now.' : cs.backgroundImage ? 'The background is a picture now.' : `The background is ${color && color !== colorSaid(ground(before)?.backgroundColor ?? '#ffffff') ? color : 'another color'} now.`)
  }
  if ((was.name ?? '') !== (now.name ?? '')) out.push(`The slate is called “${cut(String(now.name ?? ''))}” now.`)
  if (Boolean(was.viewPort?.showGrid) !== Boolean(now.viewPort?.showGrid)) out.push(now.viewPort?.showGrid ? 'The grid shows now.' : 'The grid is out of sight now.')
  if ((was.defaultLineColor ?? '') !== (now.defaultLineColor ?? '')) out.push(`New lines are ${colorSaid(now.defaultLineColor) ?? 'another color'} now.`)
  if (!out.length && ['description', 'mindMapMode', 'autoResizeNodesBasedOnText'].some((key) => changed(key, was, now))) out.push('The slate’s settings change.')
  return out
}
const lineSaid = (line) => String(line?.label ?? '').replace(/\s+/g, ' ').trim()
/** Whether two lines look and read alike. (A plan writes the line's own note into it, and nothing more, where it was not said.) */
export const sameLine = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) => key === 'parentId' || (key === 'label' && !lineSaid(a) && !lineSaid(b)) || json(a[key] ?? null) === json(b[key] ?? null))
/** The lines that were there: [{ from, to: what their notes say, was, now, or null when it goes though its notes stay }]. before, after: the slate's notes. */
function linesOf(before, after) {
  const next = new Map((after ?? []).map((node) => [node?.options?.id, node])), old = new Map((before ?? []).map((node) => [node?.options?.id, node.options]))
  return (before ?? []).flatMap((node) => {
    const id = node?.options?.id, later = next.get(id)?.relationships?.associations ?? []
    if (!next.has(id)) return []
    return (node.relationships?.associations ?? []).filter(({ childId }) => next.has(childId))
      .map((was) => ({ from: wordsOf(node.options), to: wordsOf(old.get(was.childId)), id: was.id ?? `${id} ${was.childId}`, was, now: later.find((one) => (was.id == null ? one.childId === was.childId : one.id === was.id)) ?? null }))
  })
}
/** The words that change on lines, each as it was and as it will be, for the card's list: [{ id, on: “api → db”, before, after }]. */
export const lineWords = (before, after) => linesOf(before, after).filter(({ was, now }) => now && lineSaid(was) !== lineSaid(now))
  .map(({ id, from, to, was, now }) => ({ id, on: from && to ? `${cut(from, 24)} → ${cut(to, 24)}` : '', before: lineSaid(was), after: lineSaid(now) }))
/** What happens to the lines that were there, in one line; '' when nothing does. */
export function linesChanged(before, after) {
  const all = linesOf(before, after), words = all.filter(({ was, now }) => now && lineSaid(was) !== lineSaid(now)), gone = all.filter(({ now }) => !now)
  const look = all.filter((one) => one.now && !words.includes(one) && !sameLine(one.was, one.now)), touched = [...words, ...gone, ...look]
  if (!touched.length) return ''
  const word = touched.every(({ was, now }) => (now ?? was).showChildArrow || (now ?? was).showParentArrow) ? 'arrow' : 'line'
  const which = (list) => (list.length > 1 ? `${list.length} ${word}s` : list[0].from && list[0].to ? `the ${word} from “${cut(list[0].from, 24)}” to “${cut(list[0].to, 24)}”` : `one ${word}`)
  const [one] = words, bare = words.length > 0 && words.every(({ now }) => !lineSaid(now))
  const said = [words.length && (words.length === 1 && !bare ? `${which(words)} says “${cut(lineSaid(one.now), 40)}” now` : bare ? `the words come off ${which(words)}` : `the words on ${which(words)} change`),
    gone.length && `${which(gone)} ${gone.length === 1 ? 'is' : 'are'} taken out`, look.length && `${which(look)} ${look.length === 1 ? 'looks' : 'look'} different`].filter(Boolean)
  return `${Cap(and(said))}.`
}
/** All of it: the slate's own changes and what happens to its notes, three lines at most, and one for its lines. before, after: whole slates. */
export const allChanged = (before, after) => [...[...slateChanged(before, after), ...whatChanged(before?.nodes, after?.nodes)].slice(0, 3), linesChanged(before?.nodes, after?.nodes)].filter(Boolean)
