// The sound of a slate's presentation, on the server: what it is set to (slateSounds, one row a slate), the piece of music that was
// made for it (slateSoundTracks, what was measured, and slateSoundParts, its sound in parts), and the making of one.
//
//   read(slate)                                what the slate has
//   set(slate, by, { on, music, piece, about, level, effects })  somebody who may edit it changes it. piece: one from the bank by its
//                                              id, 'fits' (the one that suits what the slate says, or `about`) or 'another' (the next one)
//   choices(slate, by, { open, own })          what there is to choose from: { fits, pieces, before }
//   sample(slate, by, id, { edits, own, open })  a few seconds of one of those
//   reuse(slate, by, id, { mustOwn, open })    a piece this person had made before, or 'last': what their last talk had
//   make(slate, by, { wish, vibe, once }, { open })  a piece from a few words. Whatever goes wrong, the slate keeps what it had. It is
//                                              on the slate before it is paid: nobody pays for a piece that got lost.
//                                              once: the name of the request; sent again, it gets the piece that was made for it
//   part(slate, id, index)                     one part of its sound, for the player
//   readItem(sound, by), itemPart(sound, by, id, index)   the same two for a presentation of Slatebox's own library, which nobody's slate
//                                              holds: `sound` is what the library says it plays (library/gallery-sounds.mjs)
//   keep(slate, by, sound)                     a copy of one of those begins with what it plays there
//   removeSlates(ids), removeAccount(userId)   deletes
//
// Who may have one made and who may hear it is asked of gate.mjs, here, on every call: no caller can forget to.
// "Made before": a piece belongs to the slate it was made for. Its maker may use it on another slate for as long as they could hear it on
// its own: they can open that slate (`open(slateId)` → the slate, or null; the action asks by the caller's own right), and neither slate
// is a classroom's. What is used is a copy that is the other slate's own from then on, so everything that hears, plays and deletes a
// slate's music goes on as it is, and nobody comes to a slate through its music. A piece that a newer one took the place of stays its maker's:
// it counted for something, so it goes only with its slate or their account.
// The bank (imports/api/common/bank-pieces.mjs): our own scores need nothing here. Pieces that were made once are rows of slateSoundTracks
// and slateSoundParts that belong to no slate and no account (bank-rows.mjs), put there by scripts/sound-bank-load.mjs. Where they are
// not, or for somebody who may not hear them, the score of ours that stands in for the piece plays, and nothing is said.
// Pure apart from what it is given: collections, clock, ids, fetch, the meter.
import { aimOf, cleanListed, FIRST_PIECE, MADE_WITH, pickSound, PIECES, rowOfPieces, standIn, subjectOf, tempoOf } from '../../imports/api/common/bank-pieces.mjs'
import { asSlateSound } from '../../imports/api/common/item-sound.mjs'
import { cleanSlateSound, soundWords } from '../../imports/api/common/slate-sound.mjs'
import { cleanSoundSet } from '../../imports/api/common/sound-bank.mjs'
import { MOST_WISH, musicOrder, musicPlan, readWish, VIBES } from '../../imports/api/common/music-wish.mjs'
import { IDEMPOTENCY_TTL_MS } from '../actions/idempotency.mjs'
import { bankId, PART_BYTES, wordsOf } from './bank-rows.mjs'
import { makeRefusal, mayHear, MUSIC_REFUSALS, OWN_PLAYS } from './gate.mjs'
import { askForMusic, MUSIC_WAIT_MS, MusicError } from './provider.mjs'
import { sampleId, sampleOf } from './sample.mjs'
import { makeTrack } from './track.mjs'

