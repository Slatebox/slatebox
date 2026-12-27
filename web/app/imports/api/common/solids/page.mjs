// What the slate page's 3D says and sends, worked out here so a test can read it (docs/3d.md; the 3D plan, "interaction").
// Pure: no canvas, no Meteor, no DOM. Lengths are slate units; `space` is { mmPerUnit, unit } as the engine's build has it.
import { notePos } from 'slateboxjs/operations'

/** Where the page asks for 3D and says it is in it: ?view=3d. */
export const VIEW_PARAM = 'view'
export const asks3d = (search) => new URLSearchParams(search || '').get(VIEW_PARAM) === '3d'
/** The same address with ?view=3d put on it or taken off. */
export function address3d(href, on) {
  const url = new URL(href)
  if (on) url.searchParams.set(VIEW_PARAM, '3d')
  else url.searchParams.delete(VIEW_PARAM)
  return url.pathname + url.search + url.hash
}
/** Anything on the page that opens 3D says so with this (a note's 3D panel, "Join in 3D", Ask Slatebox). detail: '3d' or '2d'. */
export const VIEW_EVENT = 'slatebox:solid-view'

/** Shift+3 and Shift+2, by the key's place on the keyboard, as Shift changes the character it types. → '3d', '2d' or null */
export function viewKey(event) {
  if (!event?.shiftKey || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return null
  return event.code === 'Digit3' ? '3d' : event.code === 'Digit2' ? '2d' : null
}

// ── Changes ─────────────────────────────────────────────────────────────────────────────────────

/** Packages about where someone looks or points, not about the slate. */
const LOOKS = new Set(['onMouseMoved', 'onCanvasMove', 'onZoom', 'onCanvasZoom', 'onCollaborationUserCustomDataChanged', 'onSlateHuddleChanged'])
/** The packages about the notes they name and nothing beside them; any other (a note deleted, an order, a line) may change more. */
const OF_NOTES = new Set(['Options', 'Color', 'Text', 'Shape', 'Image', 'BorderProperties', 'Effect', 'Paint', 'Type', 'Artwork'].map((what) => `onNode${what}Changed`)
  .concat('onNodePositioned', 'onNodeResized', 'onNodeRotated', 'onNodesMove', 'onNodeAdded', 'onNodeLocked', 'onNodeUnlocked'))
/** The ids of the notes a change is about: [] for one that changes nothing 3D shows, null when it may be any of them. */
export function changedIds(pkg) {
  const type = String(pkg?.type ?? '')
  if (!type || LOOKS.has(type)) return []
  if (!OF_NOTES.has(type)) return null
  const data = pkg.data?.nodeOptions ?? pkg.data?.nodes ?? pkg.data
  const ids = (Array.isArray(data) ? data : [data]).map((one) => one?.id ?? one?.options?.id)
  return ids.length && ids.every((id) => typeof id === 'string') ? [...new Set(ids)] : null
}

/** What the builds so far say of the slate: the parts by id, the holes, the size and the scale. */
export function learn(known, build) {
  const parts = new Map(known?.parts ?? [])
  for (const id of build.removed ?? []) parts.delete(id)
  for (const { mesh: _mesh, ...part } of build.parts ?? []) parts.set(part.id, { ...parts.get(part.id), ...part })
  return { parts, cuts: build.cuts ?? [], flats: build.flats ?? [], layers: build.layers ?? [], issues: build.issues ?? [], space: build.space ?? { mmPerUnit: null, unit: 'mm' }, bounds: build.bounds }
}

// ── Lengths ─────────────────────────────────────────────────────────────────────────────────────

export const real = (space) => typeof space?.mmPerUnit === 'number' && space.mmPerUnit > 0
const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 }
const PLACES = { mm: 2, cm: 3, m: 3, in: 3, ft: 3 }
const trim = (value, places) => String(Number(value.toFixed(places)))
/** A length as its box shows it: "120" (the unit stands beside the box), in units when the slate has no real size. */
export const lengthText = (units, space) => (real(space) ? trim((units * space.mmPerUnit) / MM[space.unit ?? 'mm'], PLACES[space.unit ?? 'mm']) : trim(units, 1))
export const unitWord = (space) => (real(space) ? space.unit ?? 'mm' : 'units')
export const lengthWords = (units, space) => `${lengthText(units, space)} ${unitWord(space)}`
/** "120 × 80 × 3 mm" */
export const sizeWords = (x, y, z, space) => `${[x, y, z].map((side) => lengthText(side, space)).join(' × ')} ${unitWord(space)}`
/** A size already in its unit (a check's, a file's). */
export const realWords = ({ x, y, z, unit }) => sizeWords(x, y, z, { mmPerUnit: MM[unit], unit })
/** The whole of what is solid, or null when nothing is. */
export function sizeOf(known) {
  const { min, max } = known?.bounds ?? {}
  if (!known?.parts?.size || !min || !max) return null
  return { x: max[0] - min[0], y: max[1] - min[1], z: max[2] - min[2] }
}

