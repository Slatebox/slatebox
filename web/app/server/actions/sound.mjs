// The sound of a slate's presentation (server/sound, docs/presentation-sound.md): music and transition sounds, off until somebody
// turns them on. In the registry only where sound is on (imports/api/common/talk-sound-flag.mjs).
//   presentations.getSound    what the slate has, and whether this person can describe music (everybody who opens the slate). With
//                             bank: what there is to choose from too, for people who may edit
//   presentations.setSound    on or off, which music, which transition sounds; a piece from the bank, or one this person had made
//                             before; or a new piece of music from a few words
//   presentations.soundPart   the player reads the music, part by part. With try: a few seconds of a piece that is not on the slate
//   presentations.library.getSound, presentations.library.soundPart   the same for a presentation of Slatebox's own library as it plays there (/library/<slug>/play),
//                             which is no slate of anybody's
// Who may have music made, and who hears it, is decided in server/sound/gate.mjs, never here.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate, loadSlateForCaller, ownRightRequired } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { itemRef } from './library-schemas.mjs'
import { SOUND_CHANGES, SOUND_SETS } from '../../imports/api/common/sound-bank.mjs'
import { MOST_WISH, VIBES } from '../../imports/api/common/music-wish.mjs'
import { GROUPS } from '../../imports/api/common/bank-pieces.mjs'
import { LEVELS, MUSIC } from '../../imports/api/common/slate-sound.mjs'

const storeOf = (deps) => { if (!deps.slateSound) throw problem(501, 'not_available', 'Presentation sound is not available on this server.'); return deps.slateSound }
const asProblem = (error) => (error?.name === 'SoundError' ? problem(error.status, error.code, error.message) : error)
/**
 * Everybody who has the talk in front of them, from its page: whoever opens the slate, by their own right, its link or its project's
 * link, a guest and somebody signed out among them; and whoever plays its published presentation, which is there for anybody
 * with the link. Anything but a page (a token, HTTP) reads what it may read of the slate and no more.
 */
const loadForReader = async (principal, input, ctx) => {
  const inPage = ctx.inPage === true
  if (principal.kind === 'agent' || (principal.kind === 'visitor' && !inPage)) return loadSlate(false)(principal, input, ctx)
  const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId ?? null, { projectKey: ctx.projectKey, inPage })
  if (found?.slate && found.canRead) return found.slate
  const played = inPage ? await ctx.deps.publishedTalkSlate?.(input.shareId) : null
  if (!played) throw problem(404, 'not_found', 'Slate not found or unavailable.')
  return played
}
/** A project's link lets somebody turn sound on and choose it. What has a price is only for people the slate is shared with by name. */
const hasOwnRight = async (principal, input, { deps }) => principal.kind !== 'person' || Boolean((await deps.resolveSlateForUser(input.shareId, principal.userId))?.canEdit)
/** Whether they may change this slate's sound, asked only where that decides something. */
const mayEdit = (principal, input, ctx) => loadSlateForCaller(true, { byProjectLink: true })(principal, { shareId: input.shareId }, { ...ctx }).then(() => true, () => false)
/**
 * Opens the slate a piece was made for as this caller may open it by their own right, and no other way: a person by theirs, a token by
 * what its owner lets it see. The link this page was opened by opens no other slate. → the slate, or null
 */
