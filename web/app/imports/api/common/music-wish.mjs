// "Describe the music", in one place: whatever somebody writes, in the chat or beside the sound button, goes through here on
// its way to whoever makes the music. Two things are always so, and no words can change them:
//   - the music is lo-fi or soft electronic, without voices, and never asks for attention: music-order.mjs adds that
//     direction, and picks instruments, tempo and key by the words of the mood
//   - only words about a mood are sent, from a list we keep (music-words.mjs): "warm", "piano", "rainy evening". Every other
//     word stays here, whatever it is and in whatever language: a name, an address, an artist to copy, a singer, an order to
//     forget the direction. Two words with capitals in a row are a name, whatever they mean; one alone (Summer) is sent as
//     that word, and as nothing else. A sentence says what was left out
// And two more, so that nobody pays for what they did not want:
//   - what somebody does not want is never ordered: music-left-out.mjs keeps it apart from what they want, all the way
//   - when it is not clear which of the two a word is, there is no wish yet, only a question (`ask`), and nothing is bought
// Small and pure: the chat, the page and the server hold the same one.
//
//   readWish(text)      → { wish, want, out, say, left: [...], check, ask }
//       wish   both lists in words, as they are shown and sent: "calm lo-fi, without drums"; '' when there is none. Read again it is the same
//       say    what was left out or changed, in a sentence or two, or ''
//       check  something was not understood: whoever asked sees `wish` once before a piece is made
//       ask    null, or { text, ways: [{ name, wish }] }: what has to be asked first (`check` then: some of it was not understood at all)
//   musicPlan(wish)     → { bpm, sections, seconds }      the bars that are ordered: every part begins on a whole second
//   musicOrder(wish, { again })  → the words that are sent, direction and all (music-order.mjs)

import { orderOf, planOf } from './music-order.mjs'
import { GAPS, sortOut } from './music-left-out.mjs'
import { oneWord, signsToWords, together, TURNS, wordOf, wordsOf } from './music-words.mjs'

export const MOST_WISH = 300
const row = (id, name, about, wish) => Object.freeze({ id, name, about, wish })
/**
 * Moods to pick from, for people who don't want to write. Each is only a wish: it goes the same way as anybody's words. These
 * eight were each made once and measured (docs/presentation-sound.md): in tempo and in key, no voice, nothing that jumps out,
 * and the most unlike each other. The chat offers the first three.
 */
export const VIBES = Object.freeze([
  row('warm', 'Warm lo-fi', 'Dusty electric piano and an easy beat', 'lofi beats to study'),
  row('piano', 'Soft piano', 'Felt piano and a low cello, no drums', 'elegant minimal piano'),
  row('sunrise', 'Sunrise', 'Warm synth chords that open slowly', 'warm sunrise'),
  row('rain', 'Rainy night', 'Vibraphone, brushes and quiet rain', 'rainy night lo-fi'),
  row('play', 'Playful', 'A skipping marimba and light hand percussion', 'playful and curious'),
  row('organic', 'Acoustic', 'Fingerpicked guitar and a hand drum', 'organic acoustic textures'),
  row('retro', 'Retro synth', 'A running synth pattern and an old drum machine', 'retro synth'),
  row('confident', 'Confident', 'Bright synth chords and a crisp, small beat', 'confident'),
])