/** How many layers can come apart and still be read, and how much taller than the slate is wide (or high) they may stand. */
const LAYERS_MOST = 5, LAYERS_HIGH = 1.25
/** How far a slate's layers come apart (1: all the way) so that they never stand higher than the slate is large; 0 where they would be a tower of loose cards, not layers. */
export function layersApart(known) {
  const size = sizeOf(known), layers = known?.layers ?? []
  if (!size || layers.length < 2 || layers.length > LAYERS_MOST) return 0
  const held = layers.filter(({ id }) => id !== '#ground')
  if (held.reduce((sum, { solidIds }) => sum + solidIds.length, 0) < 3 * held.length) return 0
  const large = Math.max(size.x, size.y), top = (id) => { const part = known.parts.get(id); return part ? part.base + part.thickness : 0 }
  const high = Math.max(...layers.map(({ solidIds, apart }) => apart[2] + Math.max(0, ...solidIds.map(top)))) - known.bounds.min[2]
  return high > LAYERS_HIGH * large ? 0 : Math.min(1, large / high)
}

// ── The card of what is chosen ──────────────────────────────────────────────────────────────────

const stored = (options, key) => (typeof options?.[key] === 'number' ? options[key] : null)
const shared = (list) => (list.every((one) => one === list[0]) ? list[0] : undefined)
const round = (value) => Math.round(value * 1e4) / 1e4
/** What a note is in 3D: as it was set, else as the engine read it. */
export function kindOf(options, known) {
  const set = options?.solidKind
  if (set === 'add' || set === 'cut' || set === 'flat') return set
  return known?.flats?.some((flat) => flat.noteId === options?.id) ? 'flat' : 'add'
}
export const plain = (text) => String(text ?? '').replace(/<[^<>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * What the card shows for these notes (their options). null: nothing to show.
 * A number that differs between notes is `mixed`; one nobody set is `auto`, with what the engine made of it.
 */
export function cardOf(notes, known) {
  if (!notes?.length) return null
  const { parts = new Map(), cuts = [] } = known ?? {}
  const partOf = (id) => [...parts.values()].find((part) => part.noteIds.includes(id))
  const bodyOf = (note) => (kindOf(note, known) === 'add' ? partOf(note.id)?.body ?? null : null)
  const cutOf = (id) => cuts.find((cut) => cut.noteId === id)
  const kinds = notes.map((note) => kindOf(note, known))
  const kind = shared(kinds) ?? 'mixed'
  const field = (key, worked) => {
    const set = notes.map((note) => stored(note, key))
    const value = shared(set.map((one, i) => one ?? worked(notes[i])))
    return { value: value === undefined || value === null ? null : round(value), mixed: value === undefined, auto: set.every((one) => one === null) }
  }
  const thickness = field('solidThickness', (note) => partOf(note.id)?.thickness ?? null)
  const base = field('solidBase', (note) => partOf(note.id)?.base ?? null)
  const depths = notes.map((note) => stored(note, 'solidDepth'))
  const depth = { value: shared(depths) ?? null, mixed: shared(depths) === undefined, through: depths.every((one) => one === null) }
  const one = notes.length === 1 ? notes[0] : null, at = one && notePos(one, 0)
  const part = one && partOf(one.id), cut = one && cutOf(one.id)
  const rests = part?.restsOn && parts.get(part.restsOn)
  const grouped = notes.length > 1 && Boolean(notes[0].groupId) && notes.every((note) => note.groupId === notes[0].groupId)
  const meet = notes.length > 1 && !grouped && kinds.every((each) => each === 'add') && touching(notes)
  // The engine makes one part of a group's notes that stand at one height with one thickness: a note's own, or the slate's.
  const level = shared(notes.map((note) => stored(note, 'solidThickness') ?? known?.space?.thickness ?? null)) !== undefined && !base.mixed
  return {
    ids: notes.map((note) => note.id), kind,
    name: one ? plain(one.text).slice(0, 60) || (kinds[0] === 'cut' ? 'Hole' : 'Note') : `${notes.length} notes`,
    color: one?.backgroundColor ?? null,
    thickness, base, depth, form: formOf(notes),
    // stands: the body every one of them has in the slate and in files (cylinder, box); held: by note, the
    // word that chooses a body only its drawing gives it; across: a cylinder's diameter
    stands: shared(notes.map((note) => bodyOf(note)?.kind ?? null)) ?? null,
    held: Object.fromEntries(notes.flatMap((note) => { const body = bodyOf(note); return body && !body.chosen ? [[note.id, body.form]] : [] })),
    // keeps: the body all of them are drawn as and do not have, and why ({ kind, why })
    keeps: keptBy(notes.map((note) => (kindOf(note, known) === 'add' ? partOf(note.id)?.keeps ?? null : null))),
    // under: the same for the bodies these notes lie over, which a hole would lay flat
    under: Object.fromEntries([...parts.values()].flatMap(({ id, body, origin: [x, y] = [] }) => {
      if (!body || body.chosen || notes.some((note) => note.id === id)) return []
      const all = body.outline.flat(), left = x + Math.min(...all.map((p) => p[0])), right = x + Math.max(...all.map((p) => p[0])), upper = -y - Math.max(...all.map((p) => p[1])), lower = -y - Math.min(...all.map((p) => p[1]))
      return notes.map(box).some((b) => b.x < right && b.x + b.w > left && b.y < lower && b.y + b.h > upper) ? [[id, body.form]] : []
    })),
    across: one && bodyOf(one)?.kind === 'cylinder' ? round(Math.min(one.width, one.height)) : null,
    rests: base.auto && one && kinds[0] === 'add' ? (rests ? `on top of ${rests.name}` : 'on the floor') : '',
    cutsNothing: Boolean(cut && !cut.solidIds.length),
    width: one ? round(one.width) : null, height: one ? round(one.height) : null, x: at ? round(at.x) : null, y: at ? round(at.y) : null,
    locked: notes.some((note) => note.isLocked),
    // uneven: they meet, and would stay separate parts for their heights
    grouped, joinable: meet && level, uneven: meet && !level,
  }
}
const keptBy = (all) => (all[0] && all.every((one) => one?.kind === all[0].kind && one.why === all[0].why) ? { kind: all[0].kind, why: all[0].why } : null)
const box = (note) => ({ ...notePos(note, 0), w: note.width ?? 0, h: note.height ?? 0 })
/** Whether each of these notes meets another, so that together they are one piece. */
export function touching(notes) {
  const boxes = notes.map(box), seen = new Set([0]), queue = [0]
  while (queue.length) {
    const a = boxes[queue.pop()]
    boxes.forEach((b, i) => { if (!seen.has(i) && a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h) { seen.add(i); queue.push(i) } })
  }
  return seen.size === notes.length
}

// ── The body a note has (option solidForm: at most one word of each list) ───────────────────────

/**
 * By part: the engine's words, and what the page calls each. The last part (whether it gets up) is chat's to choose. A
 * flat outline, a cylinder and a box are so on the slate and in files; the other bodies in a talk. Every surface is seen on
 * the slate and in a talk, and is in GLB and USDZ files.
 * drum is a talk's too: the older word for a cylinder, offered no more. Files of the notes that have it stay as they were.
 */
export const FORM_LISTS = Object.freeze({
  body: Object.freeze({ slab: 'Flat outline', cylinder: 'Cylinder', box: 'Box', dome: 'Rounded', ball: 'Ball', gem: 'Gem', puff: 'Pillow', paper: 'Paper', panel: 'Panel', relief: 'Relief', drum: 'Drum' }),
  surface: Object.freeze({ matte: 'Matte', glossy: 'Glossy', glass: 'Glass', metal: 'Metal', glow: 'Glowing' }),
  pose: Object.freeze({ stands: 'Stands up', lies: 'Lies flat' }),
})
/** The words a list offers: the older one only where a note has it. */
export const offered = (part, now) => Object.entries(FORM_LISTS[part]).filter(([word]) => word !== 'drum' || now === 'drum')
const KEEPS_SAYS = { size: 'the slate has a real size', hole: 'a hole goes past its round foot', card: 'other notes lie on it, or it lies on its own group' }
/** Why a drawn cylinder or box lies flat, and what stands it up. */
export const keepsWords = ({ kind, why }) => `Drawn as a ${kind}, but flat because ${KEEPS_SAYS[why]}. Choose ${FORM_LISTS.body[kind]} to stand it up.`
/** The shapes a note has on the slate and in files. */
const STAND = ['slab', 'cylinder', 'box']
/** The shapes a card offers, under what each is for: [name, [[word, said]]]. */
export function shapeGroups(now) {
  const all = offered('body', now)
  return [['In 3D and in files', all.filter(([word]) => STAND.includes(word))], ['Only when presenting', all.filter(([word]) => !STAND.includes(word))]]
}
/** What is said right under the two lists, in the order it matters: { text, now }, now: it is about what was just chosen. */
export function formWords({ form, stands, keeps }) {
  const lines = [], add = (text, now = false) => lines.push({ text, now }), talk = Boolean(form.body) && !STAND.includes(form.body)
  if (talk) add(`${FORM_LISTS.body[form.body]} shows when you present. In 3D and in files it stays ${stands ? `a ${stands}` : 'flat'}.`, true)
  if (keeps) add(keepsWords(keeps))
  else if (stands && !talk) add('Files hold this shape.')
  if (form.surface && form.surface !== 'matte') add('Print and cutting files leave the surface out. GLB and USDZ keep it.')
  return lines
}
const FORM_SAYS = { body: 'Choose its shape in 3D', surface: 'Choose what it is made of in 3D' }
/** What notes have of each part: { each: [{ id, words }], body, surface, pose }, a part null when automatic and undefined when they differ. */
export function formOf(notes) {
  const each = notes.map((note) => {
    const words = String(note.solidForm ?? '').split(' ')
    return { id: note.id, words: Object.fromEntries(Object.entries(FORM_LISTS).map(([part, list]) => [part, words.find((word) => Object.hasOwn(list, word)) ?? null])) }
  })
  return { each, ...Object.fromEntries(Object.keys(FORM_LISTS).map((part) => [part, shared(each.map(({ words }) => words[part]))])) }
}

// ── Plans (the slate's own operations, one per finished change) ─────────────────────────────────

const update = (message, ids, changes) => ({ message, operations: [{ kind: 'update_nodes', target: { ids }, changes }] })
const KIND_SAYS = { add: 'Make it solid', cut: 'Make it a hole', flat: 'Keep it flat' }
/** card: a hole goes into a cylinder it lies over, and does not turn it back into its outline. */
export const kindPlan = (ids, kind, card = null) => {
  const plan = update(KIND_SAYS[kind], ids, { solid: { kind } })
  if (kind === 'cut') for (const [id, form] of Object.entries(card?.under ?? {})) plan.operations.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { solid: { form } } })
  return plan
}
const FIELD_SAYS = { thickness: 'Set the thickness', height: 'Set the height', depth: 'Set the depth of the hole', base: 'Raise it' }
/**
 * field: thickness, depth or base; null: back to automatic (a hole: all the way through). card: a cylinder that
 * only its drawing made one is chosen as one in the same change, so a real size set later leaves it standing.
 */