const opener = (principal, ctx) => async (slateId) => {
  const shareId = await ctx.deps.shareIdOfSlate?.(slateId)
  if (!shareId || principal.kind === 'visitor') return null
  try { return await loadSlateForCaller(false, { byProjectLink: false })(principal, { shareId }, { ...ctx }) } catch { return null }
}
const step = (key) => ({ type: 'integer', minimum: SOUND_CHANGES[key][0], maximum: SOUND_CHANGES[key][1] })
const effects = {
  type: 'object',
  description: 'The transition sounds: a set, and small changes to it. soft 1 or 2 is softer and -1 louder; dark 1 or 2 darker and -1 brighter; short 1 or 2 shorter and -1 longer.',
  properties: { set: { type: 'string', enum: SOUND_SETS.map(({ id }) => id) }, soft: step('soft'), dark: step('dark'), short: step('short') },
  required: ['set'],
  additionalProperties: false,
}
const soundOutput = {
  type: 'object',
  properties: {
    on: { type: 'boolean' },
    music: { type: 'string', enum: [...MUSIC], description: 'own: Slatebox\'s own. bank: a piece from Slatebox\'s bank. made: a piece made for this slate. none.' },
    piece: { type: 'string', description: 'Which piece from the bank plays, when one was picked.' },
    name: { type: 'string', description: 'What that piece is called.' },
    about: { type: 'string', description: 'How it sounds, in one line.' },
    by: { type: 'string', description: 'What the piece was made with, when it is not Slatebox\'s own. Say so wherever the music is shared.' },
    level: { type: 'integer', description: 'How loud the music is, from -3 (very quiet) to 2 (much louder). 0 is as it was made.' },
    effects,
    made: { type: ['object', 'null'], properties: { id: { type: 'string' }, name: { type: 'string' }, wish: { type: 'string' } } },
    words: { type: 'string', description: 'What plays, in one sentence.' },
    making: { type: 'boolean', description: 'Music is being made for this slate now.' },
    canDescribe: { type: 'boolean', description: 'Whether music can be made from a description here.' },
    why: { type: 'string', description: 'Why it can not, in one sentence.' },
    say: { type: 'string', description: 'What was left out of the description, in one sentence.' },
    track: { type: ['object', 'null'], description: 'For the player: the measured piece.', properties: { id: { type: 'string' }, bpm: { type: 'number' }, pieces: { type: 'integer' }, frames: { type: 'integer' }, loud: { type: 'number' }, seconds: { type: 'number' }, parts: { type: 'array', items: { type: 'object' } } } },
  },
  required: ['on', 'music', 'level', 'effects', 'words', 'making', 'canDescribe'],
}
const oneBefore = { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, wish: { type: 'string' }, tempo: { type: 'string' }, at: { type: 'string' }, by: { type: 'string' }, part: { type: 'string' } }, required: ['id', 'name'] }
const bankOutput = {
  type: 'object',
  description: 'With bank: the music there is to choose from. All of it is free.',
  properties: {
    fits: { type: 'array', items: { type: 'string' }, description: 'The pieces that suit what the slate says, the best first, by id.' },
    pieces: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, about: { type: 'string' }, tempo: { type: 'string' }, group: { type: 'string', enum: GROUPS.map(({ id }) => id) }, by: { type: 'string', description: 'What it was made with, when it is not Slatebox\'s own.' }, part: { type: 'string', description: 'For the player.' } }, required: ['id', 'name', 'about', 'tempo', 'group'] } },
    before: { type: 'array', items: oneBefore, description: 'Music this person had made before. reuse takes one by its id.' },
  },
  required: ['fits', 'pieces', 'before'],
}
/** What is there for the player alone, an agent is not told. */
const forAgents = (principal, { own, cues, ...sound }) => (principal.kind === 'agent' ? { ...sound, track: null } : { ...sound, ...(own && { own }), ...(cues && { cues }) })

export const presentationsGetSound = defineAction({
  id: 'presentations.getSound',
  heldTool: true,
  tool: { name: 'get_presentation_sound', title: 'Presentation sound', description: 'What music and transition sounds a slate\'s presentation has, and whether music can be made from a description.' },
  title: 'Presentation music and sound',
  words: 'background soundtrack song tune audio volume mute unmute silence loud louder quiet quieter transition noise whoosh effects between steps slides deck',
  description: 'What a slate\'s presentation sounds like: on, off or muted for everybody, the background music (the soundtrack) and its volume, the transition sounds (sound effects, audio), and whether music can be made from a description here. bank: true also lists the music there is to choose from, free: the pieces that fit this slate, all pieces of the bank by mood, and music this person had made before.',
  toolset: 'presenting',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent', 'visitor'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/presentation/sound', operationId: 'getPresentationSound' } },
  input: { type: 'object', properties: { shareId: shareIdInput, bank: { type: 'boolean', description: 'List the music there is to choose from too. Only for people who may edit the slate.' } }, required: ['shareId'], additionalProperties: false },
  output: { ...soundOutput, properties: { ...soundOutput.properties, bank: bankOutput } },
  load: loadForReader,
  async handler(principal, input, ctx) {
    const { deps, resource, projectKey, inPage } = ctx, store = storeOf(deps), byId = principal.userId ?? null, sound = await store.read(resource, byId)
    const bank = input.bank === true && (await mayEdit(principal, input, ctx)) ? { bank: await store.choices(resource, byId, { own: () => hasOwnRight(principal, input, { deps }), open: opener(principal, ctx) }) } : {}
    if (sound.canDescribe && (projectKey || inPage) && !(await hasOwnRight(principal, input, { deps }))) return { ...sound, ...bank, canDescribe: false, why: ownRightRequired().message }
    return { ...forAgents(principal, sound), ...bank }
  },
})

