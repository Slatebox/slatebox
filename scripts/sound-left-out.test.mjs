// What people do not want in the music, said the way people say it (music-left-out.mjs). Two things are wrong here, and only two:
// a thing somebody left out is ordered all the same, or a piece is bought although it was not clear what they meant.
import test from 'node:test'
import assert from 'node:assert/strict'
import { musicOrder, readWish } from '../web/app/imports/api/common/music-wish.mjs'
import { refineSound, soundAsk } from '../web/app/imports/api/common/slate-sound.mjs'
import { createSlateSound } from '../web/app/server/sound/core.mjs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'

/** sentence | left out | wanted. "?" : it has to ask. "!" : some of it is not understood, so it is shown once before it is made. */
const SAID = `
music without drums | drums |
no heavy bass | bass |
I don't want piano | piano |
anything but jazz | jazz |
never use brass | brass |
sin piano | piano |
kein Klavier | piano |
no drums | drums |
no drums please | drums |
No Drums | drums |
without piano | piano |
without any piano | piano |
calm without piano | piano | calm
calm, no piano | piano | calm
calm but no piano | piano | calm
calm but without drums | drums | calm
no piano, calm | piano | calm
no drums, calm | drums | calm
no drums but warm | drums | warm
no drums, soft piano | drums | soft piano
no drums, just piano | drums | piano
warm lo-fi, no drums, no bass | drums bass | warm lo-fi
warm lo-fi without drums or bass | drums bass | warm lo-fi
warm lo-fi without drums and bass | drums bass | warm lo-fi
no drums and piano | drums piano |
no drums, bass or guitar | drums bass guitar |
no drums, bass, or guitar | drums bass guitar |
neither drums nor bass | drums bass |
no drums or anything loud | drums |
I don't like guitars | guitar |
I do not like the guitar | guitar |
I don't really like piano | piano |
I really don't want any drums | drums |
we don't need drums | drums |
please don't use strings | strings |
please do not add bells | bells |
don't put any drums in | drums |
don't use a guitar | guitar |
don't make it sad | sad |
don't make it too sad | sad |
do not make it jazzy | jazz |
it should not be sad | sad |
it shouldn't be dark | dark |
it must not have drums | drums |
it can't have drums | drums |
I can't stand piano | piano |
I cannot stand saxophone | saxophone |
I hate drums | drums |
I hate jazz, give me something calm | jazz | calm
I dislike guitars | guitar |
not a fan of piano | piano |
I'm not a fan of drums | drums |
not into jazz | jazz |
I am tired of piano | piano |
sick of lo-fi, something electronic | lo-fi | electronic
enough with the piano | piano |
no more piano | piano |
skip the drums | drums |
skip drums | drums |
drop the piano | piano |
lose the drums | drums |
ditch the guitar | guitar |
remove the piano | piano |
get rid of the drums | drums |
take out the drums | drums |
take the drums out | drums |
leave out the drums | drums |
leave the drums out | drums |
leave drums out, calm | drums | calm
cut the drums | drums |
cut out the bass | bass |
kill the drums | drums |
mute the drums | drums |
hold the drums | drums |
avoid drums | drums |
avoid brass, warm and slow | brass | warm slow
exclude drums | drums |
omit the bass | bass |
minus the drums | drums |
warm minus the drums | drums | warm
zero drums | drums |
with zero percussion | percussion |
with no drums | drums |
warm with no drums | drums | warm
warm w/o drums | drums | warm
warm sans drums | drums | warm
free of drums | drums |
drum-free | drums |
drumless lo-fi | drums | lo-fi
beatless ambient | beat | ambient
non-jazzy, warm | jazz | warm
drums? no thanks | drums |
piano? No. | piano |
piano, no thanks | piano |
drums: no | drums |
the piano is annoying | piano |
drums are too distracting | drums |
calm, the drums must go | drums | calm
drums drive me crazy | drums |
drums give me a headache | drums |
everything but drums | drums |
everything except the drums | drums |
anything except piano | piano |
anything other than guitar | guitar |
something other than piano | piano |
all but the drums | drums |
warm, except no drums | drums | warm
no sad piano | piano |
no loud drums | drums |
no jazz piano | piano |
not sad | sad |
not dark | dark |
not sad, not dark | sad dark |
not sad or dark | sad dark |
not sad, but hopeful | sad | hopeful
not sad, happy | sad | happy
not too dark | dark |
not too fast, calm | fast | calm
not too dark, piano | dark | piano
not so dark | dark |
never sad | sad |
nothing sad | sad |
nothing too dark, please | dark |
nothing with drums | drums |
less bass | bass |
less bass, more piano | bass | piano
less drums | drums |
fewer drums, warm | drums | warm
not too much bass | bass |
not much percussion | percussion |
hardly any drums | drums |
easy on the bass | bass |
go easy on the drums | drums |
piano instead of guitar | guitar | piano
strings rather than synths | synths | strings
instead of piano use guitar | piano | guitar
I prefer guitar over piano | piano | guitar
warm lo-fi with guitar, no piano and no drums | piano drums | warm lo-fi guitar
calm piano with no drums | drums | calm piano
calm piano without the bass and with strings | bass | calm piano strings
soft strings, no piano, slow | piano | soft strings slow
happy but not childish | childish | happy
upbeat without being childish | childish | upbeat
hopeful, never sad, no drums | sad drums | hopeful
rain sounds without thunder | thunder | rain
a rainy night with no vinyl crackle | vinyl | rainy night
no reverb, dry piano | reverb | piano
no synths | synths |
no synthesizers, acoustic guitar | synths | acoustic guitar
only piano, no drums | drums | piano
just piano, nothing else | drums bass | piano
nothing but piano | drums bass | piano
no Christmas bells | bells |
nothing jazzy | jazz |
no jazz or blues | jazz |
no techno | techno |
no techno, warm piano | techno | warm piano
anything but techno | techno |
no rock and no metal | rock metal |
sin batería | drums |
sin batería ni bajo | drums bass |
tranquila, sin piano | piano | calm
música tranquila sin batería | drums | calm
no quiero piano | piano |
nada de guitarra | guitar |
todo menos jazz | jazz |
ohne Schlagzeug | drums |
ruhig, ohne Klavier | piano | calm
ruhige Musik ohne Schlagzeug | drums | calm
keine Drums | drums |
keine Gitarre, kein Bass | guitar bass |
nicht traurig | sad |
alles außer Jazz | jazz |
sans piano | piano |
sans batterie | drums |
calme, sans batterie | drums | calm
pas de piano | piano |
je ne veux pas de guitare | guitar |
tout sauf le jazz | jazz |
senza batteria | drums |
senza pianoforte, calmo | piano | calm
niente chitarra | guitar |
sem bateria | drums |
calma, sem piano | piano | calm
geen drums | drums |
zonder piano | piano |
rustig, zonder drums | drums | calm
utan trummor | drums |
uden trommer | drums |
bez perkusji | drums |
без барабанов | drums |
спокойная, без пианино | piano | calm
ピアノなし | piano |
不要钢琴 | piano |
피아노 없이 | piano |
please no piano | piano |
I'm over piano | piano |
piano's not for me | piano |
hopefully no drums | drums |
no sad vibes | sad |
not in a sad mood | sad |
no christmas bells or drums | bells drums |
no frills, warm piano | | warm piano
piano: no, guitar: yes | piano | guitar
piano yes drums no | drums | piano
no more drums, more strings | drums | strings
strings and piano, no drums or bass | drums bass | strings and piano
epic orchestral without brass | brass | epic warm strings
epic orchestral without strings | strings | epic
rock without guitars | guitar | driving
soft, slow, no drums, no bass, no strings, no piano, no guitar | drums bass strings piano guitar | soft slow
not elevator music | elevator |
no lo-fi | lo-fi |
no synths or electronic sounds | synths |
piano-free | piano |
I'd rather not have drums | drums |
could you leave the piano out of it? | piano |
can we have it without drums? | drums |
can you not use piano | piano |
no vocals, no drums | drums |
no drums or vocals | drums |
guitar, not piano | piano | guitar
guitar not piano | piano | guitar
not piano but guitar | piano | guitar
more piano and less drums | drums | piano
slower and without drums | drums | slow
hold off on the drums | drums |
drums off | drums |
turn off the drums | drums |
piano is not needed | piano |
the guitar should go | guitar |
no piano whatsoever | piano |
something calm that has no drums | drums | calm
something that isn't sad | sad |
music that doesn't have piano | piano |
make sure there are no drums | drums |
make sure there's no piano | piano |
there shouldn't be any drums | drums |
I prefer no drums | drums |
mellow, but please spare me the piano | piano | mellow
please refrain from using drums | drums |
refrain from piano | piano |
pass on the drums | drums |
dont use drums | drums |
cant stand piano | piano |
no-piano | piano |
absolutely no drums | drums |
piano isn't my thing | piano |
no need for drums | drums |
lose the piano, keep the strings | piano | strings
keep the piano, lose the drums | drums | piano
keep out the drums | drums |
turn down the bass | bass |
no dark or sad moods | dark sad |
no kick drum | drums |
no sub bass | bass |
replace the piano with strings | piano | strings
swap piano for strings | piano | strings
change piano to strings | piano | strings
rather guitar than piano | piano | guitar
prefer strings to piano | piano | strings
more guitar than piano | piano | guitar
too much piano | piano |
drums are too loud | drums |
the bass is too heavy | bass |
too dark | dark |
strings, but not violin | | strings
piano no drums | drums | piano
warm piano no drums no bass | drums bass | warm piano
warm. no drums. piano | drums | warm piano
calm (no drums) | drums | calm
-piano | piano |
!piano | piano |
jazz? hell no | jazz |
jazz - no | jazz |
no to jazz | jazz |
ohne Drums und Bass | drums bass |
weder Schlagzeug noch Bass | drums bass |
kein Klavier, sondern Gitarre | piano | guitar
geen piano, wel gitaar | piano | guitar
que no tenga piano | piano |
que no sea triste | sad |
no uses batería | drums |
no me gusta el piano | piano |
no quiero piano sino guitarra | piano | guitar
ni piano ni guitarra | piano guitar |
sin guitarra, tranquila | guitar | calm
pas trop rapide | fast |
je n'aime pas le piano | piano |
non voglio il pianoforte | piano |
não quero piano | piano |
nie chcę perkusji | drums |
не хочу пианино | piano |
ドラムなしで穏やかな | drums | calm
没有钢琴，平静 | piano | calm
드럼 없는 음악 | drums |
piano? sure. drums? rather not | drums | piano
drums? rather not | drums |
drums, rather not | drums |
drums - better not | drums |
calm. Drums? Preferably not. | drums | calm
warm strings. Piano? I'd rather not. | piano | warm strings
rather no drums | drums |
drums? definitely not | drums |
drums? not really | drums |
Schlagzeug? Lieber nicht. | drums |
drums would ruin it | drums |
the drums would spoil the mood | drums |
calm, drums will ruin everything | drums | calm
warm, a guitar would only wreck it | guitar | warm
piano please. Drums? They'd ruin it. | drums | piano
drums ruin my talk | drums |
drums would be awful | drums |
drums get in the way | drums |
nichts mit Gitarre, bitte ruhig | guitar | calm
nichts mit Schlagzeug | drums |
bitte nichts Trauriges | sad |
nix mit Klavier, warm | piano | warm
nichts außer Klavier | drums bass | piano
rien de triste, calme | sad | calm
niente di triste | sad |
niks met piano | piano |
nada más que piano | drums bass | piano
as few drums as possible | drums |
warm with as little bass as possible | bass | warm
few drums, warm | drums | warm
only a few drums, warm | drums | warm
warm with just a hint of drums | drums | warm
calm at the end of a long day | | calm
drums? yes please | | drums
piano? sure | | piano
drums? sure, why not | | drums
guitar takes over | guitar |
rien de plus calme | | calm
not too few drums | | drums
few notes, warm | | few notes warm
drums from beginning to end | | drums
piano until the end | | piano
rain at first light ! | rain light
drums are wrong here ?
drums make things hectic ?
drums are essential ! | drums
drums would zorblax it ?
warm, the guitar would zorb everything ?
drums would be a disaster ?
drums zorb the mood ?
drums? maybe not ?
drums? what a nuisance ?
drums. No. ?
Drums! I hate them. ?
drums only at the end ?
warm piano, drums only at the end ?
no drums at the beginning ?
warm, the drums come in later ?
drums just in the last part, calm ?
calm at first, lively at the end ! | calm lively
no drums, piano ?
piano 👍 drums 👎 ?
no drums, change the piano to strings | drums piano | strings
switch to calm with strings | | calm strings
warm / no drums / guitar ?
guitar over piano ?
not jazzy, warm ?
drums or no drums ?
with or without drums ?
I don't mind drums ?
not sure about the piano ?
not without piano ?
piano, no piano ?
do we need drums? ?
don't leave out the piano ?
I can't get enough of piano ?
enough piano ?
don't you like piano? ?
calm, no kazoo ! | calm
warm, without the zorblax ! | warm
calm for the team at Initech ! | calm
`.trim().split('\n').map((line) => {
  const how = /\s([?!])(?:\s*\||$)/.exec(line)?.[1] ?? '', [text, a = '', b = ''] = line.replace(/\s([?!])(?=\s*\||$)/, ' ').split('|').map((one) => one.trim()), list = (words) => words.split(' ').filter(Boolean)
  return how === '!' ? { text, how, out: [], want: list(a) } : { text, how, out: list(a), want: list(b) }
})