export function fieldPlan(ids, field, value, card = null) {
  const says = FIELD_SAYS[field === 'thickness' && card?.stands ? 'height' : field], message = value === null ? `${says} automatically` : says
  const held = field === 'thickness' && value !== null ? card?.held ?? {} : {}, groups = new Map()
  for (const id of ids) {
    groups.set(held[id], [...(groups.get(held[id]) || []), id])
  }
  return { message, operations: [...groups].map(([form, some]) => ({ kind: 'update_nodes', target: { ids: some }, changes: { solid: { [field]: value, ...(form && { form }) } } })) }
}
/** A choice of the body (part: body, surface) for notes that may each have their own; null: automatic. */
export function formPlan(form, part, word) {
  const groups = new Map()
  for (const { id, words } of form.each) {
    const next = Object.keys(FORM_LISTS).map((key) => (key === part ? word : words[key])).filter(Boolean).join(' ') || null
    groups.set(next, [...(groups.get(next) || []), id])
  }
  return { message: FORM_SAYS[part], operations: [...groups].map(([next, ids]) => ({ kind: 'update_nodes', target: { ids }, changes: { solid: { form: next } } })) }
}
/** width, height, x or y of one note. */
export const boxPlan = (id, key, value) => update({ width: 'Change the width', height: 'Change the depth', x: 'Move it', y: 'Move it' }[key], [id], { [key]: value })

