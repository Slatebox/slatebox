// What is ordered from whoever makes the music, around a mood in somebody's words. Asked with the mood alone, every piece came
// back as electric piano, pad, soft drums and bass: the words around the wish said so. So our own table picks what plays, by
// the words of the mood: how fast, in which key, which instrument leads, what is under it, drums or none, and what it sounds
// like around them. The rules stay the same for all: no voices, no drops, a quiet bed that never asks for attention.
//
//   colorOf(wish, out)  → { id, bpm, key, lead, plays, bass, drums, extra, around, never }    the row of the table, with what the wish itself names
//   planOf(wish, out)   → { bpm, sections: [{ kind, bars }], seconds }     every part begins on a whole second
//   orderOf(wish, out, { again })  → the words that are sent; `again`: the second time, when the first was held back
//     out: what somebody does not want in it, [{ word, how: 'no' | 'not' | 'too' | 'less' }]. It never picks a row or an instrument;
//     whatever the row would have of it is something else instead, or nothing, and the order says that it stays away
//
// The wish has been read already (music-wish.mjs): only words about a mood are in it. Nothing is imported here, so that the file
// that tries it out with real requests can be this same one.

/** Tempos at which every bar line that begins a part falls on a whole second: that is how the maker is told where to begin one. At 70 that takes parts of seven bars. */
const PARTS = {
  60: [['calm', 8], ['lift', 8], ['full', 8], ['end', 6]],
  70: [['calm', 7], ['lift', 7], ['full', 14], ['end', 7]],
  80: [['calm', 8], ['lift', 8], ['full', 12], ['end', 6]],
  96: [['calm', 8], ['lift', 8], ['full', 16], ['end', 8]],
}
/** Keys that have all the notes our transition sounds are struck on (C, D, E, G, A), a dark one and a bright one of each kind. */
export const KEYS = Object.freeze(['C major', 'A minor', 'G major', 'E minor', 'F major', 'D minor'])

const EPIANO = 'electric piano', PAD = 'synth pad'
/**
 * The table. `strong`: words that nearly settle it; `also`: words that lean to it, and so do `how` and `things`, which are apart
 * only because music-words.mjs takes them from here. `lead` begins alone and leads all the
 * way; `plays` is how, always with something steady in it, so that the beat can be found; `never` is what comes by itself
 * when nobody forbids it.
 */