/** What must not be there for each, in this file's own words: not taken from the code it checks. */
const HEARD = { drums: /drum|kick|snare|brush|shaker|percussion|clap|\bbeats?\b/i, beat: /drum|kick|snare|brush|shaker|percussion|clap|\bbeats?\b/i, percussion: /drum|kick|snare|brush|shaker|percussion|clap/i, bass: /\bbass|sub\b/i, piano: /piano|rhodes/i, guitar: /guitar/i, strings: /string|cello|violin/i, bells: /bell|celesta|glocken/i, brass: /brass|horn|trumpet/i, saxophone: /sax/i, synths: /synth|\bpad/i, jazz: /jazz/i, sad: /\bsad|melanchol/i, dark: /\bdark(?!er)/i, fast: /\bfast/i, childish: /child|toy/i, thunder: /thunder/i, vinyl: /vinyl|crackle|hiss/i, reverb: /reverb|echo/i, elevator: /elevator|easy-listening/i, 'lo-fi': /lo-?fi/i, techno: /techno/i, rock: /\brock/i, metal: /metal/i }
/** What is ordered: all that is sent, without the sentences that say what stays away and the rules that are the same for everybody. */
const ordered = (order) => order.replace(/Purely instrumental:.*?No lyrics\./s, '').replace(/ There is no [^.]*\./, '').replace(/ It is not [^.]*\./, '').replace(/ Only very little of this: [^.]*\./, '').replace(/none, and no percussion at any time/, '').replace(/none at any time/, '').replace(/\bno (?:swing|rubato|half-time|riser|drum fill|drums yet|bass yet|drums and no bass yet|drops|big hits|risers|crashes|solos|sudden stops)\b/gi, '').replace(/This is a quiet bed.*$/m, '').replace(/ If the mood asks for .*$/m, '').replace(/\b(?:Lead|Bass|Drums|Sound): /g, '').replace(/(?:first|on each|on every) beat\b|Bar 1 beat 1|beats? of/g, '').replace(/^.*?background music/, (head) => head)