/** The note a real size is asked about: the one chosen, else the largest solid, else the largest note. */
export function measured(notes, chosen, known) {
  const area = (note) => (note.width ?? 0) * (note.height ?? 0)
  const largest = (list) => list.reduce((best, note) => (!best || area(note) > area(best) ? note : best), null)
  const solid = known?.parts?.size ? new Set([...known.parts.values()].flatMap((part) => part.noteIds)) : null
  const own = notes.filter((note) => chosen.includes(note.id) && note.width > 0)
  return largest(own) ?? largest(notes.filter((note) => note.width > 0 && (!solid || solid.has(note.id)))) ?? largest(notes.filter((note) => note.width > 0))
}
/** What a new real size has to ask about the thicknesses already set. → 'Keep 3 mm' in words, '' when none is set */
export function keptThickness(slate, space) {
  if (!real(space)) return ''
  const own = (slate?.nodes ?? []).flatMap(({ options }) => ['solidThickness', 'solidDepth'].map((key) => stored(options, key))).filter((value) => value !== null)
  const all = new Set([...own, stored(slate?.options?.space3d, 'thickness')].filter((value) => value !== null).map((value) => lengthWords(value, space)))
  return all.size === 1 ? [...all][0] : all.size ? 'as it is' : ''
}

// ── The check ───────────────────────────────────────────────────────────────────────────────────

