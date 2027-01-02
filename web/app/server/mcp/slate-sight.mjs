// An agent sees the slate it made. After a call that drew a slate or changed much of it, the answer carries what a person
// will see on opening it: a small picture drawn as the exports are (where the client takes pictures), and, only where
// something is wrong, what is wrong and what helps, in one to three sentences (server/common/slate-sight.mjs). A small
// edit is answered as before, unless words are hidden or run into each other by what it made or moved: then those two are named. So is a call whose picture can't be drawn in time: a save never fails or waits long for
// this. An agent that asks for the slate or its file (slates.view, exports.slate) sees it too.
//
// The words go in the text and in structuredContent (sight: beside forPerson, not declared in the tools' schemas):
// Claude Code gives its model a result's structuredContent in place of its text, and its pictures (tried 2026-12-28).
// scripts/slate-sight.test.mjs
import { slatePicture } from '../common/slate-picture.mjs'
import { slateSvg } from '../common/slate-export-svg.mjs'
import { renderSvgToPng } from '../common/render-svg.mjs'
import { slateForFile } from '../actions/slate-view.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { KIT_BOARD_KINDS } from '../../imports/api/common/workshop-phone-view.mjs'
import { withAuditContext } from '../audit/recorder.mjs'
import { overlapAdvice, SCREENS, sightAdvice, sightOf } from '../common/slate-sight.mjs'
import { slateLinksIn } from '../actions/agent-surface.mjs'
import { DRAWING_ADVICE } from '../actions/client-render.mjs'
import { loadSlate } from '../actions/slate-access.mjs'
import { withOwnGhosts } from '../agents/suggestions.mjs'

/** The calls that draw on a slate, and those an agent asks for a look with. */
const DRAWS = new Set(['slates.create', 'slates.applyOperations', 'slates.importMermaid', 'slates.importDiagram'])
const LOOKS = new Set(['slates.view', 'exports.slate'])
/** Fewer notes than this are a start or a remark, not a slate to judge; this many made or changed at once are much of one. */
const NOTES = 5
const MUCH = 6
const MOST_NOTES = 200 // a picture of more takes the server too long, and nobody lays out a wall of them again
const MOST_LETTERS = 40000
/** The picture: a laptop's canvas, small enough to cost a model about 900 tokens. */
const WIDE = 1100
const MARGIN = 50
const DRAW_MS = 4000
const EDIT_MS = 1000 // a small edit waits no longer than this for a look
const HEARD_MS = 30 * 60 * 1000
const MOST_BYTES = 600 * 1024

// Clients whose model is given a tool's pictures. Others hear the words only.
const TAKES_PICTURES = ['claude', 'anthropic/', 'codex', 'cursor', 'vscode', 'visual studio code', 'gemini', 'goose', 'zed', 'cline', 'windsurf']
export const takesPictures = (client) => typeof client === 'string' && TAKES_PICTURES.some((name) => client.trim().toLowerCase().startsWith(name))

const SHARE_ID = /^[A-Za-z0-9_-]{1,80}$/

/** How many notes a run's writes made or changed. */
function touched(output) {
  let n = output.usage?.notesCreated ?? 0
  for (const write of output.context?.writes ?? [])
    for (const op of write?.input?.plan?.operations ?? [])
      if (op?.kind === 'update_nodes' || op?.kind === 'arrange_nodes') n += op.target?.all ? MUCH : Math.max(1, op.target?.ids?.length ?? 1)
  return n
}

/** The notes a run's writes made, or gave another place, size or words: what can lie over another by that. */
const PLACES = ['x', 'y', 'dx', 'dy', 'width', 'height', 'text', 'fontSize', 'shape', 'order']
function placed(output) {
  const ids = new Set()
  for (const write of output.context?.writes ?? []) {
    if (write?.method !== 'slates.applyOperations' || write.mode !== 'save') continue
    for (const id of write.body?.report?.created ?? []) ids.add(id)
    for (const op of write.input?.plan?.operations ?? [])
      if (op?.kind === 'arrange_nodes' || (op?.kind === 'update_nodes' && PLACES.some((key) => Object.hasOwn(op.changes ?? {}, key)))) for (const id of op.target?.ids ?? []) ids.add(id)
  }
  return ids
}

