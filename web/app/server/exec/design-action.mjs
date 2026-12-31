// The changes to a page of a design that the agent may ask for by name instead of writing notes: the rows of the same table a
// bar and a small sentence use (imports/api/common/design/actions.mjs). Offered in the conversation's own exec call, and only
// when a page is in view and designs are on, so everything else is sent as it always was. The agent only says which change
// and on what; the page that asked works it out and puts it on the slate, by the same call as a press. A page that was made
// from a template takes one more, which the server does (layout: design/ready/edit.mjs). Pure.
import { DESIGN_ACTIONS, runDesignAction } from '../../imports/api/common/design/actions.mjs'
import { sizeAsked } from '../../imports/api/common/design/request.mjs'
import { oneSize } from '../../imports/api/common/design/sizes-said.mjs'
import { fontNamed } from '../../imports/api/common/design/fonts/find.mjs'
import { pageFacts, pageFor, readPages } from '../../imports/api/common/design/pages.mjs'

const hex = (value) => (/^#[0-9a-f]{6}$/i.test(value ?? '') ? value.toLowerCase() : undefined)
const pick = (list) => (value) => (list.includes(value) ? value : undefined)
const text = (most) => (value) => (typeof value === 'string' && value.trim() ? value.replace(/[<>]/g, '').trim().slice(0, most) : undefined)
const number = (low, high) => (value) => (Number.isFinite(value) && value >= low && value <= high ? value : undefined)
const yes = (value) => (value === true ? true : undefined)
const much = pick(['little', 'some', 'lot'])
const side = pick(['left', 'right', 'top', 'bottom', 'middle', 'center'])

// What each may be given, and how it is said to the agent. An action that is not here is for a press or a sentence only.
const TAKES = Object.freeze({
  size: { say: 'size ("A5", "letter", "1080 x 1920 px", "5 x 7 in") or turn ("wide", "tall")', read: { size: text(40), turn: pick(['wide', 'tall']) } },
  sizes: { say: 'sizes (the same design made again beside it, once for each: ["post", "story", "18 x 24 in poster", "A3", "LinkedIn post"])', read: { sizes: (value) => { const list = (Array.isArray(value) ? value : []).slice(0, 8).map((one) => (typeof one === 'string' ? oneSize(one) : null)); return list.length && list.every(Boolean) ? list : undefined } } },
  words: { say: 'text (the whole new text of the one note in target)', read: { text: text(600) } },
  rewrite: { say: 'how, takes (three versions: [{name, words: [{id, text}]}], the same notes in each, facts unchanged)', read: { how: text(80), takes: (value) => readTakes(value) } },
  addWords: { say: 'text (only what the person gave you), side ("under", "above", "beside")', read: { text: text(300), side: pick(['under', 'above', 'beside']) } },
  font: { say: 'font (a name the person said; leave it out to show three)', read: { font: (value) => fontNamed(value)?.name } },
  textSize: { say: 'by ("bigger", "smaller") with much ("little", "some", "lot"), or size (a number)', read: { by: pick(['bigger', 'smaller']), much, size: number(4, 900) } },
  textStyle: { say: 'fontWeight (400 to 900), fontStyle ("italic", "normal"), textTransform ("uppercase", "none")', read: { fontWeight: number(100, 900), fontStyle: pick(['italic', 'normal']), textTransform: pick(['uppercase', 'lowercase', 'none']) } },
  fitWords: { say: 'nothing', read: {} },
  color: { say: 'color (#rrggbb; leave it out to show three)', read: { color: hex } },
  colors: { say: 'feel ("warm", "cool", "bright", "calm", "dark") to show three, or colors (two to five #rrggbb the person named)', read: { feel: pick(['warm', 'cool', 'bright', 'calm', 'dark']), colors: (value) => { const list = Array.isArray(value) ? value.map(hex).filter(Boolean).slice(0, 5) : []; return list.length ? list : undefined } } },
  look: { say: 'feel (two or three words)', read: { feel: text(60) } },
  brand: { say: 'nothing', read: {} },
  background: { say: 'color (#rrggbb)', read: { color: hex } },
  findPicture: { say: 'query', read: { query: text(60) } },
  ownPhoto: { say: 'behind (true for behind everything)', read: { behind: yes } },
  swap: { say: 'other (what the new picture shows)', read: { other: text(60) } },
  crop: { say: 'by ("closer", "wider") with much, or shape ("square", "portrait", "landscape", "wide")', read: { by: pick(['closer', 'wider']), much, shape: pick(['square', 'portrait', 'landscape', 'wide']) } },
  photoShape: { say: 'shape ("circle", "arch", "rounded", "heart", "torn", or "plain" for straight edges)', read: { shape: pick(['circle', 'arch', 'rounded', 'heart', 'torn', 'plain']) } },
  mirror: { say: 'way ("across", or "down" for top to bottom)', read: { way: pick(['across', 'down']) } },
  straighten: { say: 'by (degrees, 0 to 45 to the right, below 0 to the left): the photo turns in its frame, the frame stays', read: { by: number(-45, 45) } },
  fillPage: { say: 'nothing', read: {} },
  cutOut: { say: 'nothing', read: {} },
  fade: { say: 'to (0.1 to 1)', read: { to: number(0.1, 1) } },
  recolorDrawing: { say: 'color (#rrggbb)', read: { color: hex } },
  move: { say: 'way ("up", "down", "left", "right") with much', read: { way: pick(['up', 'down', 'left', 'right']), much } },
  resize: { say: 'by ("bigger", "smaller") with much, or times (a number)', read: { by: pick(['bigger', 'smaller']), much, times: number(0.1, 10) } },
  turn: { say: 'by (degrees) or to (degrees)', read: { by: number(-180, 180), to: number(-180, 180) } },
  order: { say: 'to ("front", "back")', read: { to: pick(['front', 'back']) } },
  align: { say: 'side', read: { side } }, space: { say: 'way ("across", "down")', read: { way: pick(['across', 'down']) } },
  group: { say: 'off (true to let go)', read: { off: yes } }, lock: { say: 'off (true to unlock)', read: { off: yes } },
  copyPage: { say: 'nothing', read: {} }, renamePage: { say: 'name (what the page is called in its bar and its files, never printed)', read: { name: text(60) } }, copyThing: { say: 'side', read: { side } }, remove: { say: 'nothing', read: {} },
  check: { say: 'nothing', read: {} }, download: { say: 'as ("pdf", "png", "svg", "pptx")', read: { as: pick(['pdf', 'png', 'svg', 'pptx']) } }, print: { say: 'nothing', read: {} },
})
const NEEDS = Object.freeze({ renamePage: ['name'], photoShape: ['shape'], words: ['text'], rewrite: ['takes'], addWords: ['text'], background: ['color'], findPicture: ['query'], recolorDrawing: ['color'], textSize: ['by', 'size'], textStyle: ['fontWeight', 'fontStyle', 'textTransform'], size: ['width', 'turn'], sizes: ['sizes'], move: ['way'], resize: ['by', 'times'], turn: ['by', 'to'], order: ['to'], fade: ['to'], crop: ['by', 'shape'] })

function readTakes(value) {
  if (!Array.isArray(value)) return undefined
  const takes = value.slice(0, 3).map((take, i) => ({ name: text(24)(take?.name) ?? `Number ${i + 1}`, words: (Array.isArray(take?.words) ? take.words : []).slice(0, 20).map((one) => ({ id: String(one?.id ?? ''), text: text(600)(one?.text) })).filter((one) => one.id && one.text) })).filter(({ words }) => words.length)
  return takes.length ? takes : undefined
}

/** Whether the change an agent named would change nothing ("It is that color already."): the person is told so, and it costs them nothing. */
export function comesToNothing(action, nodes) {
  const out = runDesignAction(action.id, action.input, { slate: { nodes }, target: action.target, kit: null })
  return !out || !(out.ops?.length || out.takes?.length || out.run || out.card || out.need || out.agent)
}

/** The words a change searches pictures with, or null. The page searches as the person, so they have to be the person's. */
export const picturesFor = (action) => (action?.id === 'findPicture' ? action.input.query : action?.id === 'swap' ? action.input.other : null) ?? null

/** What a page in view lets the agent ask for: { place, tool(tool), read(args) }, or null when no page is there. does: the one row a sentence already chose. */
export function createDesignActions({ board, pageId = null, selection = null, does = null, can = {}, layout = null } = {}) {
  const pages = readPages(board?.nodes)
  const chosen = selection?.kind === 'notes' ? (board?.nodes ?? []).find((node) => node?.options?.id === selection.ids?.[0])?.options : null
  const page = pageFor(pages, chosen) ?? pages.find(({ id }) => id === pageId)
  if (!page) return null
  const facts = pageFacts(page)
  const known = new Set([page.id, ...page.parts.map((o) => o.id), ...(selection?.kind === 'notes' ? selection.ids : [])])
  const rows = DESIGN_ACTIONS.filter(({ id, needs }) => TAKES[id] && (does ? id === does : true) && (!needs || can[needs]))
  if (!rows.length) return null
  return {
    page,
    place: { page: facts, ...(layout && { layout: layout.place }), how: `This page is a design. When the request is one of these changes to it, answer with designAction and the code "return null": the change is then made exactly, and nothing else moves. target: the ids it is about. ${does ? 'It is this one:' : 'Only for a request that is wholly one of them; anything else is made with code as usual, on this page, keeping every fact on it. A request for two or more things is one piece of code that does all of them, and the answer names each: done, or that it is not and why.'}\n${rows.map(({ id, says }) => `${id} (${says[0]}): ${TAKES[id].say}`).join('\n')}${layout ? `\nlayout (${layout.says}): ${layout.say}` : ''}` },
    tool: (tool) => ({ ...tool, parameters: { ...tool.parameters, properties: { ...tool.parameters.properties, designAction: { type: 'object', description: 'One of the changes to the page in view, by name. See page.', properties: { id: { type: 'string', enum: [...rows.map(({ id }) => id), ...(layout ? ['layout'] : [])] }, target: { type: 'array', items: { type: 'string' }, maxItems: 40 }, input: { type: 'object' } }, required: ['id', 'target', 'input'] } } } }),
    /** The change it named, with nothing in it that is not on the page or not known: { id, input, target } or null. */
    read(said) {
      if (layout && said?.id === 'layout') { const again = layout.read(said.input?.parts); return again && { id: 'layout', again } }
      const row = rows.find(({ id }) => id === said?.id)
      if (!row) return null
      const input = Object.fromEntries(Object.entries(TAKES[row.id].read).map(([key, read]) => [key, read(said.input?.[key])]).filter(([, value]) => value !== undefined))
      if (row.id === 'size' && input.size) { const size = sizeAsked(input.size); delete input.size; if (size) { const again = layout?.sized(size); if (again) return { id: 'layout', again }; Object.assign(input, { width: size.width, height: size.height, said: size.said }) } }
      if (row.id === 'sizes') input.once = true
      if (row.id === 'words' && input.text) { input.to = input.text; input.whole = true }
      if (NEEDS[row.id] && !NEEDS[row.id].some((key) => input[key] !== undefined)) return null
      const ids = [...new Set(Array.isArray(said.target) ? said.target : [])].filter((id) => known.has(id))
      if (row.id === 'rewrite') { for (const take of input.takes) take.words = take.words.filter((one) => known.has(one.id)); input.takes = input.takes.filter(({ words }) => words.length); if (!input.takes.length) return null }
      if (row.on !== 'page' && !ids.length) return null
      return { id: row.id, input, target: { ids: row.on === 'page' ? [page.id] : ids, page: page.id } }
    },
  }
}