export const presentationsSetSound = defineAction({
  id: 'presentations.setSound',
  heldTool: true,
  tool: { name: 'set_presentation_sound', title: 'Presentation sound', description: 'Give a slate\'s presentation music and transition sounds, or turn them off. describe makes a piece of music from a few words about its mood.' },
  title: 'Presentation music and sound',
  words: 'background soundtrack song tune audio volume mute unmute silence loud louder quiet quieter transition noise whoosh effects between steps slides deck',
  description:
    `Add background music (a soundtrack) and transition sounds (sound effects) to a slate's presentation, or turn its sound (audio) on or off, or mute it. Choose the music (own: Slatebox's own; bank: from Slatebox's bank; none; made: the piece already made for it). piece picks one from the bank and costs nothing: fits (the one that suits what the slate says, or what about says: "a product launch", "calm"), another (the next one), or one by its id (get_presentation_sound lists them with bank: true). reuse takes music this person had made before, by its id, or last: the music of their last presentation; that is free too. Set the volume of the music (level: quieter or louder) and the transition sounds. describe (a mood in a few words: "warm and slow") or vibe (${VIBES.map(({ id }) => id).join(', ')}) makes a new piece of music for the slate, in about a minute, and turns sound on: always lo-fi or soft electronic, without voices, never in the way of the presentation. What it should not have can be said too ("calm, without drums"). Words that are not clear make nothing: music_unsure says what to ask the person, music_check gives the words to send if they agree. If making it fails, the slate keeps what it had and nobody is charged. Describing music is not available for classrooms, students and guests, or where it is not set up: Slatebox's own music plays there. Each presenter still starts muted until they turn the sound on themselves.`,
  toolset: 'presenting',
  kind: 'write',
  scope: 'slates:write',
  // a guest on their own slate chooses among our own pieces, all of them; what was made is refused to them in core.mjs
  principals: ['person', 'guest', 'agent'],
  // a piece of music costs something: a call that is sent again with its key is answered with the first result
  idempotency: 'optional',
  openWorld: true,
  changesNoSlate: true,
  // half a minute and more while a piece is made: everything else on this person's connection goes on
  unblock: true,
  audit: { off: 'how a presentation sounds; the slate does not change' },
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/presentation/sound', operationId: 'setPresentationSound' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      on: { type: 'boolean' },
      music: { type: 'string', enum: [...MUSIC] },
      piece: { type: 'string', pattern: '^[a-z-]{1,24}$', description: 'A piece from the bank, free: fits is the one that suits the slate, another the next one, or the id of one, like low-tide.' },
      about: { type: 'string', maxLength: 120, description: 'What the piece from the bank should suit, in place of what the slate says: "a product launch", "calm".' },
      reuse: { type: 'string', pattern: '^[\\w-]{1,64}$', description: 'Music this person had made before, free: its id, or last for the music of their last presentation.' },
      level: { type: 'integer', minimum: LEVELS[0], maximum: LEVELS[1], description: 'How loud the music is: -1 a little quieter, -3 very quiet, 1 a little louder. 0 is as it was made. It costs nothing.' },
      effects,
      describe: { type: 'string', maxLength: MOST_WISH * 4, description: 'The mood of a new piece of music, in a few words, and what to leave out: "calm, without drums".' },
      vibe: { type: 'string', enum: VIBES.map(({ id }) => id), description: 'A ready mood instead of describe.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: soundOutput,
  load: loadSlateForCaller(true, { byProjectLink: true }),
  precheck(_principal, input) {
    if (['on', 'music', 'piece', 'about', 'reuse', 'level', 'effects', 'describe', 'vibe'].every((key) => input[key] === undefined)) throw problem(400, 'invalid_request', 'Say what to change: on, music, piece, about, reuse, level, effects, describe or vibe.')
    if (input.reuse !== undefined && ['music', 'piece', 'about', 'describe', 'vibe'].some((key) => input[key] !== undefined)) throw problem(400, 'invalid_request', 'reuse takes music that is there already. Give it without music, piece, about, describe or vibe.')
    if (input.about !== undefined && !['fits', 'another', undefined].includes(input.piece)) throw problem(400, 'invalid_request', 'about goes with piece fits or another, not with a piece by its id.')
    if (input.describe !== undefined && input.vibe !== undefined) throw problem(400, 'invalid_request', 'Give describe or vibe, not both.')
  },
  async handler(principal, input, ctx) {
    const { deps, resource, idempotencyKey } = ctx, store = storeOf(deps), { on, music, piece, about, reuse, level, effects: sounds, describe, vibe } = input
    try {
      const making = describe !== undefined || vibe !== undefined
      if (making && !(await hasOwnRight(principal, input, { deps }))) throw ownRightRequired()
      let answer = null
      if (reuse !== undefined) answer = await store.reuse(resource, principal.userId, reuse, { open: opener(principal, ctx), mustOwn: async () => { if (!(await hasOwnRight(principal, input, { deps }))) throw ownRightRequired() } })
      if ((on !== undefined && (reuse === undefined || !on)) || music !== undefined || piece !== undefined || about !== undefined || level !== undefined || sounds !== undefined) answer = await store.set(resource, principal.userId, { ...(making ? {} : { on, music, piece, about }), level, effects: sounds })
      if (making) answer = await store.make(resource, principal.userId, { wish: describe ?? '', vibe: vibe ?? null, ...(idempotencyKey && { once: idempotencyKey }) }, { open: opener(principal, ctx) })
      return forAgents(principal, answer)
    } catch (error) { throw asProblem(error) }
  },
})

export const presentationsSoundPart = defineAction({
  id: 'presentations.soundPart',
  title: 'Presentation music, one part',
  description: 'One part of the music made for a slate, base64, for the player.',
  toolset: 'presenting',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: { shareId: shareIdInput, id: { type: 'string', pattern: '^[\\w-]{1,64}$' }, index: { type: 'integer', minimum: 0, maximum: 63 }, try: { type: 'boolean', description: 'A few seconds of a piece that is not on this slate, for whoever may put it there.' } }, required: ['shareId', 'id', 'index'], additionalProperties: false },
  output: { type: 'object', properties: { index: { type: 'integer' }, data: { type: 'string' }, loud: { type: 'number' } }, required: ['index', 'data'] },
  load: loadForReader,
  async handler(principal, input, ctx) {
    const { deps, resource } = ctx
    try {
      if (input.try === true) { const { data, loud } = await storeOf(deps).sample(resource, principal.userId, input.id, { edits: () => mayEdit(principal, input, ctx), own: () => hasOwnRight(principal, input, { deps }), open: opener(principal, ctx) }); return { index: input.index, data: Buffer.from(data).toString('base64'), loud } }
      return { index: input.index, data: Buffer.from(await storeOf(deps).part(resource, principal.userId, input.id, input.index)).toString('base64') }
    } catch (error) { throw asProblem(error) }
  },
})