/**
 * The slate a finished run's answer should show, and whether it was only begun in that run, or null. only: after a small
 * edit, the notes it placed; nothing else is said of the slate then.
 */
export function sightWanted(output, { origin = null } = {}) {
  if (output?.status !== 'completed') return null
  const calls = (output.calls ?? []).filter((call) => call?.ok && !call.held && !call.replayed)
  const drew = calls.filter((call) => call.mode === 'save' && DRAWS.has(call.method))
  const asked = calls.filter((call) => LOOKS.has(call.method))
  const made = drew.some((call) => call.method.startsWith('slates.import') || call.method === 'slates.create') || touched(output) >= MUCH
  const only = !(drew.length && made) && !asked.length ? placed(output) : null
  if (only && !(drew.length && only.size)) return null
  // the slate drawn on last, as the run named it; else the one its result names
  const named = (output.context?.writes ?? []).filter((write) => DRAWS.has(write?.method)).map((write) => write.body?.shareId ?? write.input?.shareId).findLast(Boolean)
  const linked = /\/canvas\/([A-Za-z0-9_-]{1,80})/.exec(slateLinksIn(output.result, { origin })[0] ?? '')?.[1]
  const shareId = named ?? output.result?.shareId ?? linked
  if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) return null
  // a new slate that was only started: its agent is about to lay it out
  const begun = drew.some((call) => call.method !== 'slates.applyOperations') && !drew.some((call) => call.method === 'slates.applyOperations')
  return only ? { shareId, begun: false, only } : { shareId, begun }
}

/**
 * The slate as this caller reads it now, by the rule of slates.get (its right to read, a board's kept-back notes left out),
 * with its own waiting notes on it: what it just drew may still wait for a person's yes. Null where it may not read.
 */
export const readerOf = (deps) => async (principal, shareId) => {
  if (principal?.kind !== 'agent' || !principal.scopes?.includes('slates:read')) return null
  // (after the call: in the caller's own context again, and as it stands now, teams/own-team.mjs)
  const slate = await withAuditContext({ principal }, async (context) => {
    if (deps.ownTeam) context.principal = (await deps.ownTeam.standing(principal)).principal
    return loadSlate(false)(context.principal, { shareId }, { deps })
  }).catch(() => null)
  if (!slate || !deps.suggestions || !deps.presence?.identify) return slate
  const { agentId } = await deps.presence.identify(principal, slate)
  return withOwnGhosts(slate, (await deps.suggestions.list(slate._id)).filter((action) => action.agentId === agentId))
}

/** Whether a note is one an agent can lay out, by its id: all but those of a board that a kit draws (a plan, a tree, a timeline). */
function ownNotes(slate) {
  if (!slateBoards(slate).some(({ model }) => KIT_BOARD_KINDS.includes(model?.workshop?.kind))) return undefined
  const own = new Set(slate.nodes.map((node) => String(node?.options?.id)))
  return (id) => own.has(String(id))
}

/** The part of the slate a laptop shows when it opens whole. */
function wholeFrame({ bounds, shows }) {
  const { width, height } = SCREENS.laptop
  const w = width / shows.laptop.zoom, h = height / shows.laptop.zoom
  const x = bounds.x - MARGIN + (bounds.width + 2 * MARGIN - w) / 2, y = bounds.y - MARGIN + (bounds.height + 2 * MARGIN - h) / 2
  return { x, y, width: w, height: h }
}

/** What an agent could take for a fault of the slate and is one of its picture (slatePicture's warnings; a missing shadow is no such thing). */
function leftOut({ nodes, warnings = [] }) {
  const photos = nodes.some((node) => node.picture), more = warnings.some((said) => /left out|more words/.test(said) && !/^Effects /.test(said))
  return [
    ...(photos || more ? [`${photos ? 'Photos' : 'Some drawings or words'}${photos && more ? ', some drawings or words' : ''} are left out of it; they are on the slate.`] : []),
    ...(warnings.some((said) => /letters or emoji/.test(said)) ? ['Some letters or emoji can show as empty boxes in it; on the slate they are right.'] : []),
  ]
}