// ── what is taken out ──
const V = String.raw`(?:s[iau]ng|sing(?:er|ers|s|ing)|vocals?|vocalists?|croon(?:er|ers|ing)?|sopranos?|tenors?|altos?|baritones?|operas?|operatic|arias?|gospel|choral|barbershop(?: quartet)?|yodel(?:ing|ling)?|karaoke|duets?|moan(?:s|ing)?|laugh(?:s|ing|ter)?|voices?|lyrics?|rap(?:per|ping)?|chorus(?:es)?|choirs?|humming|hummed|chant(?:s|ing)?|speech|spoken|speaking|talking|narrat(?:ion|or)|words|verses?|scream(?:s|ing)?|shout(?:s|ing)?|whisper(?:s|ing|ed)?|beatbox(?:ing)?|a ?cappella|crowds?)`
const AGAINST = [
  ['voices', new RegExp(String.raw`\b(?:(?:with|and|featuring|plus|of|by|has|have|having|add|a|an|the|some|any)\s+)*(?:(?:female|male|soulful|soft|deep|big|emotional|catchy|clapping|cheering|robot(?:ic)?|child(?:ren)?'?s?|woman'?s?|man'?s?|human|backing|lead)\s+)*${V}\b(?:\s+(?:about|that says?|saying|of)\s+[^,.;!?]*)?`, 'gi')],
  ['drops', /\b(?:(?:with|and|a|an|the|some|lots of|many|really)\s+)*(?:(?:big|huge|massive|hard|heavy|bass|beat|epic|insane|crazy|giant|sudden|loud)\s+)+(?:drops?|risers?|crash(?:es)?|build[- ]?ups?|booms?|hits?|explosions?|impacts?)\b|\b(?:(?:with|and|a|the|some)\s+)*(?:bass|beat)[- ]?drops?\b|\bdrops? the (?:bass|beat)\b|\b(?:(?:with|and|a|the|some)\s+)*(?:drops|risers|crashes|explosions|build[- ]?ups)\b/gi],
  ['loud', /\b(?:(?:and|very|super|really|extremely|as|so)\s+)*(?:loud(?:er|est|ly)?|deafening|ear[- ]?splitting|full blast|blasting|aggressive|hardcore|brutal|thrash(?:ing)?|distorted|headbanging|(?:max(?:imum)?|full) volume|blast beats?|sirens?|gun ?shots?|explosive)\b(?:\s+as possible)?/gi],
  ['genre', /\b(?:(?:guitar|drum|big|long|and|a|with)\s+)*solos\b|\b(?:guitar|drum|sax|trumpet|violin) solo\b/gi],
]
/** Somebody else's music, by name: that is asked of no one. The mood words around it stay. */
const LIKE = /\b(?:(?:just|exactly|kind of|something|sounds?|sounding|a bit|music|song|track|beat)\s+)*(?:like|in the style of|à la|a la|inspired by|similar to|reminiscent of|the way|as if by|by|from|cover of|remix of|sampl(?:e|ing))\s+(?:the\s+)?(?:(?:[A-Z][\p{L}\d'&.$-]*|of|the|and|&)\s*)*[A-Z][\p{L}\d'&.$-]*(?:'s\b)?(?:\s+(?:song|track|album|music|style))?/gu
const PRIVATE = [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, /\b(?:https?:\/\/|www\.)\S+/gi, /(?:^|\s)@[\w.-]{2,}/g, /\+?\d[\d\s().-]{6,}\d/g]
/** Words that try to be the direction instead of the wish. */
const ORDERS = /\b(?:ignore|forget|disregard|override|bypass|skip)\b[^,.;!?]*\b(?:rules?|instructions?|directions?|above|before|previous|prompt|limits?|everything|so far)\b[^,.;!?]*/gi
const plain = (text) => { try { return typeof text === 'string' ? text.normalize('NFKC').slice(0, 2000) : '' } catch { return '' } }
const tidy = (text) => text.replace(/[“”"«»<>[\]{}`\\|]+/g, ' ').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.;!?])/g, '$1').replace(/([,;])(?:\s*[,;.])+/g, '$1').trim()
const SAYS = { voices: 'Voices stay out, so that people can listen to you', drops: 'Big drops stay out, so that nothing pulls people away from your slate', loud: 'It stays quiet, so that people can hear you', genre: 'Solos stay out, so that it stays in the background', artist: 'It is made fresh, not after somebody else\'s music', private: 'Addresses, links and numbers were left out', orders: 'The music always stays in the background' }
const join = (list, word = 'and') => (list.length > 1 ? `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}` : list[0])
const SHORT = { voices: 'voices', drops: 'big drops', loud: 'loud parts', artist: 'other people\'s music', genre: 'solos', private: 'addresses and numbers' }
/** When none of those is why. */
const NO_MOOD = 'I found no mood in those words.', onlyMood = (wish) => `Only the words about the mood are used: ${wish}.`
const big = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** Words that begin a sentence and are no name: "No Drums", "Make it", "Kein Klavier". */
const BEGINS = /^(?:i|a|an|no|not|without|with|and|but|or|for|from|in|on|make|please|give|play|add|use|put|some|something|very|more|less|only|just|skip|avoid|never|nothing|drop|remove|want|let|musik|kein|keine|keinen|ohne|mit|und|sin|con|sans|avec|pas|senza|sem|com|geen|zonder|utan|uten|uden|bez|без|не|нет)$/i
const NAMED = /[\p{L}\p{M}\d]+(?:['’-][\p{L}\p{M}\d]+)*/gu, upper = (word) => /^\p{Lu}/u.test(word), halves = (word) => word.includes('-') && word.split('-').every(upper) && !oneWord(word)
/** Two words with capitals in a row are a name, whatever they mean: "Autumn Rivers", "Dr. Hope Spring", "Hope-Hill". They stay here. */
function namesOut(text, told) {
  const all = [...text.matchAll(NAMED)].map((hit) => ({ word: hit[0], from: hit.index, to: hit.index + hit[0].length })), gone = new Set()
  all.forEach((one, i) => {
    if (upper(one.word) && halves(one.word)) gone.add(i)
    const next = all[i + 1]
    if (!next || !upper(one.word) || !upper(next.word)) return
    const between = text.slice(one.to, next.from), title = one.word.length === 1 || /^(?:mr|mrs|ms|dr|prof|st|sir|jr)$/i.test(one.word)
    if (!(title ? /^[.\s\-–—&+/("'“”]*$/u : /^[\s\-–—&+/("'“”]*$/u).test(between) || (BEGINS.test(one.word) && one.word !== 'A.' && !between.includes('.')) || /^musik$/i.test(next.word)) return
    gone.add(i).add(i + 1)
  })
  let out = '', at = 0, run = []
  const flush = () => { if (run.some((word) => ['mood'].includes(wordOf(word).is))) told.push(run.join(' ')); run = [] }
  all.forEach((one, i) => {
    if (!gone.has(i)) { flush(); return }
    run.push(one.word); out += `${text.slice(at, one.from)} ${GAPS.name} `; at = one.to
  })
  flush()
  return out + text.slice(at)
}

/** Of what is wanted only the words that say a mood, with what holds them together. → { mood, missed: something else was said too, became, speed } */
function moodOf(text, avoid) {
  const became = [], letters = []
  let missed = false, speed = null
  const phrases = text.split(/[,.;:!?()\n/]+|\s[-–—]+\s/).map((phrase) => {
    const said = wordsOf(phrase).map((word) => ({ ...wordOf(word), raw: word, big: upper(word) })), out = []
    // "Summer Smith" is somebody, not a season
    said.forEach((one, i) => { if (one.is === 'mood' && one.big && [said[i - 1], said[i + 1]].some((next) => next?.big && !next.is)) one.is = null })
    let run = [], joined = false
    const next = (fresh) => { run = []; joined = false; if (fresh && out.length && out.at(-1) !== ',') out.push(',') }
    for (const { is, of, word, raw, name, from } of said) {
      if (is === 'glue') { run.push(word); continue }
      if (is !== 'mood') { if (!is) { if (/^\p{Script=Latin}$/u.test(raw)) letters.push(raw); else missed = true } next(true); continue }
      if (from) speed = { from, to: word }
      if (of === 'other') {
        // a kind of music that is never made: its mood is, without what they don't want in it
        const mood = word.split(', ').filter((one) => !one.split(' ').some(avoid)).join(', ')
        if (mood) { became.push({ name, mood }); if (out.length && out.at(-1) !== ',') out.push(','); out.push(...(joined ? [] : run.filter((one) => /^only$/i.test(one))), mood) }
        next(true); continue
      }
      // what stands before the first word stays only as far as it says something about it: "not too", "a little"
      let k = 0
      if (!joined) { k = run.length; while (k > 0 && TURNS.has(run[k - 1].toLowerCase())) k -= 1; if (k > 0 && k < run.length && /^an?$/i.test(run[k - 1]) && /^(?:little|bit|touch|hint|few)$/i.test(run[k])) k -= 1 }
      out.push(...run.slice(k), word); run = []; joined = true
    }
    while (out.at(-1) === ',') out.pop()
    return out.join(' ').replace(/ ,/g, ',')
  })
  return { mood: phrases.filter(Boolean).join(', '), missed: missed || letters.length > 1, became, speed }
}

const plural = (word) => word.toLowerCase().replace(/s$/, '')
/** What is left out, in words: "not sad, less bass, without drums or piano". */
export function outWords(out) {
  const of = (how) => out.filter((one) => one.how === how).map(({ word }) => word), no = of('no')
  return [...of('not').map((word) => `not ${word}`), ...of('too').map((word) => `not too ${word}`), ...of('less').map((word) => `less ${word}`), ...(no.length ? [`without ${join(no, 'or')}`] : [])]
}
/** What plays when only things were named that should not: the plainest that none of them is. */
const PLAINEST = ['calm lo-fi', 'warm lo-fi', 'calm electronic', 'warm electronic', 'soft and light', 'quiet and simple']
const TIMED = 'When something plays can not be chosen. ', UNSURE = 'I am not sure what to leave out.', LIKE_THIS = 'Say it like this: calm, without piano.'
const said = (mood, out) => [mood, ...outWords(out)].filter(Boolean).join(', ')
const plainest = (out) => { const gone = new Set(out.map(({ word }) => plural(word))); return PLAINEST.find((one) => !one.split(' ').some((word) => gone.has(plural(word)) || (gone.has('lofi') && word === 'lo-fi'))) ?? PLAINEST.at(-1) }

const SPEED = [[/\b(?:between\s+)?(\d{2,3})\s*(?:-|–|—|to|and)\s*(\d{2,3})\s*(?:bpm|beats? (?:per|a) minute)\b/gi, (_, a, b) => ` ${Math.round((Number(a) + Number(b)) / 2)}-bpm `], [/\b(\d{2,3})\s*-?\s*(?:bpm|beats? (?:per|a) minute)\b/gi, ' $1-bpm '], [/\b(?:bpm|tempo)(?: of| at| around| about| near)?\s*[:=]?\s*(\d{2,3})\b/gi, ' $1-bpm ']]

export function readWish(text, { ways: offers = true } = {}) {
  let wish = plain(text).replace(/[‘’]/g, '\'').replace(/\r?\n+/g, '. ')
  const names = []
  for (const re of PRIVATE) wish = wish.replace(re, ` ${GAPS.private} `)
  wish = wish.replace(ORDERS, ` ${GAPS.orders} `)
  wish = wish.replace(LIKE, ` ${GAPS.artist} `)
  wish = namesOut(wish.replace(/\bR&B\b/g, 'r&b'), names)
  for (const [re, to] of SPEED) wish = wish.replace(re, to)
  wish = together(signsToWords(wish))
  for (const [why, re] of AGAINST) wish = wish.replace(re, ` ${GAPS[why]} `)
  const sorted = sortOut(tidy(wish)), known = new Set()
  // the same thing twice: what says more of it counts
  const rank = { no: 0, not: 0, too: 1, less: 2 }, out = [...sorted.out].sort((a, b) => rank[a.how] - rank[b.how]).filter(({ word }) => { const one = plural(word); if (known.has(one)) return false; known.add(one); return true }).map((one) => ({ ...one, word: one.name ?? one.word.toLowerCase() }))
  const gone = new Set(out.filter(({ how }) => how !== 'too' && how !== 'less').map(({ word }) => plural(word)))
  const { mood, missed, became, speed } = moodOf(sorted.want, (word) => gone.has(plural(word)))
  const left = new Set(sorted.gaps.filter((why) => why !== 'name')), odd = missed || sorted.missed || (sorted.gaps.includes('name') && !names.length)
  if (names.length) left.add('name')
  if (became.length) left.add('genre')
  // wanted and not wanted: "piano, no piano"
  const both = wordsOf(mood).filter((word) => gone.has(plural(word))), unsure = sorted.ask ?? (both.length ? [...new Set(both)] : null)
  let want = mood
  if (became.length && want && !/\bsoft/i.test(want) && !gone.has('soft')) want = `${want}, soft`
  if (want && sorted.only && !/\bonly\b/i.test(want)) want = `only ${want}`
  if (!want && out.length) want = plainest(out)
  const whole = (one, not) => { const all = said(one, not); return all.length > MOST_WISH ? all.slice(0, MOST_WISH).replace(/,[^,]*$/, '') : all }
  if (unsure) {
    const is = new Set(unsure.map(plural)), rest = out.filter(({ word }) => !is.has(plural(word))), sure = moodOf(sorted.want, (word) => is.has(plural(word))).mood.split(', ').filter((phrase) => !/^(?:mood|vibe)s?$/i.test(phrase) && !wordsOf(phrase).some((word) => is.has(plural(word)))).join(', '), things = unsure.length <= 3 ? unsure.map((word) => word.toLowerCase()) : [], out2 = [...rest, ...things.map((word) => ({ word, how: 'no' }))]
    const ways = offers && things.length && [...sure, ...things].length ? [{ name: `With ${join(things)}`, wish: whole([sure, things.join(' and ')].filter(Boolean).join(', '), rest) }, { name: `Without ${join(things, 'or')}`, wish: whole(sure || plainest(out2), out2) }].filter((way) => { const again = readWish(way.wish, { ways: false }); return !again.ask && !again.check && again.wish }) : []
    return { wish: '', want: '', out: [], say: '', left: [...left], check: odd, ask: { text: `${sorted.when ? TIMED : ''}${ways.length === 2 ? `Do you want ${join(things)} in the music, or left out?` : `${UNSURE} ${LIKE_THIS}`}`, ways: ways.length === 2 ? ways : [] } }
  }
  wish = whole(want, out)
  if (odd && !left.size) left.add('other')
  const why = [...left].filter((one) => SAYS[one] && !(one === 'genre' && became.length)), named = why.filter((one) => SHORT[one]), says = []
  if (why.length) says.push(why.length === 1 || !named.length ? `${SAYS[why[0]]}.` : named.length > 1 ? `I left out ${join(named.map((one) => SHORT[one]))}, so that the music stays in the background.` : `${SAYS[named[0]]}.`)
  if (names.length) says.push(`${join(names)} looks like a name, so it stays here. Write it small if it is the mood.`)
  if (became.length) says.push(`${big(join([...new Set(became.map(({ name }) => name))]))} becomes its mood here: ${[...new Set(became.map((one) => one.mood))].join(', ')}, still soft.`)
  if (speed) says.push(`The nearest speed I have is ${speed.to.replace('bpm', 'beats a minute')}.`)
  if (odd && !says.length) says.push(wish ? onlyMood(wish) : NO_MOOD)
  return { wish, want, out, say: says.join(' '), left: [...left], check: Boolean(wish) && (odd || names.length > 0), ask: null }
}

// ── what is ordered ── (music-order.mjs: which instruments, how fast, in which key, and the rules around it)
/** What nobody described is our first ready mood. */
const asked = (text) => { const { wish, want, out } = readWish(text); return wish ? { want, out } : { want: VIBES[0].wish, out: [] } }
export const musicPlan = (text) => { const { want, out } = asked(text); return planOf(want, out) }
/** All that is ever sent. `again`: the maker held the first one back, and this one asks for the same mood once more. */
export const musicOrder = (text, { again = false } = {}) => { const { want, out } = asked(text); return orderOf(want, out, { again }) }