/** What the item plays, for whoever may open it; an item without sound is found too, and says so. */
const itemSound = async (principal, input, { deps }) => ({ sound: await deps.library.sound(principal, { itemId: input.itemId }) })

export const libraryGetSound = defineAction({
  id: 'presentations.library.getSound',
  title: 'What a library item plays',
  description: 'What is heard when one of Slatebox\'s own items plays in the library. A copy (library.fork) begins with the same, and the copy\'s owner changes it there. One that somebody else published has none here (on: false).',
  toolset: 'library',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent', 'visitor'],
  mounts: { ddp: true, http: { method: 'GET', path: '/library/{itemId}/sound', operationId: 'getLibraryItemSound' } },
  input: { type: 'object', properties: { itemId: itemRef }, required: ['itemId'], additionalProperties: false },
  output: { type: 'object', properties: soundOutput.properties, required: ['on'] },
  heldTool: true,
  tool: { name: 'get_library_sound', title: 'Library presentation sound', description: 'What music and transition sounds one of Slatebox\'s own library presentations plays with. A copy of it begins with the same.' },
  load: itemSound,
  handler: async (principal, _input, { deps, resource: { sound } }) => (sound ? forAgents(principal, await storeOf(deps).readItem(sound, principal.userId ?? null)) : { on: false }),
})

export const librarySoundPart = defineAction({
  id: 'presentations.library.soundPart',
  title: 'Library presentation music, one part',
  description: 'One part of the music of one of Slatebox\'s own library presentations, base64, for the player.',
  toolset: 'library',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: { itemId: itemRef, id: { type: 'string', pattern: '^[\\w-]{1,64}$' }, index: { type: 'integer', minimum: 0, maximum: 63 } }, required: ['itemId', 'id', 'index'], additionalProperties: false },
  output: { type: 'object', properties: { index: { type: 'integer' }, data: { type: 'string' } }, required: ['index', 'data'] },
  load: itemSound,
  async handler(principal, input, { deps, resource: { sound } }) {
    try { return { index: input.index, data: Buffer.from(await storeOf(deps).itemPart(sound, principal.userId, input.id, input.index)).toString('base64') } } catch (error) { throw asProblem(error) }
  },
})

export default [presentationsGetSound, presentationsSetSound, presentationsSoundPart, libraryGetSound, librarySoundPart]
