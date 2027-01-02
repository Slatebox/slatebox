// A diagram pasted as text where words are expected ("What should we make?", Ask Slatebox): which part of it is the diagram and
// which are the person's own words. The diagram goes to its importer (exact, at once, no agent asked); the words go to the agent
// afterwards, about the drawing that stands. Typed steps ("Sign up -> Verify") are no diagram text and are drawn as they are.
// Pure and light: it only finds the diagram; its importer reads it (mermaid/parse.mjs, server/diagram-import).

const DIRECTED = /^\s*(?:flowchart(?:-elk)?|graph)\s+(?:TB|TD|BT|RL|LR)\s*(?:;.*)?$/
// (a drawing's name alone on a line may be anybody's word: only with what follows it is it Mermaid's)
const BARE = /^\s*(?:flowchart|graph)\s*;?$/
const EXACT = /^\s*(?:sequenceDiagram|classDiagram(?:-v2)?|stateDiagram(?:-v2)?|erDiagram|quadrantChart|gitGraph|C4(?:Context|Container|Component|Dynamic|Deployment)|requirementDiagram|(?:architecture|sankey|xychart|block|packet|radar|treemap)-beta)(?:\s+(?:TB|TD|BT|RL|LR|horizontal))?\s*(?::\s*;?|;)?$/
const INDENTED = /^(\s*)(?:mindmap|kanban)\s*$/
const TITLED = /^\s*(?:gantt|journey|timeline)\s*$/
const PIE = /^\s*pie(?:\s+showData)?(?:\s+title\s.*)?\s*$/
// "Make this nicer: flowchart TD": the words end where the diagram's own first line begins
const AFTER_WORDS = /^(.{0,600}?[:.!?,])\s+((?:(?:flowchart|graph)\s+(?:TB|TD|BT|RL|LR)|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|mindmap|gantt|kanban)\s*;?)$/
// a line of a flowchart, from one thing to another: a list under the word "flowchart" has brackets and dashes too
const FROM = /[\p{L}\p{N}_\])}"']/u, ARROW = /--[->]|--[ox]\s|==[=>]|-\.+-|\.->|~~~/
const links = (line) => { const from = FROM.exec(line); return Boolean(from) && ARROW.test(line.slice(from.index + from[0].length)) }
// what a drawing's own lines hold and plain words under its name do not
const MARK = /[-=~{}[\]()|"<>:;]/

const says = (line) => line.trim() !== ''
const TELLS = {
  mark: (line) => MARK.test(line), link: links, colon: (line) => /\S\s*:\s*\S/.test(line),
  titled: (line) => /^\s*(?:title|section|dateFormat|axisFormat)\s/.test(line), slice: (line) => /^\s*"[^"]*"\s*:\s*[\d.]+$/.test(line),
}
/**
 * The lines, each read once however often it is asked what follows one of them: { lines, heads (without the spaces at their end),
 * next(at): the first line of a diagram's own after that one, after(at, tell): whether any after it tells this }.
 */
function readOnce(lines) {
  const heads = lines.map((line) => line.trimEnd()), own = heads.map((line) => line !== '' && !/^\s*%%/.test(line)), last = {}
  let nexts = null
  const after = (at, tell) => {
    last[tell] ??= heads.findLastIndex((line, i) => own[i] && TELLS[tell](line))
    return last[tell] > at
  }
  const next = (at) => {
    if (!nexts) { nexts = []; for (let i = lines.length - 1, below = null; i >= 0; i -= 1) { nexts[i] = below; if (own[i]) below = heads[i] } }
    return nexts[at]
  }
  return { lines, heads, next, after }
}
/** Whether a Mermaid diagram starts at line `at`, given what stands there after the person's own words as `said`. */
function startsMermaid({ heads, next, after }, at, said = null) {
  const head = said ?? heads[at]
  if (DIRECTED.test(head) || EXACT.test(head)) return /;\s*\S/.test(head) || after(at, 'mark')
  if (BARE.test(head)) return after(at, 'link')
  const flat = INDENTED.exec(head)
  if (flat) return Boolean(next(at)) && /^\s*/.exec(next(at))[0].length > (said === null ? flat[1].length : 0)
  if (TITLED.test(head)) return after(at, 'titled') && after(at, 'colon')
  return PIE.test(head) && after(at, 'slice')
}

// Front matter (---, title: x, ---), %% comments and directives above the first line are the diagram's.
function withPrelude(lines, at) {
  let from = at
  while (from > 0 && (!says(lines[from - 1]) || /^\s*%%/.test(lines[from - 1]))) from -= 1
  if (from > 0 && lines[from - 1].trim() === '---') {
    let open = from - 2
    while (open >= 0 && lines[open].trim() !== '---') open -= 1
    if (open >= 0 && lines.slice(open + 1, from - 1).every((line) => !says(line) || /^\s*[\w-]+\s*:|^\s+\S/.test(line))) return open
  }
  while (from < at && !says(lines[from])) from += 1
  return from
}