/** Notes a check says that are how a slate is, not something to put right: said once, in one quiet line. */
const QUIET = new Set(['words_left_out', 'lines_left_out', 'picture_left_out', 'board_left_out', 'several_bodies', 'includes_waiting', 'thickness_automatic'])
/** Whether a file holds another body than the note's flat outline, because somebody chose it. */
export const reshapes = (issue) => issue.code === 'shape_chosen'
/** → { stops, warns, quiet }: what keeps a file from being made, what to look at, and what is only good to know. */
export function sortIssues(issues = []) {
  const stops = issues.filter((issue) => issue.level === 'stop')
  // A body somebody chose changes what a file holds: before all else that does.
  const all = issues.filter((issue) => issue.level !== 'stop' && !QUIET.has(issue.code)), warns = [...all.filter(reshapes), ...all.filter((issue) => !reshapes(issue))]
  return { stops, warns, quiet: issues.filter((issue) => issue.level !== 'stop' && QUIET.has(issue.code)) }
}
/** cannot: the formats no file can be made in as the slate is (CheckResult.cannot; [] with nothing in the way of any). */
export function checkTitle({ stops, warns }, pieces, cannot = []) {
  if (stops.length) return stops.length === 1 ? 'One thing to fix first' : `${stops.length} things to fix first`
  if (warns.some(reshapes)) return warns.length + cannot.length > 1 ? 'Look at these first' : 'Look at this first'
  if (cannot.length) return `Ready, but not as ${formatsWords(cannot)}`
  if (warns.length) return warns.length === 1 ? 'Ready, with one thing to look at' : `Ready, with ${warns.length} things to look at`
  return pieces === 1 ? 'Ready. One solid piece.' : `Ready. ${pieces} separate pieces.`
}

/** How many notes the solids are made of: those joined to one another and the holes that cut them, each once. */
export function madeOf(known) {
  const found = new Set([...(known?.parts?.values() ?? [])].flatMap((part) => part.noteIds))
  for (const { noteId, solidIds } of known?.cuts ?? []) if (solidIds.length) found.add(noteId)
  return found.size
}
/** What a refused file has to say: what stops it and what to look at. The facts said under every file are not said again. */
export const refusalIssues = (issues) => { const { stops, warns } = sortIssues(issues); return [...stops, ...warns] }