test('the table is long enough, and nothing somebody left out is ordered', () => {
  assert.ok(SAID.length >= 150, String(SAID.length))
  const wrong = []
  for (const { text, how, out, want } of SAID) {
    const read = readWish(text), miss = (why) => wrong.push(`${text}  →  ${why}  [${read.wish}]${read.ask ? ` ASK ${read.ask.text}` : ''}${read.check ? ' CHECK' : ''}`)
    if (how === '?') { if (!read.ask || read.wish) miss('it did not ask'); continue }
    if (read.ask) { miss('it asked, though it is clear'); continue }
    if (!read.wish) { miss('nothing'); continue }
    if (Boolean(read.check) !== (how === '!')) miss(read.check ? 'shown first, though all of it is known' : 'made of what it did not understand')
    const order = ordered(musicOrder(text)), less = read.out.filter((one) => one.how === 'less').map(({ word }) => word)
    for (const word of out) if (!less.some((one) => HEARD[word].test(one)) && HEARD[word].test(order)) miss(`${word} is ordered: ${HEARD[word].exec(order)[0]} … ${order.slice(Math.max(0, HEARD[word].exec(order).index - 30), HEARD[word].exec(order).index + 30).replace(/\n/g, ' ')}`)
    for (const word of want) if (!read.want.toLowerCase().includes(word)) miss(`${word} is gone from what they want`)
    const again = readWish(read.wish)
    if (again.wish !== read.wish || again.ask || again.check) miss(`read again it is something else: ${again.wish}${again.ask ? ' (asks)' : ''}${again.check ? ' (check)' : ''}`)
    if (musicOrder(read.wish) !== musicOrder(text)) miss('read again it orders something else')
  }
  assert.deepEqual(wrong, [])
})