// Words written under a diagram with no fence: a last paragraph of a sentence, never one of its own lines.
const OWN_LINE = /^\s|--|==|-\.|[[\](){}|;"]|:::|^(?:subgraph|end|style|class|classDef|click|linkStyle|direction|section|title|accTitle|accDescr|note|participant|actor|loop|alt|state)\b|^%%/
function wordsUnder(lines, from) {
  let end = lines.length
  while (end > from && !says(lines[end - 1])) end -= 1
  let cut = end
  for (let at = end; at > from + 1;) {
    let top = at
    while (top > from && says(lines[top - 1])) top -= 1
    if (top <= from + 1) break
    const part = lines.slice(top, at)
    if (part.some((line) => OWN_LINE.test(line)) || part.join(' ').trim().split(/\s+/).length < 2) break
    cut = top
    at = top
    while (at > from && !says(lines[at - 1])) at -= 1
  }
  return cut
}

/** A fence that opens in this line: { before: the words ahead of it, mark, name }, or null. None opens where a ` comes after it. */
function fenceIn(line) {
  for (let at = Math.max(0, line.lastIndexOf('`') - 2); at <= 600 && at < line.length; at += 1) {
    const mark = line.slice(at, at + 3)
    if (mark === '```' || mark === '~~~') return { before: line.slice(0, at), mark, name: /^\s*([\w-]*)/.exec(line.slice(at + 3))[1] }
  }
  return null
}
function fenced(lines) {
  for (let at = 0; at < lines.length; at += 1) {
    const open = fenceIn(lines[at])
    if (!open) continue
    let end = at + 1
    while (end < lines.length && !lines[end].trim().startsWith(open.mark)) end += 1
    const body = lines.slice(at + 1, end), first = body.findIndex(says)
    // a fence with no name holds a diagram when it opens as one
    const read = open.name ? null : readOnce(body), head = read ? body.findIndex((_, k) => startsMermaid(read, k)) : -1
    if (first >= 0 && (/^mermaid$/i.test(open.name) || (head >= 0 && withPrelude(body, head) === first))) {
      const after = (lines[end] ?? '').trim().slice(3)
      return { source: body.join('\n'), above: [...lines.slice(0, at), open.before], below: [after, ...lines.slice(end + 1)] }
    }
    at = end
  }
  return null
}

function bare(lines) {
  const read = readOnce(lines)
  for (let at = 0; at < lines.length; at += 1) {
    const whole = startsMermaid(read, at), along = whole ? null : AFTER_WORDS.exec(read.heads[at])
    if (!whole && !(along && startsMermaid(read, at, along[2]))) continue
    const from = along ? at : withPrelude(lines, at), end = wordsUnder(lines, at)
    const source = along ? [along[2], ...lines.slice(at + 1, end)] : lines.slice(from, end)
    return { source: source.join('\n'), above: [...lines.slice(0, from), along?.[1] ?? ''], below: lines.slice(end) }
  }
  return null
}

const FILES = [
  // a draw.io diagram copied as XML
  { fileName: 'pasted.drawio', called: 'draw.io', open: /(?:<\?xml[^>]{0,200}\?>\s*)?<(mxfile|mxGraphModel)\b/, close: (tag) => `</${tag}>` },
  { fileName: 'pasted.puml', called: 'PlantUML', open: /^[ \t]*@start(\w+)/m, close: (name) => `@end${name}` },
]
function asFile(text) {
  for (const { fileName, called, open, close } of FILES) {
    const at = open.exec(text)
    if (!at) continue
    const mark = close(at[1]), last = text.lastIndexOf(mark), end = last > at.index ? last + mark.length : text.length
    return { kind: 'file', fileName, called, source: text.slice(at.index, end).trim(), above: [text.slice(0, at.index)], below: [text.slice(end)] }
  }
  // Excalidraw's file and what its Copy puts on the clipboard; tldraw's file
  const from = text.indexOf('{'), to = text.lastIndexOf('}')
  if (from < 0 || to < from) return null
  const source = text.slice(from, to + 1), head = source.slice(0, 400)
  const called = /"type"\s*:\s*"excalidraw(?:\/clipboard)?"/.test(head) ? 'Excalidraw' : /"tldrawFileFormatVersion"/.test(head) ? 'tldraw' : null
  return called && { kind: 'file', fileName: called === 'tldraw' ? 'pasted.tldr' : 'pasted.excalidraw', called, source, above: [text.slice(0, from)], below: [text.slice(to + 1)] }
}

// What the words are once the diagram is taken out of them; a lone mark or a colon left behind says nothing.
const wordsOf = (parts) => {
  const words = parts.join('\n').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim(), said = /[:,]$/.test(words) ? words.slice(0, -1).trimEnd() : words
  return /[\p{L}\p{N}]/u.test(said) ? said : ''
}

// A line above a diagram that is written as a heading ("## Late parcels", "**Late parcels**") or says the diagram's own title again: its
// name. Any other line may be a wish ("Hide the arrows", "As a mind map") and stays with the words, which the agent has.
const HEADING = /^#{1,6} +(\S.{0,119}?)(?: +#+)?$|^\*\*([^*\n]{1,120})\*\*:?$/
const OWN_TITLE = /^[ \t]*title(?::[ \t]*|[ \t]+)(\S.{0,200})$/im
const plain = (text) => text.replace(/^["']|["']$/g, '').replace(/[\s:.]+$/, '').trim().toLowerCase()
function titleOf(line, source) {
  if (!line || line.length > 200 || /[\n?？]/.test(line)) return ''
  const heading = HEADING.exec(line)
  if (heading) return (heading[1] ?? heading[2]).replace(/^\*\*(.+)\*\*$/, '$1').replace(/[\s:]+$/, '').trim()
  const own = OWN_TITLE.exec(source)
  return own && plain(own[1]) === plain(line) ? line.replace(/[\s:]+$/, '') : ''
}

/**
 * The first diagram in a text: { kind: 'mermaid' | 'file', source, words, title?, lines, called, fileName? }, or null when it holds none.
 * words: everything beside it, whole (a second diagram too), or ''. title: the one line above it, where that is certainly a heading (titleOf).
 */
export function pastedDiagram(input) {
  if (typeof input !== 'string' || input.length < 8) return null
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const file = asFile(text)
  const lines = text.split('\n')
  const found = file ?? fenced(lines) ?? bare(lines)
  if (!found) return null
  const { above, below, ...what } = found
  const source = what.source.trimEnd(), title = titleOf(above.join('\n').trim(), what.source)
  return { kind: 'mermaid', called: 'Mermaid', ...what, source, ...(title && { title }), words: wordsOf(title ? below : [...above, ...below]), lines: source.split('\n').filter(says).length }
}

// Words that ask about the diagram and want none drawn: "What does this do?", "Why is this wrong?", "Explain this, don't draw it"
const NOT_DRAWN = /\b(?:do not|don['’]?t|no need to|without|never|not)\s+(?:\w+\s+){0,2}?(?:draw|import|drawing|importing|drawn|imported)\b/i
const ASKS = /^(?:(?:hi|hey|hello|ok|okay|so|and|but|please|slatebox)[\s,!.]+)*(?:(?:can|could|would|will) (?:you|someone|anyone) (?:please )?)?(?:what|why|how|explain|describe|summari[sz]e|review|check|compare|tell me|help me understand)\b/i
const MAKES = /\b(?:draw|make|turn|put|add|import|show|convert|create|change|redo|clean|style|colou?r|improve|fix|nicer|prettier)\b/i
// "Review process", "How we handle a late parcel": more often what the diagram is called. It is drawn, and the agent has the words with it.
// ("Check for errors", "Review" alone, "Compare the two" ask for something: they stay a question.)
const NAMES = /^(?:(?:review|check|compare)\b(?!\W*$)(?!\s+(?:for|if|whether|please|the|with|against|carefully|everything)\b)(?!.*\band (?:tell|say|suggest|explain|fix|improve)\b)(?!.*\b(?:this|that|these|those|it|below|above|me|us|my|our|diagram|flow(?:chart)?|chart)\b)|(?:what|why|how) (?:we|our|i|my|they|the team)\b)[^?？\n]*$/i
/** Whether what stands beside a diagram asks about it: the agent answers, with the whole text, and nothing is drawn first. */
export function asksAbout(words) {
  const said = String(words ?? '').trim()
  return NOT_DRAWN.test(said) || (ASKS.test(said) && !NAMES.test(said)) || (/[?？]$/.test(said) && !MAKES.test(said))
}

/** What the talk shows of a message that was a diagram: their words, and that it came with one. */
export const pastedShown = ({ title, words, lines }) => {
  const what = `Pasted diagram, ${lines.toLocaleString('en-US')} ${lines === 1 ? 'line' : 'lines'}`
  const said = [title, words].filter(Boolean).join('\n')
  return said ? `${said}\n(${what})` : what
}

/** Why it was not drawn, in one sentence that names the line it stopped at, where there is one. reason: the importer's. */
export function pastedStopped({ called }, reason = '') {
  const said = String(reason).trim(), line = /^Line ([\d,]+): (.+)$/s.exec(said)
  if (line) return `I read this ${called} up to line ${line[1]}: ${line[2]}`
  return said || `I could not read this ${called}.`
}