const lettersOn = (slate) => slate.nodes.reduce((sum, node) => sum + String(node?.options?.text ?? '').length, 0)

const inTime = (work, ms) => {
  let timer
  return Promise.race([work, new Promise((resolve) => { timer = setTimeout(resolve, ms, null) })]).finally(() => clearTimeout(timer))
}

/**
 * read(principal, shareId) → the slate as this caller may read it, its own waiting notes in it, or null.
 * → look(output, { principal, client, origin }): { sight, content } to add to the answer, or null; look.heard(principal):
 *   this caller has just read how to draw.
 */
export function createSlateSight({ read, render = renderSvgToPng, now = () => performance.now(), drawMs = DRAW_MS, log = console.error }) {
  // Who heard how to draw a while ago (describe's answer, or this one): not told again. In memory, on this server: told
  // twice at worst.
  const told = new Map()
  const heard = (principal) => {
    const key = principal?.tokenId ?? principal?.userId
    told.delete(key)
    told.set(key, now())
    if (told.size > 5000) told.delete(told.keys().next().value)
  }
  const hasHeard = (principal) => now() - (told.get(principal?.tokenId ?? principal?.userId) ?? -Infinity) < HEARD_MS

  async function look(output, { principal, client = null, origin = null } = {}) {
    const wanted = sightWanted(output, { origin })
    if (!wanted) return null
    const how = wanted.begun && !hasHeard(principal) ? `How to draw more on it. ${DRAWING_ADVICE}` : ''
    if (how) heard(principal)
    const answer = (says, image = null) => (says ? { sight: says, content: [{ type: 'text', text: `how it looks: ${says}` }, ...(image ? [image] : [])] } : null)
    try {
      const ms = wanted.only ? Math.min(EDIT_MS, drawMs) : drawMs, until = now() + ms
      const slate = await inTime(read(principal, wanted.shareId), ms)
      if (!slate || (slate.nodes?.length ?? 0) < NOTES || slate.nodes.length > MOST_NOTES || lettersOn(slate) > MOST_LETTERS) return answer(how)
      const picture = await inTime(slatePicture(slateForFile(slate)), until - now())
      const seen = sightOf(picture, { moved: wanted.only, own: ownNotes(slate) })
      if (!seen) return answer(how)
      if (wanted.only) return answer(overlapAdvice(seen, wanted.only).join(' '))
      const advice = sightAdvice(seen)
      const image = takesPictures(client) && until > now() ? await drawn(picture, seen, until - now(), principal) : null
      return answer([
        ...(image ? ['The picture is the whole slate, as large as a laptop shows it.'] : []),
        ...(image ? leftOut(picture) : []),
        ...(advice.length ? [`${image ? '' : 'How the slate looks when it opens. '}${advice.join(' ')}`] : []),
        ...(how ? [how] : []),
      ].join(' '), image)
    } catch (error) {
      log(`[mcp] no picture of a slate for its agent: ${error?.message}`)
      return answer(how)
    }
  }

  async function drawn(picture, seen, ms, principal) {
    const height = Math.round((WIDE * SCREENS.laptop.height) / SCREENS.laptop.width)
    const svg = slateSvg(picture, { frame: wholeFrame(seen), width: WIDE, height })
    try {
      const { png } = await render(svg, { who: `sight:${principal?.userId}`, density: 72, timeoutMs: ms, waitMs: ms, maxInputBytes: 6e6, limitInputPixels: 4e6 })
      return png.length > MOST_BYTES ? null : { type: 'image', data: png.toString('base64'), mimeType: 'image/png' }
    } catch (error) {
      log(`[mcp] a slate's picture was not drawn: ${error?.message}`)
      return null
    }
  }

  return Object.assign(look, { heard })
}