export class SoundError extends Error { constructor(status, code, message) { super(message); this.name = 'SoundError'; this.status = status; this.code = code } }
const refuse = (status, code, message) => { throw new SoundError(status, code, message) }
/** A row of the database stays far under its limit, and a part is one answer to the page. */
export { PART_BYTES }
/** What one request costs Slatebox, in millionths of a dollar: Google's list price on 2026-12-23. */
export const MUSIC_COST_MICROS = 100_000
/** How many pieces a person gets in a day, and how many tries, those that came to nothing among them; and everybody together. */
export const PER_DAY = Object.freeze({ made: 5, tries: 8, all: 200 })
/** So many of a slate's pieces are remembered, so that "another" comes round to the one heard longest ago. */
const HAD = 8
/** So many pieces are shown as the ones that fit, and so many as made before. Of a person's pieces no more than LOOKS are looked at. */
const FIT = 4, BEFORE = 12, LOOKS = 60
export const MUSIC_ASK = 'Say what mood the music should have, like "warm and slow".'
export const NOTHING_MADE = 'Nothing was made yet.'
export const KEPT = 'Your sound is as it was. You were not charged.'
const WHY = {
  voice: `I could hear a voice in it, so I did not use it. ${KEPT}`,
  beat: `It has no steady beat, so it could not follow your slate. ${KEPT}`,
  parts: `It could not be cut to your presentation. ${KEPT}`,
  length: `It came back too short. ${KEPT}`,
  silent: `It came back silent. ${KEPT}`,
  sound: `The music could not be read. ${KEPT}`,
  declined: `No music came back for those words. Try others. ${KEPT}`,
  busy: `The music service is busy. Try again in a minute. ${KEPT}`,
}
/** A few words of the wish, for a button: "late night, dark and calm" is "Late night". What it is made without belongs to its name. */
export const nameOf = (wish) => { const without = /(?:^|, )(without .{1,28})$/.exec(wish)?.[1]; if (without && wish.length > without.length + 2) return `${nameOf(wish.slice(0, -without.length - 2))}, ${without}`; const [first] = wish.split(/\s*[,.;:]\s*/), short = first.length >= 6 ? first : wish; return short.length > 32 ? short.slice(0, 32).replace(/\s+\S*$/, '') : short }
const FAILED = `The music could not be made just now. ${KEPT}`
const day = (at) => at.toISOString().slice(0, 10)
/** A slate's sound before anybody chose any. */
const UNTOUCHED = () => ({ on: false, music: 'own', level: 0, effects: cleanSoundSet(null), made: null, rev: 0 })
const bytesOf = (data) => new Uint8Array(data?._bsontype === 'Binary' ? data.buffer : data)