export const COLORS = Object.freeze([
  {
    id: 'study', bpm: 80, key: 'F major',
    strong: 'chillhop jazzhop boom-bap neo-soul nu-jazz acid-jazz bebop ragtime dixieland lofi lo-fi hip-hop hiphop study studying beats downtempo trip-hop triphop rhodes wurlitzer',
    also: 'beat chill chilled chillout chill-out chilly mellow lazy laid-back dusty groove groovy jazzy jazz soul soulful r&b rnb funk funky reading coffee cafe café coffeehouse coffeeshop bookshop library old-school keys keyboard keyboards organ lounge easy easygoing low-key relaxed relaxing unwinding warm warmth cozy cosy nostalgic nostalgia bass basses snare kick classic grainy vinyl crackle hiss noise relaxation coziness comfortable feel-good mid-tempo downbeat easy-listening sunday weekend writing learning memory memories town chillwave pleasant',
    how: 'comfy snug homey homely toasty leisurely chilling vibing vibey laidback loungy suave smoky swinging casual informal',
    things: 'espresso latte cocoa homework exam exams notebook desk diner turntable records brunch lunch dinner breakfast sofa couch blanket sweater bakery barista cookies cinnamon vanilla honey caramel chocolate lounging trombone tuba bassoon crackles boombox',
    lead: 'a dusty Rhodes electric piano', plays: 'jazzy seventh chords, played a little late and left to ring',
    bass: 'a round upright bass', drums: 'a laid-back boom-bap drum kit: dull kick, rim click snare, dusty hats', extra: 'a few muted guitar notes',
    around: 'worn cassette tape and vinyl crackle, close and dry', never: ['pad'],
  },
  {
    id: 'rain', bpm: 70, key: 'A minor',
    strong: 'spooky eerie haunting haunted noir film-noir thunderstorm rainfall raindrops rain rainy drizzle night nights nighttime midnight late storm thunder blues bluesy vibraphone',
    also: 'dark moody melancholy melancholic melancholia sad sadness somber wistful lonely solitary evening evenings city cities street streets urban fog foggy mist misty cloudy gloomy humid mysterious mystery tense suspenseful tension suspense dusk twilight lamp shadow shadows window rooftop neon train trains attic',
    how: 'creepy ghostly gothic ominous sinister brooding stormy bleak heartbroken tragic longing yearning nocturnal dim shady secretive enigmatic sorrowful solemn grave uneasy anxious nervous scary shadowy murky sultry',
    things: 'halloween heartbreak grief sorrow loneliness puddle puddles umbrella alley detective secret secrets ghost ghosts october november downtown taxi subway metro lightning mansion graveyard',
    lead: 'a mellow vibraphone', plays: 'soft even two-note chords, one on every beat, all equally quiet and ringing into each other',
    bass: 'a dark, soft double bass', drums: 'slow brushes on a snare, no kick', extra: 'a low, muted electric guitar note',
    around: 'steady soft rain on a window from the first second to the last, dim, late and close', never: ['piano', 'pad'],
  },
  {
    id: 'sunrise', bpm: 80, key: 'F major',
    strong: 'heroic triumphant epic victorious sunrise dawn daybreak morning mornings sun sunny sunshine sunlight golden sunset summer summery hopeful hope',
    also: 'bright brightness light early fresh breezy breeze optimistic uplifting glow glowing warm warmth open gentle tender kind friendly welcoming inviting spring happy happiness joy joyful beach beaches field fields meadow meadows sky skies noon midday afternoon afternoons romantic romance loving healing hawaiian caribbean tropical bossa nova bossanova brazilian latin vacation holiday holidays airy carefree caring pastel hot weekend lights beautiful lovely pretty',
    how: 'grand glorious powerful mighty brave courageous empowering soaring stirring rousing monumental blissful grateful thankful cheery jolly merry delightful delighted radiant lighthearted positive encouraging affectionate heartwarming heartfelt sunlit rosy valiant legendary elated wholesome',
    things: 'triumph victory hero heroes courage bliss gratitude easter april june july august poolside pool palm palms surf surfing picnic barbecue lemonade blossom blossoms flower flowers butterfly butterflies birdsong daylight horizon rainbow balloon balloons delight steelpan',
    lead: 'warm analog brass-like synth chords', plays: 'long chords that open slowly, with a soft pulse of short notes inside them',
    bass: 'a wide, soft synth bass', drums: 'a light shaker and a felt-soft kick, no snare', extra: 'a few high harp notes',
    around: 'wide, airy and glowing', never: ['piano'],
  },
  {
    id: 'focus', bpm: 96, key: 'D minor',
    strong: 'minimal-techno tech-house dub-techno progressive-house focus focused concentration deep-house techno garage minimalism coding pulse pulsing hypnotic work working',
    also: 'deep steady driving house electronic electronica electro idm repetitive constant drive driving serious professional technology science techy smart thinking tempo energy innovative rhythmic rhythm sequence sequences loop loops planning running train highway road moderate even writing learning office',
    how: 'concentrated productive mechanical industrial algorithmic precise logical analytical studious glitchy monotone mathematical systematic efficient attentive busy bustling robotic methodical alert disciplined',
    things: 'productivity machine machines data engineering laboratory lab factory glitch puzzle math logic clockwork computer computers robot robots',
    lead: 'a muted synth pluck', plays: 'a dry, even pattern of short low notes that slowly shifts by one note at a time',
    bass: 'a deep, round sub bass on long notes', drums: 'a soft four-on-the-floor kick and small closed hats, no snare', extra: 'one dark, filtered chord with a short echo',
    around: 'minimal, dark and dry, like a machine room far below', never: ['piano', 'pad'],
  },
  {
    id: 'play', bpm: 96, key: 'C major',
    strong: 'electro-swing pizzicato playful curious curiosity fun funny whimsical quirky marimba xylophone mallet mallets childlike childhood bouncy cute',
    also: 'cheerful joyous clever adventurous adventure light lively innocent samba tango reggae african friendly christmas celebratory celebration festive wondrous wonder pop indie pluck plucks plucked ukulele banjo swing shuffle walk walking stroll dancing cooking kitchen saturday carefree',
    how: 'comic comical silly goofy cartoonish mischievous sneaky cheeky zany wacky jumpy hopping skipping bubbly perky jaunty chipper peppy frisky zippy sprightly clumsy witty amusing humorous springy',
    things: 'comedy humor cartoon cartoons circus carnival parade party birthday toy toys puppet bongo bongos conga congas tambourine castanets triangle cowbell clap claps handclaps snap snaps woodblock woodblocks game games popcorn xylophones',
    lead: 'a wooden marimba', plays: 'a short, skipping pattern with gaps in it',
    bass: 'short plucked double bass notes', drums: 'woodblock, soft shaker and light hand percussion, no kick and no snare', extra: 'quiet pizzicato strings',
    around: 'small, dry and wooden, like toys on a table', never: ['piano', 'pad'],
  },
  {
    id: 'cosmic', bpm: 60, key: 'E minor',
    strong: 'sci-fi interstellar cosmic space spacious star stars starry universe galaxy planet planets celestial ambient atmospheric atmosphere drone drones pad pads soundscape soundscapes ethereal',
    also: 'wide floating drifting weightless heavenly dreamy dream dreams slow slowed still stillness meditative meditation mindfulness zen tranquil serene peaceful peace calm calmness quiet silence sleep sleepy nap moon moonlight sky futuristic magical magic mystical enchanted enchanting distant faraway new-age spa yoga cinematic majestic noble restful soothing reassuring lush full rich airy cloud clouds cloudlike daydream flight flying ambience quietness faint',
    how: 'alien orbital lunar solar infinite eternal vast expansive sublime transcendent spiritual sacred divine angelic otherworldly immersive surreal trippy psychedelic hovering levitating restorative swirling grounding centered mindful',
    things: 'astronaut nebula orbit eclipse aurora constellation constellations void infinity temple cathedral monastery lullaby bedtime breathing breath rocket spaceship satellite telescope theremin mellotron eternity vastness',
    lead: 'a huge analog synth pad', plays: 'slowly turning, one chord for two bars, with a quiet sequencer blip on each beat',
    bass: 'a very low, long synth drone', drums: null, extra: 'glassy high synth notes that echo far away',
    around: 'very long reverb, endless and empty', never: ['piano'],
  },
  {
    id: 'piano', bpm: 70, key: 'G major',
    strong: 'nocturne sonata harpsichord piano pianos minimal minimalist minimalistic elegant elegance classical baroque waltz graceful classy sophisticated',
    also: 'simple simplicity clean clear pure sparse delicate fragile intimate thoughtful reflective pensive contemplative luxurious timeless silky polished sleek humble honest understated subtle muted sweet bittersweet parisian french notes note melody melodies innocent ceremonial neutral classic creamy buttery lobby hotel',
    how: 'refined tasteful chic stylish formal dignified gracious poised polite modest wise sincere earnest sentimental emotional touching moving poignant poetic lyrical plain bare empty stripped-down unadorned candid discreet',
    things: 'prelude etude minuet chamber salon museum gallery ballet poem poetry candlelit wine ballroom',
    lead: 'a soft felt piano', plays: 'close to the microphone, even eighth notes low in the left hand, and few single notes above them',
    bass: 'one long, quiet double bass note in each bar', drums: null, extra: 'a hushed cello holding long low notes',
    around: 'the felt and wood of the piano, on slightly worn tape', never: ['electric piano', 'pad'],
  },
  {
    id: 'retro', bpm: 96, key: 'A minor',
    strong: 'chiptune 8-bit 16-bit arcade electropop new-wave nu-disco italo-disco city-pop retro synth synths synthesizer synthesizers synthwave synth-pop synthpop 80s vaporwave analog analogue arpeggio arpeggios arpeggiated',
    also: 'neon vintage 70s 90s 60s 50s disco digital electric futuristic cassette tape drive driving highway road cool vivid colorful city energetic dancing chillwave',
    how: 'pixelated bitcrushed cyber neon-lit eighties seventies nineties sixties fifties old-fashioned throwback',
    things: 'pixel pixels console joystick vhs sequencer sequencers laser lasers keytar drum-machine skate skating roller cyberpunk',
    lead: 'an old analog polysynth with chorus', plays: 'a running arpeggio of eighth notes',
    bass: 'a soft synth bass in steady eighth notes', drums: 'a soft old drum machine: dull kick, quiet snare, light hats', extra: 'wide, slow synth strings',
    around: 'bright, wide analog chorus, like a film title from 1984', never: ['piano'],
  },
  {
    id: 'organic', bpm: 80, key: 'G major',
    strong: 'fiddle mandolin fingerpicked bluegrass americana organic acoustic natural nature earthy wood wooden woods forest forests folk nylon guitar guitars felt campfire cabin garden harp harps ukulele',
    also: 'texture textures rural countryside river rivers stream lake lakes hill hills mountain mountains park village handpan kalimba percussion wind meadow meadows spring rainforest jungle desert earth celtic irish spanish italian mediterranean nordic scandinavian japanese indian koto sitar banjo tea home comfort comforting autumn autumnal fall travel journey trip walk walking stroll fire fireplace health wellness fresh patient unhurried comfortable',
    how: 'rustic pastoral woody leafy handmade strummed plucky greek turkish arabic persian chinese korean thai balinese moroccan egyptian russian polish german mexican cuban peruvian andean jamaican tibetan mongolian swedish norwegian danish finnish icelandic scottish portuguese',
    things: 'lute dulcimer oud bouzouki zither lyre shamisen erhu guzheng pipa tabla djembe cajon gamelan ocarina panpipes recorder bamboo strum strumming melodica concertina bagpipes farm barn orchard vineyard harvest thanksgiving september leaves moss pine canyon prairie savanna valley valleys cliff cliffs trail trails hike hiking camping camp tent canoe fishing gardening pottery craft bird birds cricket crickets bonfire hearth cottage lodge',
    lead: 'a fingerpicked nylon guitar', plays: 'an even picking pattern, with the fingers heard on the strings',
    bass: 'a quiet upright bass', drums: 'soft hand drum and seed shaker, no drum kit', extra: 'a few kalimba notes',
    around: 'a small wooden room, no synths in front', never: ['piano', 'pad'],
  },
  {
    id: 'confident', bpm: 96, key: 'C major',
    strong: 'ambitious determined confident confidence proud professional corporate business startup modern contemporary motivating motivational motivation inspiring inspirational inspired inspiration house',
    also: 'uplifting energizing energetic energy lively upbeat uptempo exciting excited fast quick smart innovative crisp sleek polished driving groovy celebration city skyline studio sparkling sparkly optimistic clean bright dramatic office',
    how: 'decisive assertive sporty athletic successful progressive collaborative trendy fashionable hip slick snappy brisk punchy zesty dynamic active vibrant vigorous spirited stimulating enthusiastic passionate fiery daring fearless bold strong commercial persuasive swift rapid speedy',
    things: 'workout gym fitness training cycling winning winner success achievement progress growth teamwork ambition determination strength power fashion runway keynote conference webinar marketing advertising sports sport race racing marathon kickoff',
    lead: 'short bright synth chords', plays: 'played off the beat in a steady, easy pattern',
    bass: 'a firm, warm electric bass that moves', drums: 'a crisp, small electronic kit: kick, finger snap, open hats, played softly', extra: 'a muted funk guitar, very quiet',
    around: 'modern, clean and bright, close up', never: ['piano', 'pad'],
  },
  {
    id: 'water', bpm: 60, key: 'D minor',
    strong: 'aquatic liquid underwater water ocean oceans sea seas wave waves seaside coast swimming sailing waterfall island islands',
    also: 'deep floating drifting cool dub echo echoes delay reverb lake river fuzzy hazy velvety smooth silky weightless spa',
    how: 'fluid flowing wavy rippling tidal bubbling submerged blurry blurred muffled melting coastal marine nautical sandy',
    things: 'flow ripple ripples tide tides lagoon reef coral dolphin dolphins whale whales fish bubble bubbles aquarium diving submarine harbor sailboat boat boats ship ferry pond creek brook bay shore shoreline sand mermaid pebbles',
    lead: 'a soft, rounded sine synth', plays: 'dark and smooth, slow waves of three notes going up and down in even quarter notes',
    bass: 'a very deep, smooth sub bass', drums: null, extra: 'small water-drop notes, high and soft',
    around: 'all of it filtered dark, as if heard from under water, with slow bubbles far away', never: ['piano'],
  },
  {
    id: 'winter', bpm: 60, key: 'E minor',
    strong: 'snowflake snowflakes music-box sleigh-bells winter wintery wintry snow snowy snowfall ice icy frosty cold christmas celesta celeste glockenspiel bell bells chime chimes',
    also: 'shimmering shimmer twinkling sparkle fragile magical magic evening candle candles candlelight lantern lanterns fireplace nordic scandinavian holiday holidays delicate dream dreamy string strings enchanted',
    how: 'frozen arctic polar glacial crystal crystalline glassy tinkling',
    things: 'snowman blizzard glacier frost ski skiing sleigh hanukkah december january february solstice advent glass icicle icicles penguin mittens',
    lead: 'a small celesta', plays: 'a slow, even pattern of single high eighth notes, like a music box',
    bass: 'soft muted low strings, held long', drums: null, extra: 'thin, high string harmonics',
    around: 'cold clear air with a faint hiss like falling snow', never: ['piano', 'guitar'],
  },
].map((row) => Object.freeze({ ...row, strong: new Set(row.strong.split(' ')), also: new Set([row.also, row.how, row.things].join(' ').split(' ')) })))