test('few of something is few in the order too, and never "none" and "a little" at once', () => {
  for (const text of ['as few drums as possible', 'few drums, warm', 'only a few drums, warm', 'calm, few drums', 'less drums, warm', 'a hint of drums, spacious and cosmic']) {
    const order = musicOrder(text)
    assert.match(order, /Drums: very sparse and hardly there: /, text); assert.doesNotMatch(order, /no percussion at any time/, text); assert.match(order, /Only very little of this: drums/, text)
  }
  assert.match(musicOrder('no drums, calm'), /Drums: none, and no percussion at any time/)
  assert.match(musicOrder('warm lo-fi'), /Drums: a laid-back boom-bap drum kit/, 'nobody asked for fewer')
})
test('when something plays can not be chosen: it says so and asks', () => {
  const { ask, wish } = readWish('warm piano, drums only at the end')
  assert.equal(wish, ''); assert.equal(ask.text, 'When something plays can not be chosen. Do you want drums in the music, or left out?')
  assert.deepEqual(ask.ways, [{ name: 'With drums', wish: 'warm piano, drums' }, { name: 'Without drums', wish: 'warm piano, without drums' }])
  assert.deepEqual(readWish('drums would zorblax it').ask.ways.map((one) => one.wish), ['drums', 'calm lo-fi, without drums'])
  assert.deepEqual(readWish('drums zorb the mood').ask.ways.map((one) => one.wish), ['drums', 'calm lo-fi, without drums'])
})