export function createSlateSound({ sounds, tracks, parts, uses, newId, now = () => new Date(), provider = () => null, factsOf, personFacts = async () => ({ unknown: true }), meter = null, fetch = globalThis.fetch, rest = () => new Promise((done) => { setImmediate(done) }), limits = PER_DAY, log = null }) {
  const OURS = PIECES.filter(({ by }) => by === 'ours')
  /** What a row of the bank is, by its own description; a row that carries none, by the app's list. */
  const listedOf = (one) => (one ? cleanListed(one.piece ?? { id: String(one._id).slice(bankId('').length) }) : null)
  /** The pieces somebody can have here: { made, all }. Without the right to hear them there are no made ones. */
  async function bank(hears) {
    const made = hears ? (await tracks.find({ bank: true }, { projection: { _id: 1, piece: 1 } }).toArray()).map(listedOf).filter(Boolean) : []
    return { made, all: [...OURS, ...made] }
  }
  const facts = async (slate, user) => { try { return await factsOf(slate, user) } catch { return { unknown: true } } }
  const rowOf = (slate) => sounds.findOne({ _id: slate._id })

  /** The slate's sound as this person has it: a piece they may not hear is our own music, and says nothing of itself. */
  async function read(slate, user) {
    const row = await rowOf(slate), kept = cleanSlateSound(row), about = await facts(slate, user), hears = mayHear({ user, facts: about })
    const refusal = makeRefusal({ provider: provider(), user, facts: about })
    return { ...(await heard(kept, hears, slate._id)), making: Boolean(row?.making && row.making.until > now()), canDescribe: !refusal, ...(refusal ? { why: refusal.message } : {}) }
  }
  /** What of a sound somebody hears, and what the player needs for it. Whoever may not hear a piece is told the score that plays, and no more. */
  async function heard(kept, hears, slateId) {
    let track = null
    if (kept.music === 'made' && hears) {
      const made = await tracks.findOne({ _id: kept.made.id, slateId })
      if (made) track = { id: made._id, ...made.track, parts: made.track.parts, pieces: made.pieces }
    }
    let listed = null
    if (kept.music === 'bank') {
      const one = await tracks.findOne({ _id: bankId(kept.piece), bank: true })
      listed = listedOf(one)
      if (one && hears) track = { id: one._id, ...one.track, parts: one.track.parts, pieces: one.pieces }
    }
    const own = !track && (kept.music === 'made' || kept.music === 'bank')
    const sound = { ...kept, ...(own ? { music: 'own' } : {}), made: hears ? kept.made : null, ...(own && kept.music === 'bank' ? { piece: kept.own ?? listed?.instead ?? standIn(kept.piece), own: undefined } : {}) }
    if (!sound.own) delete sound.own
    const plays = track && kept.music === 'bank' ? listed : sound.music === 'own' ? OURS.find(({ id }) => id === (sound.piece ?? FIRST_PIECE)) : null
    return { ...sound, ...(track && kept.music === 'bank' ? { by: MADE_WITH } : {}), ...(plays ? { name: plays.name, about: plays.about } : {}), words: soundWords(sound, track ? listed?.name : null), track }
  }

  // ── Slatebox's own library ──
  // Nobody owns the slate, so only the person decides: signed in, no guest, no student, and in no team that has classes.
  const hearsItem = async (user) => { let about; try { about = await personFacts(user) } catch { about = { unknown: true } } return mayHear({ user, facts: about }) }
  const readItem = async (sound, user) => { const kept = cleanSlateSound(asSlateSound(sound)); return { ...(await heard(kept, kept.music === 'bank' && (await hearsItem(user)), null)), making: false, canDescribe: false } }
  async function itemPart(sound, user, id, index) {
    const kept = cleanSlateSound(asSlateSound(sound)), found = kept.music === 'bank' && bankId(kept.piece) === id && (await hearsItem(user)) ? await parts.findOne({ _id: `${id}:${index}`, bank: true }) : null
    if (!found) refuse(404, 'not_found', 'This music is not here.')
    return bytesOf(found.data)
  }
  /** Only on a slate that has no sound of its own yet. Who hears what of it is asked again whenever it is read. */
  async function keep(slate, user, sound) {
    const kept = asSlateSound(sound)
    if (kept) await sounds.updateOne({ _id: slate._id }, { $setOnInsert: { ...UNTOUCHED(), ...cleanSlateSound(kept), updatedAt: now(), updatedBy: user?._id ?? null } }, { upsert: true })
  }

  /** What was heard on this person's other slates, oldest first. */
  async function heardBefore(slate, user) {
    if (!user?._id) return []
    const theirs = await sounds.find({ updatedBy: user._id, _id: { $ne: slate._id } }, { sort: { updatedAt: -1 }, limit: 12, projection: { piece: 1, effects: 1, updatedAt: 1 } }).toArray()
    return theirs.filter((row) => row.piece).sort((a, b) => a.updatedAt - b.updatedAt).slice(-3).map(({ piece, effects }) => ({ piece, set: effects?.set }))
  }
  /**
   * A piece from the bank for a slate. → { music, piece, effects?, had }. A set of transition sounds that somebody chose stays, and
   * the piece is one that goes with it; one that came with the last piece, or was never touched, may change with this one.
   * `about`: a few words it should suit ("a product launch", "calm") in place of what the slate says. "another" goes on in the same.
   */
  async function fromBank(slate, user, asked, row, was, chosen, words = '') {
    const hears = mayHear({ user, facts: await facts(slate, user) }), had = Array.isArray(row?.had) ? row.had : [], { made, all } = await bank(hears)
    const untouched = row?.setBy === 'pick' || (!row?.setBy && JSON.stringify(was.effects) === JSON.stringify(cleanSoundSet(null)))
    let piece = asked, set = chosen?.set ?? was.effects.set, free = false, aim = null
    if (asked === 'fits' || asked === 'another') {
      const said = words ? aimOf(words) : null, more = asked === 'another' && had.length > 0 && !said
      aim = said?.subject || said?.group ? { subject: said.subject, group: said.group } : more ? row?.aim ?? null : null
      free = !chosen && !more && untouched
      const subject = aim?.subject ?? subjectOf(wordsOf(slate)), plays = was.on && was.music === 'own' ? was.piece ?? FIRST_PIECE : was.piece, before = more ? had : await heardBefore(slate, user)
      // the first of ours plays by no name, and was heard all the same
      const known = asked === 'another' && plays && before.at(-1)?.piece !== plays ? [...before, { piece: plays }] : before
      const pick = (wider) => pickSound({ subject, group: aim?.group ?? null, seed: slate._id, before: known, made, effects: free ? null : set, last: more ? known.length : 3, ...wider })
      let got = pick()
      // "another" is another one: where all that was asked for is this one piece, from all that fits, and then from all there is. Beside a death nothing else is
      for (const wider of subject === 'grief' ? [{ group: null }] : [{ group: null }, { group: null, subject: null }]) if (asked === 'another' && got.piece === plays) { got = pick({ ...wider, last: known.length }); aim = null }
      ;({ piece, set } = got)
    } else if (!all.some(({ id }) => id === asked)) {
      const known = PIECES.some(({ id }) => id === asked)
      if (!hears && (known || (await tracks.findOne({ _id: bankId(asked), bank: true })))) refuse(403, MUSIC_REFUSALS.school.code, `That piece is not for classrooms, students and guests. ${OWN_PLAYS}`)
      if (known) refuse(409, 'no_piece', `That piece is not on this Slatebox. ${OWN_PLAYS}`)
      refuse(400, 'no_piece', `There is no piece of that name. There are: ${all.map(({ id }) => id).join(', ')}.`)
    }
    const one = all.find(({ id }) => id === piece)
    // a piece in a key our struck sounds are not at home in brings a set without a note, unless somebody chose theirs
    if (!free && !chosen && untouched && one.sets && !one.sets.includes(set) && set !== 'none') { set = one.sets[0]; free = true }
    return { music: one.by === 'ours' ? 'own' : 'bank', piece, aim, had: [...had, { piece, set }].slice(-HAD), ...(free ? { effects: cleanSoundSet(set) } : {}) }
  }

  /** Two people can change it in the same moment. Each change is worked out from what the slate has and kept only while it still has that; otherwise again, from what it has now. */
  async function set(slate, user, asked) {
    for (let tries = 1; ; tries += 1) if (await change(slate, user, asked, tries === 8)) return read(slate, user)
  }
  async function change(slate, user, { on, music, piece, about, level, effects }, last) {
    const row = await rowOf(slate), was = cleanSlateSound(row), chosen = effects ? cleanSoundSet(effects) : null
    // "from the bank" and no more: the one this slate had from there, or the one that fits
    const asked = piece ?? (about ? 'fits' : music === 'bank' ? (was.music === 'bank' ? null : was.piece && !OURS.some(({ id }) => id === was.piece) ? was.piece : 'fits') : null)
    const bank = asked ? await fromBank(slate, user, asked, row, was, chosen, about) : null
    const next = cleanSlateSound({
      ...was, ...(bank || music ? { own: null } : {}), ...(typeof on === 'boolean' ? { on } : bank ? { on: true } : {}), ...(music ? { music } : {}), ...(typeof level === 'number' ? { level } : {}),
      // our own music, asked for by no name, is the first of it
      ...(bank ? { music: bank.music, piece: bank.piece } : music === 'own' ? { piece: null } : {}), ...(chosen ? { effects: chosen } : bank?.effects ? { effects: bank.effects } : {}),
    })
    if (music === 'made' && next.music !== 'made') refuse(409, 'no_music', 'No music was made for this slate yet. Describe what you would like.')
    if (!row) await sounds.updateOne({ _id: slate._id }, { $setOnInsert: UNTOUCHED() }, { upsert: true })
    return sounds.findOneAndUpdate({ _id: slate._id, ...(last ? {} : { rev: row ? row.rev ?? null : 0 }) }, { $set: { on: next.on, music: next.music, piece: next.piece ?? null, own: next.own ?? null, ...(bank ? { had: bank.had, aim: bank.aim } : {}), ...(chosen ? { setBy: 'person' } : bank?.effects ? { setBy: 'pick' } : {}), level: next.level, effects: next.effects, made: next.made, updatedAt: now(), updatedBy: user?._id ?? null }, $inc: { rev: 1, ...(on === false ? { offs: 1 } : {}) } }, { returnDocument: 'after' })
  }

  // ── to choose from ──
  const rootOf = (track) => track.from ?? track._id
  /** Whether this piece is theirs, and they can still hear it on the slate it is on: then, and only then, may they take it to another. Every door asks this, and nothing else does. */
  async function theirs(track, slate, user, open) {
    if (!track || !user?._id || track.userId !== user._id) return false
    let source = null
    try { source = track.slateId === slate._id ? slate : await open(track.slateId) } catch { return false }
    return source?._id === track.slateId && mayHear({ user, facts: await facts(source, user) })
  }
  /** The pieces this person had made, newest first, each once: without the one that is on this slate now. Whoever may not hear made music, or use it on this slate, has none. */
  async function madeBefore(slate, user, now_, open) {
    const mine = await tracks.find({ userId: user._id, bank: { $ne: true } }, { sort: { createdAt: -1 }, limit: LOOKS, projection: { slateId: 1, userId: 1, name: 1, wish: 1, createdAt: 1, from: 1, 'track.bpm': 1 } }).toArray()
    const on = mine.find(({ _id }) => _id === now_), seen = new Set(on ? [rootOf(on)] : []), found = []
    for (const one of mine) {
      if (found.length === BEFORE) break
      if (seen.has(rootOf(one)) || one._id === now_ || !(await theirs(one, slate, user, open))) continue
      seen.add(rootOf(one)); found.push({ id: one._id, name: one.name, wish: one.wish, tempo: tempoOf(one.track?.bpm), at: one.createdAt.toISOString(), by: MADE_WITH, part: one._id })
    }
    return found
  }
  async function choices(slate, user, { open = async () => null, own = async () => false } = {}) {
    const row = await rowOf(slate), kept = cleanSlateSound(row), hears = mayHear({ user, facts: await facts(slate, user) }), { made, all } = await bank(hears)
    const subject = subjectOf(wordsOf(slate)), order = (one) => rowOfPieces({ subject: one, seed: slate._id, made, effects: row?.setBy === 'person' ? kept.effects.set : null })
    return {
      // where few fit, the ones for any slate come after them; beside a death or grief nothing else does
      fits: [...new Set([...order(subject), ...(subject === 'grief' ? [] : order(null))])].slice(0, FIT),
      pieces: all.map(({ id, name, about, bpm, group, by }) => ({ id, name, about, tempo: tempoOf(bpm), group, ...(by === 'made' ? { by: MADE_WITH, part: bankId(id) } : {}) })),
      before: hears && (await own()) ? await madeBefore(slate, user, kept.made?.id ?? null, open) : [],
    }
  }
  /** A few seconds of a piece that is not on this slate, for somebody who may put it there. */
  async function sample(slate, user, id, { edits = async () => false, own = async () => false, open = async () => null } = {}) {
    const none = () => refuse(404, 'not_found', 'This music is not here.')
    if (!mayHear({ user, facts: await facts(slate, user) }) || !(await edits())) none()
    let track = await tracks.findOne({ _id: id, bank: true })
    if (!track) { track = await tracks.findOne({ _id: id }); if (!track || !(await own()) || !(await theirs(track, slate, user, open))) none() }
    const found = await parts.findOne({ _id: sampleId(id), trackId: id })
    if (!found) none()
    return { data: bytesOf(found.data), loud: track.track.loud }
  }

  /** The rows of a piece for another slate, under a name of their own; those it has already are used again. → its id */
  async function copyFor(slate, user, track) {
    const root = rootOf(track), here = await tracks.find({ slateId: slate._id, userId: user._id }).toArray(), has = here.find((one) => rootOf(one) === root)
    if (has) return has._id
    const id = newId(), rows = await parts.find({ trackId: track._id, slateId: track.slateId }).toArray()
    if (rows.filter(({ index }) => typeof index === 'number').length !== track.pieces) refuse(404, 'not_found', 'This music is not here.')
    for (const row of rows) await parts.insertOne({ ...row, _id: `${id}${row._id.slice(track._id.length)}`, trackId: id, slateId: slate._id })
    const copy = { ...track, _id: id, slateId: slate._id, createdAt: now(), from: root }
    // the press that made the first one made no copy
    delete copy.once
    await tracks.insertOne(copy)
    return id
  }
  async function useAgain(slate, user, track, open) {
    const id = await copyFor(slate, user, track)
    await sounds.updateOne({ _id: slate._id }, { $set: { on: true, music: 'made', made: { id, name: track.name, wish: track.wish }, updatedAt: now(), updatedBy: user._id }, $inc: { rev: 1 } }, { upsert: true })
    await tidy(slate, user, id, open)
    return read(slate, user)
  }
  /** Of the copies this person had on a slate, those go that they can take again from where the piece was made. Nobody's only one ever does, nor a colleague's. */
  async function tidy(slate, user, now_, open) {
    for (const one of await tracks.find({ slateId: slate._id, userId: user._id }).toArray()) if (one.from && one._id !== now_ && (await theirs(await tracks.findOne({ _id: one.from }), slate, user, open))) await drop([one._id])
  }
  /** Free: no wish, no use of the day, nothing is sent. `mustOwn` throws for somebody who has the slate only by its project's link. */
  async function reuse(slate, user, asked, { mustOwn = async () => {}, open = async () => null } = {}) {
    if (!user?._id) refuse(403, MUSIC_REFUSALS.guest.code, `Sign in to use music you had made. ${OWN_PLAYS}`)
    const taken = async (track) => {
      if (!mayHear({ user, facts: await facts(slate, user) })) refuse(403, MUSIC_REFUSALS.school.code, `Music that was made is not for classrooms, students and guests. ${OWN_PLAYS}`)
      await mustOwn()
      return useAgain(slate, user, track, open)
    }
    if (asked !== 'last') {
      const track = await tracks.findOne({ _id: asked })
      if (!track || !mayHear({ user, facts: await facts(slate, user) }) || !(await theirs(track, slate, user, open))) refuse(404, 'not_found', 'That music is not here any more.')
      return taken(track)
    }
    const talks = await sounds.find({ updatedBy: user._id, _id: { $ne: slate._id } }, { sort: { updatedAt: -1 }, limit: 12 }).toArray()
    for (const row of talks) {
      const had = cleanSlateSound(row)
      if (!had.on || had.music === 'none') continue
      let source = null
      try { source = await open(row._id) } catch { /* not theirs to open any more */ }
      if (!source) continue
      // what is heard there now: one that was taken out of the bank since is the one of ours that stands in for it
      if (had.music !== 'made') return set(slate, user, { on: true, piece: (await read(source, user)).piece ?? FIRST_PIECE })
      const track = await tracks.findOne({ _id: had.made.id, slateId: row._id })
      if (!track || !(await theirs(track, slate, user, open))) refuse(409, 'no_music', 'The music of your last presentation was made by somebody else, so it stays there.')
      return taken(track)
    }
    refuse(409, 'no_music', 'None of your other presentations has music yet.')
  }

  /** One of today's tries, taken before anything is sent; two pages asking at once can't both have the last one. */
  async function take(id, field, most) {
    const until = new Date(now().getTime() + 3 * 86400_000)
    await uses.updateOne({ _id: id }, { $setOnInsert: { made: 0, tries: 0, expiresAt: until } }, { upsert: true })
    return Boolean(await uses.findOneAndUpdate({ _id: id, [field]: { $lt: most } }, { $inc: { [field]: 1 } }, { returnDocument: 'after' }))
  }
  const give = (id, field) => uses.updateOne({ _id: id, [field]: { $gt: 0 } }, { $inc: { [field]: -1 } })

  /**
   * The maker holds about one piece in four back, and says so by sending none. Then it is asked once more, for the same mood, in the time
   * the first one had: both are one try, and one price. Nobody is told; a second refusal is the answer.
   */
  async function order(wish, { model, key }) {
    const signal = AbortSignal.timeout(MUSIC_WAIT_MS), ask = (again) => askForMusic({ model, key, order: musicOrder(wish, { again }) }, { fetch, signal })
    try { return await ask(false) } catch (error) {
      if (error?.code !== 'declined') throw error
      log?.warn?.('[sound] held back; asked once more')
      return ask(true)
    }
  }

  async function draw(slate, user, { wish, name, using, id, once }) {
    const plan = musicPlan(wish)
    const { wav, instrumental } = await order(wish, using)
    if (!instrumental) throw new MusicError('voice', 'It is not said to be instrumental.')
    const work = makeTrack(wav, plan)
    let step = work.next()
    while (!step.done) { await rest(); step = work.next() }
    const { ok, why, track, data } = step.value
    if (!ok) throw new MusicError(why, `Refused: ${why}.`)
    const pieces = Math.ceil(data.length / PART_BYTES)
    for (let index = 0; index < pieces; index += 1) await parts.insertOne({ _id: `${id}:${index}`, trackId: id, slateId: slate._id, index, data: Buffer.from(data.subarray(index * PART_BYTES, (index + 1) * PART_BYTES)) })
    await rest()
    const sample = sampleOf({ track, data })
    if (sample) await parts.insertOne({ _id: sampleId(id), trackId: id, slateId: slate._id, index: 'try', data: Buffer.from(sample) })
    await tracks.insertOne({ _id: id, slateId: slate._id, userId: user._id, createdAt: now(), wish, name, provider: using.name, model: using.model, track, bytes: data.length, pieces, ...(once ? { once } : {}) })
  }
  const drop = async (ids) => { if (!ids.length) return; await parts.deleteMany({ trackId: { $in: ids } }); await tracks.deleteMany({ _id: { $in: ids } }) }

  /** On the slate, and read back from it as the person has it. → what they see. Turned off while it was being made: it is there, and the slate stays silent. */
  async function place(slate, user, { id, wish, was, offs }) {
    const made = await tracks.findOne({ _id: id }), off = was?.on === false && (was.offs ?? 0) !== offs
    await sounds.updateOne({ _id: slate._id }, { $set: { on: !off, music: 'made', made: { id, name: made.name, wish }, updatedAt: now(), updatedBy: user._id }, $inc: { rev: 1 } })
    const seen = await read(slate, user)
    if (seen.track?.id !== id) throw new MusicError('lost', 'It is not on the slate.')
    return seen
  }
  /** Nothing came of it: the slate has again what it had, and only then its rows go. What somebody changed meanwhile stays. */
  async function undo(slate, id, was) {
    const row = was && (await rowOf(slate))
    if (row?.made?.id === id) await sounds.updateOne({ _id: slate._id, 'made.id': id }, { $set: { on: row.on === true && was.on === true, music: row.music === 'made' ? was.music ?? 'own' : row.music, made: was.made ?? null }, $inc: { rev: 1 } })
    await drop([id])
  }

  async function make(slate, user, { wish: asked = '', vibe = null, once = null }, { open = async () => null } = {}) {
    const about = await facts(slate, user), using = provider(), refusal = makeRefusal({ provider: using, user, facts: about })
    if (refusal) refuse(403, refusal.code, refusal.message)
    const ready = VIBES.find((one) => one.id === vibe), { wish, say, check, ask } = readWish(ready ? ready.wish : String(asked ?? '').slice(0, MOST_WISH * 4))
    // nothing is made of words that were not understood: whoever asked sees first what it would be
    if (ask) refuse(400, 'music_unsure', `${ask.text} ${NOTHING_MADE}`)
    if (!wish) refuse(400, 'music_words', say ? `${say} ${MUSIC_ASK}` : MUSIC_ASK)
    if (check) refuse(400, 'music_check', `${say} ${NOTHING_MADE} Send "${wish}" to have that made.`)
    const at = now(), id = newId(), lock = { id, until: new Date(at.getTime() + MUSIC_WAIT_MS + 60_000) }
    await sounds.updateOne({ _id: slate._id }, { $setOnInsert: UNTOUCHED() }, { upsert: true })
    const locked = await sounds.findOneAndUpdate({ _id: slate._id, $or: [{ making: null }, { making: { $exists: false } }, { 'making.until': { $lt: at } }] }, { $set: { making: lock } }, { returnDocument: 'after' })
    if (!locked) refuse(409, 'music_making', 'Music is being made for this slate already. It takes about a minute.')
    const mine = `${user._id}:${day(at)}`, everyone = `all:${day(at)}`
    let took = false, was = null, seen = null, paid = false
    try {
      // The registry answers a request that is sent again, but it gives up on one that takes longer than a minute, and a piece can.
      // So whoever has the slate to themselves now looks whether the piece it asks for was made meanwhile
      if (once) {
        const again = await tracks.findOne({ slateId: slate._id, userId: user._id, once, wish, createdAt: { $gt: new Date(at.getTime() - IDEMPOTENCY_TTL_MS) } })
        if (again && again._id === locked.made?.id) return { ...(await read(slate, user)), making: false, say }
      }
      if (!(await take(mine, 'made', limits.made))) refuse(429, 'music_limit', `That is all the music for today: ${limits.made} pieces a person. Tomorrow there is more.`)
      took = true
      if (!(await take(mine, 'tries', limits.tries))) refuse(429, 'music_limit', `You have used your ${limits.tries} tries for today. Tries that made no music count too, but you were not charged for them. Try again tomorrow.`)
      if (!(await take(everyone, 'tries', limits.all))) refuse(429, 'music_limit', 'No more music can be made today. Try again tomorrow.')
      const name = ready ? ready.name : nameOf(wish), call = async () => {
        await draw(slate, user, { wish, name: name[0].toUpperCase() + name.slice(1), using, id, once })
        was = (await rowOf(slate)) ?? {}
        seen = await place(slate, user, { id, wish, was, offs: locked.offs ?? 0 })
      }
      // the meter is asked first whether this person can have one, and charges only when the piece is on the slate
      await (meter ? meter({ userId: user._id, slateId: slate._id, ref: `music_${id}`, costMicros: MUSIC_COST_MICROS, model: using.model }, call) : call())
      paid = true
      // from here on nothing takes it away again. The one before it stays its maker's ("Made before")
      try { await tidy(slate, user, id, open) } catch { log?.warn?.('[sound] an old copy stays') }
      return { ...seen, making: false, say }
    } catch (error) {
      if (!paid) await undo(slate, id, was).catch(() => { log?.warn?.('[sound] a piece nobody paid for stays') })
      if (took) await give(mine, 'made').catch(() => {})
      if (error instanceof MusicError) { log?.warn?.(`[sound] ${error.code}`); refuse(502, `music_${error.code}`, WHY[error.code] ?? FAILED) }
      // the meter's own answer (a balance that is empty) is said as it is; a refusal of ours too
      if (error instanceof SoundError || typeof error?.error === 'string') throw error
      log?.warn?.(`[sound] ${error?.message}`)
      refuse(502, 'music_failed', FAILED)
    } finally {
      await sounds.updateOne({ _id: slate._id, 'making.id': id }, { $unset: { making: '' } }).catch(() => {})
    }
  }

  async function part(slate, user, id, index) {
    const row = cleanSlateSound(await rowOf(slate))
    const bank = row.music === 'bank' && bankId(row.piece) === id
    if ((row.made?.id !== id && !bank) || !mayHear({ user, facts: await facts(slate, user) })) refuse(404, 'not_found', 'This music is not here.')
    const found = await parts.findOne({ _id: `${id}:${index}`, ...(bank ? { bank: true } : { slateId: slate._id }) })
    if (!found) refuse(404, 'not_found', 'This music is not here.')
    return bytesOf(found.data)
  }

  return {
    read, set, make, part, choices, sample, reuse, readItem, itemPart, keep,
    async removeSlates(ids) { const own = { slateId: { $in: ids } }; await parts.deleteMany(own); await tracks.deleteMany(own); await sounds.deleteMany({ _id: { $in: ids } }) },
    /** Their music goes with the account; a slate of somebody else's that had it plays our own again. */
    async removeAccount(userId) {
      const ids = (await tracks.find({ userId }, { projection: { _id: 1 } }).toArray()).map(({ _id }) => _id)
      await drop(ids)
      if (ids.length) await sounds.updateMany({ 'made.id': { $in: ids } }, { $set: { music: 'own', made: null }, $inc: { rev: 1 } })
      await sounds.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } })
      await uses.deleteMany({ _id: { $regex: `^${userId.replace(/[^\w-]/g, '')}:` } })
    },
  }
}