/**
 * Who may not download from here, and what would let them. account: 'none', 'guest', 'member' or 'loading' (account-kind.mjs);
 * copyable: whether a viewer may make a copy of this slate. → null when they may, else { words, sign: whether an account is the way }
 */
export function filesFor({ canExport, account, editable, copyable }) {
  if (canExport || account === 'loading') return null
  if (account === 'none' && editable) return { words: 'With a free account you can download the files for a shop, a 3D printer or CAD.', sign: true }
  if (account === 'none' && copyable) return { words: 'With a free account you can make your own copy of this slate, change it, and download its files for a shop, a 3D printer or CAD.', sign: true }
  return { words: copyable ? 'Make a copy of this slate to download its files.' : 'People who can edit this slate can download its files.', sign: false }
}

// ── Files, by what they are for ─────────────────────────────────────────────────────────────────

/** The file types in the order people are offered them, under what they are for; `label` is the engine's word for each. */
export const MAKE = Object.freeze([
  { key: 'make', title: 'Make a part', files: [
    { format: 'step', label: 'CAD solid (STEP)', about: 'For a machine shop, or to go on in CAD.' },
    { format: 'dxf', label: 'Cut a flat part (DXF)', about: 'For laser, waterjet and router cutting. Flat parts, no bends.' },
    { key: 'dxf-workshop', format: 'dxf', purpose: 'workshop', label: 'Flat part with pockets (DXF)', about: 'For a workshop: every pocket on a layer named by its depth.' },
    { format: 'svg', label: 'True-size drawing (SVG)', about: 'Prints and cuts at its real size.' },
  ] },
  { key: 'print', title: '3D print it', files: [
    { format: '3mf', label: 'Color 3D print (3MF)', about: 'Keeps each note’s color.' },
    { format: 'stl', label: '3D print, one color (STL)', about: 'Its shape alone, no colors.' },
  ] },
  { key: 'show', title: 'Show it', files: [
    { format: 'glb', label: 'Web or game (GLB)', about: 'For web pages, games and slides.' },
    { format: 'usdz', label: 'iPhone and Mac (USDZ)', about: 'The kind of 3D file iPhone and Mac use.' },
    { format: 'obj', label: 'Older 3D tools (OBJ)', about: 'A zip with its colors.' },
  ] },
])
/** The rows by key: a format, or for the second row of a format its own key. */
export const ROWS = new Map(MAKE.flatMap(({ files }) => files.map((file) => [file.key ?? file.format, file])))
export const NEEDS_SIZE = new Set(['step', 'dxf', 'svg', '3mf', 'stl'])
/** "STEP", "STEP or DXF", "STEP, DXF or SVG" */
export function formatsWords(cannot) {
  const names = [...new Set(cannot.map(({ format }) => format.toUpperCase()))]
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0] ?? ''
}
/**
 * The formats that would be refused, one line for each reason. cannot: CheckResult.cannot, absent from an older answer;
 * what stops every file is already said (stops), as is a real size nobody set. → [{ formats, words, message, noteIds }]
 */
export function cannotLines(cannot, stops = []) {
  const said = new Set(stops.map((issue) => issue.message)), lines = new Map()
  for (const one of cannot ?? []) {
    if (one.code === 'scale_needed' || said.has(one.message)) continue
    const line = lines.get(one.message) ?? { formats: [], message: one.message, noteIds: one.noteIds ?? [], level: 'warn', code: one.code }
    line.formats.push(one)
    lines.set(one.message, line)
  }
  return [...lines.values()].map((line) => ({ ...line, words: formatsWords(line.formats) }))
}

// ── Other people ─────────────────────────────────────────────────────────────────────────────

/** The people in the room (the engine's getCollabUsers) as the 3D view takes them. */
export const peersOf = (users = []) => users.map((user) => ({
  id: String(user.clientID), name: user.userName || 'Guest', color: user.color || '#7a8699', view: user.view === '3d' ? '3d' : '2d',
  ...(user.cursor && Number.isFinite(user.cursor.x) && Number.isFinite(user.cursor.y) && { cursor: { x: user.cursor.x, y: user.cursor.y } }),
  ...(Array.isArray(user.drag?.ids) && { drag: user.drag }),
}))