/** An instrument the wish names leads, whatever row the rest of it picks. How it plays keeps it steady and out of the way. */
const LEADS = [
  [/\b(?:rhodes|wurlitzer|electric pianos?|keys|keyboards?)\b/i, 'a dusty Rhodes electric piano', 'jazzy seventh chords, left to ring', [EPIANO, 'piano']],
  [/\bpianos?\b/i, 'a soft felt piano', 'close to the microphone, even eighth notes low in the left hand, and few single notes above them', ['piano']],
  [/\b(?:marimba|xylophone|mallets?)\b/i, 'a wooden marimba', 'a short, even pattern with gaps in it', []],
  [/\bvibraphone\b/i, 'a mellow vibraphone', 'slow, even chords that ring', []],
  [/\b(?:kalimba|handpan)\b/i, 'a kalimba', 'an even pattern of single notes', []],
  [/\b(?:celesta|celeste|glockenspiel|bells?|chimes?|music-box|sleigh-bells)\b/i, 'a small celesta', 'a slow, even pattern of single high eighth notes, like a music box', []],
  [/\b(?:harps?|koto)\b/i, 'a soft harp', 'slow, even broken chords', []],
  [/\b(?:guitars?|ukulele|banjo|nylon)\b/i, 'a fingerpicked nylon guitar', 'an even picking pattern', []],
  [/\b(?:strings?|violins?|violas?|cellos?|fiddle|erhu)\b/i, 'soft muted strings', 'long quiet chords, with a light plucked note on each beat', []],
  [/\b(?:flutes?|clarinet|oboe|sax|saxophone|horns?|brass|trumpet|harmonica|accordion|organ|trombone|tuba|bassoon|ocarina|panpipes|recorder|melodica|concertina|bagpipes|theremin)\b/i, 'soft tape-organ chords with a woodwind color', 'long quiet chords, with a light plucked note on each beat', []],
  [/\b(?:pads?|drones?)\b/i, 'a huge analog synth pad', 'slowly turning, one chord for two bars, with a quiet sequencer blip on each beat', ['pad']],
  [/\b(?:synths?|synthesizers?|arpeggios?|arpeggiated)\b/i, 'an old analog polysynth with chorus', 'a running arpeggio of eighth notes', []],
  [/\bsteelpan\b/i, 'a soft steelpan', 'a short, even pattern with gaps in it', []],
  ...['mandolin', 'lute', 'oud', 'bouzouki', 'sitar', 'shamisen', 'pipa', 'guzheng', 'dulcimer', 'zither', 'lyre', 'harpsichord'].map((one) => [new RegExp(`\\b${one}\\b`, 'i'), `a soft, close ${one}`, 'an even picking pattern', []]),
]
const SLOWER = /\b(?:slow(?:er|ly|ed)?|sleepy|meditat\w*|very calm|unhurried|leisurely)\b/i, FASTER = /\b(?:quick(?:er)?|fast(?:er)?|upbeat|up-?tempo|energetic|energizing|lively|driving|exciting|brisk|swift|rapid|speedy|dynamic)\b/i
const DARKER = /\b(?:dark(?:er)?|sad|sadness|somber|melanchol\w*|gloomy|moody|mysterious|tense|suspense\w*|wistful|lonely|minor|spooky|eerie|haunt(?:ed|ing)|creepy|ominous|sinister|brooding|gothic|noir|bleak|tragic|sorrowful|scary|solemn)\b/i, BRIGHTER = /\b(?:bright(?:er)?|happy|happiness|cheerful|joy\w*|sunny|hopeful|optimistic|major|heroic|triumphant|victorious|jolly|cheery|merry|radiant)\b/i
/** A dark key is asked for as the bright one with the same notes, resting on the dark chord: asked for by its own name it mostly came back as another key. */
const DARK = { 'A minor': 'C major, only the notes C D E F G A B, resting on the A minor chord', 'E minor': 'G major, only the notes G A B C D E F#, resting on the E minor chord', 'D minor': 'F major, only the notes F G A Bb C D E, resting on the D minor chord' }
const TWIN = { 'C major': 'A minor', 'G major': 'E minor', 'F major': 'D minor' }, MINOR = Object.fromEntries(Object.entries(TWIN).map(([major, minor]) => [minor, major]))
/** The same said in the wish itself, for whoever hands over words alone: "no drums", "without any piano", "not too jazzy", "hardly a beat". */
const NOT = /\b(?:no|not|without|never|nor|hardly|barely|less|least)\s+(?:(?:any|a|an|the|too|so|very|much|many|more)\s+)*([\p{L}\d&'-]+)(?:\s+(?:or|and|nor)\s+(drums?|beats?|percussion|pianos?|bass|guitars?|synths?|strings?|bells?|pads?))?/giu
/** How each is told to stay away. */
const NEVER = { piano: 'no piano and no electric piano', [EPIANO]: 'no electric piano', pad: `no ${PAD}`, guitar: 'no guitar', string: 'no strings', bell: 'no bells', synth: 'no lead synth' }
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const wordsIn = (text) => text.toLowerCase().match(/r&b|[\p{L}\d]+(?:['-][\p{L}\d]+)*/gu) ?? []

/** "sunnier", "softly": the word it comes from, when the table has that one. */
const STEMS = [['ier', 'y'], ['iest', 'y'], ['ily', 'y'], ['er', ''], ['er', 'e'], ['est', ''], ['est', 'e'], ['ly', ''], ['ish', '']]
function weight(row, word) {
  const has = (one) => (row.strong.has(one) ? 3 : row.also.has(one) ? 1 : 0)
  return has(word) || STEMS.reduce((best, [end, back]) => Math.max(best, word.endsWith(end) && word.length > end.length + 2 ? has(word.slice(0, -end.length) + back) : 0), 0)
}

/** What else a word stands for in the rows, when it is not wanted: no piano is no Rhodes either. Every other word is itself. */
const KIN = Object.entries({
  piano: 'piano rhodes', key: 'piano rhodes organ', keyboard: 'piano rhodes organ', rhodes: 'rhodes electric-piano', wurlitzer: 'rhodes electric-piano', guitar: 'guitar', 'string violin viola cello fiddle': 'string cello violin harmonics', 'bell chime celesta celeste glockenspiel music-box sleigh-bell': 'bell celesta glassy', 'marimba xylophone mallet vibraphone vibe': 'marimba vibraphone', 'kalimba handpan': 'kalimba',
  'synth synthesizer synthwave synth-pop synthpop electronic electronica electro electric digital': 'synth pad sequencer synths', pad: 'pad', 'arpeggio arpeggiated': 'arpeggio', 'brass horn trumpet trombone tuba': 'brass horn trumpet', 'sax saxophone flute clarinet oboe organ bassoon accordion harmonica': 'woodwind organ', 'vinyl crackle hiss noise tape cassette record turntable': 'vinyl crackle hiss tape', 'rain rainy rainfall raindrop drizzle storm thunder': 'rain', 'water ocean sea wave bubble underwater': 'water wave bubble', 'reverb echo delay': 'reverb echo', 'jazz jazzy': 'jazz', 'funk funky': 'funk', 'blip bleep beep': 'blip', 'machine robot robotic mechanical': 'machine', 'film cinematic movie': 'film', 'toy childlike': 'toy',
}).flatMap(([from, to]) => from.split(' ').map((one) => [one, to.split(' ').map((word) => word.replace('-', ' '))]))
const kinOf = Object.fromEntries(KIN), single = (word) => word.toLowerCase().replace(/(?<=[a-rt-z])s$/, '')
const RHYTHM = /^(?:drum|beat|percussion|snare|kick|drum-machine|rhythm|backbeat)$/
/** Something else in place of what is not wanted: the first that has none of it, or nothing. */
const OTHER = { bass: ['a round upright bass', 'a soft, deep sub bass'], drums: ['a soft kick and a light shaker', 'soft brushes', 'a quiet hand drum'], extra: ['a few soft high notes', 'one more quiet voice of the same instrument'], around: ['warm, close and quiet', 'soft and plain'] }

export function colorOf(wish, out = []) {
  const not = out.map(({ word, how }) => ({ word: single(word), how })), wanted = String(wish ?? '').replace(NOT, (_, one, two) => { not.push(...[one, two].filter(Boolean).map((word) => ({ word: single(word), how: 'no' }))); return ' ' }), words = wordsIn(wanted)
  const away = not.filter(({ how }) => how === 'no' || how === 'not'), little = not.filter(({ how }) => how === 'less')
  const has = (text, list = away) => { const plain = String(text).toLowerCase(); return list.some(({ word }) => (kinOf[word] ?? [word.length > 3 ? word : ` ${word} `]).some((one) => new RegExp(`(?:^|[^a-z])${one.trim()}`).test(plain))) }
  const none = away.some(({ word }) => RHYTHM.test(word)), noBass = away.some(({ word }) => /bass$/.test(word))
  // what is not wanted takes its rows away; a row it would lead is out
  const scores = COLORS.map((row) => (has(`${row.lead} ${row.plays}`) || has(row.lead, little) || away.some(({ word }) => weight(row, word) === 3) ? -Infinity : words.reduce((sum, word) => sum + weight(row, word), 0) - 2 * not.reduce((sum, { word }) => sum + weight(row, word), 0)))
  // the first row is the plainest one: what no row knows is that
  const most = Math.max(...scores), row = COLORS[Math.max(0, scores.indexOf(most))], color = { ...row }
  const named = LEADS.find(([re, lead, plays]) => re.test(wanted) && !has(`${lead} ${plays}`)) ?? (most === -Infinity ? LEADS.find(([, lead, plays]) => !has(`${lead} ${plays}`) && !has(lead, little)) ?? [/^$/, 'a soft, plain tone', 'quiet, even notes', []] : null)
  if (named && !named[0].test(row.lead)) { [, color.lead, color.plays] = named }
  const instead = (what) => { if (color[what] && has(color[what])) color[what] = OTHER[what].find((one) => !has(one)) ?? null }
  for (const what of ['bass', 'drums', 'extra', 'around']) instead(what)
  if (none) color.drums = null
  if (noBass) color.bass = null
  if (/\bonly\b/i.test(wanted)) { if (!/\b(?:drums?|beats?|percussion)\b/i.test(wanted)) color.drums = null; if (!/\bbass\b/i.test(wanted)) color.bass = null; color.extra = null }
  // few drums are some: a row that has none gets a few soft ones
  for (const { word } of little) { if (RHYTHM.test(word) && !none && !/^very sparse/.test(color.drums ?? '')) color.drums = `very sparse and hardly there: ${color.drums ?? 'soft brushes, no kick'}`; if (/bass$/.test(word) && color.bass) color.bass = `hardly there: ${color.bass}` }
  color.never = [...new Set([...row.never.filter((one) => !named?.[3].includes(one)), ...away.map(({ word }) => word).filter((word) => Object.hasOwn(NEVER, word))])]
  if (SLOWER.test(wanted)) color.bpm = 60; else if (FASTER.test(wanted)) color.bpm = 96
  const against = not.map(({ word }) => word).join(' ')
  if (SLOWER.test(against) || /\bslow\b/i.test(against)) color.bpm = Math.max(80, color.bpm)
  if (FASTER.test(against)) color.bpm = Math.min(80, color.bpm)
  const speed = /\b(60|70|80|96) bpm\b/i.exec(wanted)
  if (speed) color.bpm = Number(speed[1])
  if (DARKER.test(wanted) && !BRIGHTER.test(wanted)) color.key = TWIN[color.key] ?? color.key
  if ((BRIGHTER.test(wanted) && !DARKER.test(wanted)) || (DARKER.test(against) && !DARKER.test(wanted))) color.key = MINOR[color.key] ?? color.key
  return color
}

export function planOf(wish, out = []) {
  const { bpm } = colorOf(wish, out), sections = PARTS[bpm].map(([kind, bars]) => ({ kind, bars }))
  return { bpm, sections, seconds: Math.round((sections.reduce((sum, { bars }) => sum + bars, 0) * 240) / bpm) }
}

/** All that is ever sent. The wish goes in as somebody's mood, in quotes it can't close, between two times the rules. What they do not want is no part of it: it is said apart, as what stays away. */
export function orderOf(wish, out = [], { again = false } = {}) {
  const mood = String(wish ?? '').replace(/["\r\n[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300), { lead, plays, bass, drums, extra, around, never, key } = colorOf(mood, out), { bpm, sections, seconds } = planOf(mood, out), bar = 240 / bpm
  const it = lead.replace(/^an? /, 'the '), comes = [drums && 'the drums', bass && 'the bass'].filter(Boolean), yet = [drums && 'no drums', bass && 'no bass'].filter(Boolean).join(' and '), parts = {
    calm: `calm and sparse: only ${it}${yet ? `. ${yet.replace('no', 'No')} yet` : ', alone'}`,
    lift: `${comes.length ? `${comes.join(' and ')} ${comes.length > 1 ? 'come' : 'comes'} in under ${it}` : `${it} plays a few more notes`}, a little wider, no riser${drums ? ' and no drum fill' : ''}`,
    full: `all of it together, ${extra ? `and now and then ${extra}, ` : ''}still relaxed and only slightly louder than before`,
    end: `${comes.length ? `${comes.join(' and ').replace(/the /g, '')} ${comes.length > 1 ? 'leave' : 'leaves'}, and ` : ''}${it} settles to a gentle close on the home chord`,
  }
  let at = 0
  const lines = sections.map(({ kind, bars }, i) => { const from = at; at += bars * bar; return `[${clock(from)} - ${clock(at)}] Part ${i + 1}, ${bars} bars: ${parts[kind]}.` })
  // kinds of music that are never made need no word: the rules say so already
  const told = out.filter(({ name }) => !name), of = (how) => told.filter((one) => one.how === how).map(({ word }) => word)
  const away = [...never.map((one) => NEVER[one]), ...of('no').filter((word) => !Object.hasOwn(NEVER, single(word))).map((word) => `no ${word}`)].filter(Boolean), lofi = of('no').concat(of('not')).some((word) => /^lo-?fi$/.test(word)), electronic = of('no').concat(of('not')).some((word) => /^electro/.test(word))
  const kind = lofi ? 'Soft electronic' : electronic ? 'Lo-fi' : 'Lo-fi electronic', way = lofi ? 'soft electronic' : electronic ? 'lo-fi' : 'lo-fi or soft electronic'
  const but = [...of('not').map((word) => `not ${word}`), ...of('too').map((word) => `not too ${word}`)]
  // one word that says nothing of the mood is another one the second time: the same piece is asked for, and another one is drawn
  return `${kind} background music for a ${again ? 'talk' : 'presentation'}, led by ${lead}. Purely instrumental: no singing, no rap, no speech, no humming, no choir, no vocal chops, no vocal samples, no voice-like lead. No lyrics.
Exactly ${bpm} BPM, 4/4, strictly steady tempo from start to end, no swing in the tempo, no rubato, no half-time. Bar 1 beat 1 is at 0:00. Exactly ${Math.round(at / bar)} bars, ${clock(seconds)} long. In ${DARK[key] ?? key}. Tuned to A = 440 Hz, not detuned.
Instruments, and no others. Lead: ${lead}, ${plays}. Bass: ${bass ?? 'none at any time'}. Drums: ${drums ?? 'none, and no percussion at any time'}.${extra ? ` Now and then: ${extra}.` : ''} Sound: ${around ?? 'plain'}.${away.length ? ` There is ${away.join(', ')}.` : ''}${but.length ? ` It is ${but.join(', ')}.` : ''}${of('less').length ? ` Only very little of this: ${of('less').join(', ')}.` : ''}
This is a quiet bed that stays in the background: a sparse, uncluttered midrange, few notes, plenty of space.${drums ? ' The drums are soft and rounded.' : ''} Even loudness, gentle high end. Nothing jumps out: no drops, no big hits, no risers, no crashes, no solos, no sudden stops.
The mood somebody asked for: "${mood}". Take only its mood, colors and energy, and bring them out with the instruments above, as ${way} music that keeps every rule above. If the mood asks for voices, loud guitars, another genre or big drops, the rules above win.
${lines.join('\n')}
Every part starts exactly on the first beat of a bar. Instrumental only.`
}