test('the server buys nothing it is not sure of, whoever calls it', async () => {
  const none = { all: [], findOne: async () => null, find: () => ({ toArray: async () => [] }), insertOne: async () => {}, updateOne: async () => {}, updateMany: async () => {}, findOneAndUpdate: async () => null, deleteMany: async () => {} }
  let sent = 0
  const ana = { _id: 'ana' }, store = createSlateSound({ sounds: none, tracks: none, parts: none, uses: none, newId: () => 'x', now: () => new Date(), provider: () => ({ name: 'google', model: 'lyria-4', key: 'k' }), factsOf: (_slate, user) => ({ user, owner: ana, classId: null, teamHasClasses: false }), fetch: async () => { sent += 1; throw new Error('sent') }, log: { warn() {} } })
  for (const { text, how } of SAID.filter((one) => one.how)) {
    const said = await store.make({ _id: 's1', userId: 'ana' }, ana, { wish: text }).then(() => 'made', (error) => error)
    assert.equal(said.code, how === '?' ? 'music_unsure' : 'music_check', text); assert.match(said.message, /Nothing was made yet\./)
  }
  assert.equal(sent, 0)
})

const HERE = { rooms: true, live: true, places: true, solids: true, sound: true }, NOW = { on: true, music: 'own', effects: { set: 'glass', soft: 0, dark: 0, short: 0 }, words: 'Slatebox music.', making: false, canDescribe: true }
const talk = () => createConversation({ here: HERE, answers: { 'presentations.getSound': NOW, 'presentations.setSound': { ...NOW, music: 'made' } } })
test('the chat reads the same two lists, in every way it is asked', () => {
  const read = (text) => { const ask = soundAsk(text); return ask?.music === 'made' ? ask.wish : ask }
  for (const [text, wish] of [
    ['music without drums', 'calm lo-fi, without drums'], ['calm music without piano', 'calm, without piano'], ['make the music calm, no drums', 'calm, without drums'], ['make the music calm but without drums', 'calm, without drums'], ['add calm piano music with no drums', 'calm piano, without drums'],
    ['I want music without bass', 'calm lo-fi, without bass'], ['take the drums out of the music', 'calm lo-fi, without drums'], ['remove the drums from the music', 'calm lo-fi, without drums'], ['no piano in the music', 'calm lo-fi, without piano'], ['less bass in the music', 'calm lo-fi, less bass'],
    ['the music should not have drums', 'calm lo-fi, without drums'], ['make the music less sad', 'calm lo-fi, less sad'], ['warm music, no brass', 'warm, without brass'],
  ]) assert.equal(read(text), wish, text)
  for (const text of ['no calm music', 'give me wedding music', 'make the music bold', 'less music, more food in the party', 'remove the piano from the list', 'no drums on this slide', 'take the bass out of the shopping list', 'without the drums note']) assert.equal(soundAsk(text), null, text)
  assert.equal(soundAsk('no music').music, 'none'); assert.equal(soundAsk('remove the music').music, 'none')
})
test('the card says what is left out, and makes just that', async () => {
  const chat = talk(), card = await chat.say('make the music calm, without drums')
  assert.deepEqual(chat.actions(), ['presentations.getSound']); assert.match(card.words, /: calm, without drums\./)
  await chat.press(card.buttons.find(({ primary }) => primary).id)
  assert.equal(readWish(chat.calls.at(-1).input.describe).wish, 'calm, without drums')
})
test('not sure: the card asks which, buys nothing, and each answer is a wish of its own', async () => {
  const chat = talk(), card = await chat.say('make the music calm with no drums, piano')
  assert.deepEqual(chat.actions(), ['presentations.getSound'], 'nothing is made'); assert.match(card.words, /^Do you want piano in the music, or left out\?/)
  assert.deepEqual(card.buttons.map(({ label, run }) => [label, run?.input.describe]), [['With piano', 'calm, piano, without drums'], ['Without piano', 'calm, without drums or piano'], ['Not now', undefined]])
  assert.ok(card.buttons.length >= 3); assert.ok(!card.buttons.some(({ primary }) => primary), 'neither answer is the one that Enter takes')
  for (const { run } of card.buttons.filter((one) => one.run)) { const read = readWish(run.input.describe); assert.ok(read.wish && !read.ask && !read.check, run.input.describe) }
})
test('a word nobody knows: the card makes what it shows, not what was typed', async () => {
  const chat = talk(), card = await chat.say('describe the music: calm for Initech')
  assert.match(card.words, /: calm\./); await chat.press(card.buttons.find(({ primary }) => primary).id)
  assert.equal(chat.calls.at(-1).input.describe, 'calm')
})
test('the refine box never makes a piece: it fills the field with both lists, or asks', () => {
  const box = (text, sound = NOW) => refineSound(text, sound)
  assert.deepEqual(box('make the music calm, without drums'), { field: 'calm, without drums', say: 'Your words are under Music & sounds. Press Make it there.' })
  assert.deepEqual(box('make the music calm with no drums, piano'), { say: 'Do you want piano in the music, or left out? Say "calm, piano, without drums" or "calm, without drums or piano".' })
  assert.deepEqual(box('make the music calm, without drums', { ...NOW, canDescribe: false, why: 'Not for classrooms.' }), { say: 'Not for classrooms.' })
  assert.deepEqual(box('change the music', { ...NOW, canDescribe: false, why: 'Not for classrooms.' }), { change: { on: true, piece: 'another' } }, 'other music is there: none has to be made')
  assert.match(box('change the music').say, /^Say what mood/); assert.equal(box('make the title bigger'), null)
  assert.deepEqual(box('make the music quieter', { ...NOW, level: 0 }), { change: { level: -1 } }); assert.deepEqual(box('no music'), { change: { music: 'none' } })
})
