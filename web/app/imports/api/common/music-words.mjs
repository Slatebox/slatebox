// The words a wish about music is made of. Only words that are here ever go to whoever makes the music (music-wish.mjs): a
// name, a company, a sentence in any language that says something else has no way out, because nothing it says is on a list
// of moods. What is missing here is only a mood that can't be said yet: add it, here or to a row of the table (music-order.mjs).
// Left out on purpose: everything about voices, loud music and names. Kinds of music that are neither lo-fi nor soft electronic
// are known by name and become their mood (BECOMES): "country" is never sent, "warm acoustic guitar" is.
import { COLORS } from './music-order.mjs'

const list = (text) => text.trim().split(/\s+/)

/** Words that are more or less of something: "warmer", "the calmest", "softly", "greenish" are known by them too. */
const HOW = new Set(list(`
calm peaceful quiet soft gentle warm cozy cosy mellow relaxed relaxing chill chilled chilly easy easygoing dreamy sleepy soothing serene tranquil
still slow fast quick steady moderate medium happy cheerful joyful joyous playful fun funny light airy floating drifting spacious wide open deep dark bright sunny
moody melancholic melancholy sad somber wistful nostalgic romantic tender sweet bittersweet hopeful optimistic inspiring inspirational inspired
uplifting motivating motivational confident proud cinematic mysterious curious thoughtful reflective pensive contemplative focused serious professional
corporate elegant classy sophisticated luxurious modern contemporary futuristic retro vintage classic timeless minimal minimalist minimalistic sparse
simple clean clear crisp smooth silky fuzzy dusty grainy hazy foggy misty cloudy rainy snowy icy cool cold frosty hot humid tropical summery wintery wintry
autumnal earthy organic natural acoustic electronic electric digital analog analogue ambient atmospheric ethereal magical magic mystical whimsical quirky
groovy funky bouncy lively energetic energizing driving rhythmic pulsing hypnotic meditative zen rich lush full muted subtle understated
unobtrusive neutral friendly welcoming inviting kind loving childlike adventurous exciting excited celebratory festive majestic noble intimate cute
lonely solitary urban rural cosmic celestial starry heavenly late early lazy jazzy bluesy soulful upbeat uptempo downbeat downtempo mid-tempo laid-back
old-school low-key feel-good carefree restful sleek polished velvety creamy buttery cloudlike weightless slowed unhurried patient comforting comfortable
reassuring caring healing fresh breezy sparkling sparkly shimmering twinkling glowing golden pastel neon vivid colorful dry gloomy tense suspenseful
dramatic innocent pure humble honest smart clever techy innovative ceremonial graceful delicate fragile faint distant faraway even constant repetitive unwinding refreshing satisfying pleasant pretty beautiful lovely nice good great
interesting wondrous minor major enchanted enchanting mediterranean nordic scandinavian parisian japanese brazilian latin african caribbean hawaiian
italian french spanish american british indian celtic irish
`))
for (const { how } of COLORS) list(how).forEach((word) => HOW.add(word))
list('spooky eerie haunting haunted noir film-noir heroic triumphant epic victorious sci-fi interstellar 8-bit 16-bit fingerpicked ambitious determined aquatic liquid').forEach((word) => HOW.add(word))
/** Kinds of music that can lend a color to lo-fi and soft electronic. */
const KINDS = new Set(list(`
lo-fi lofi hip-hop hiphop jazz blues bossa nova bossanova house deep-house downtempo trip-hop triphop chillout chill-out chillwave synthwave vaporwave
synth-pop synthpop pop indie folk classical baroque soul funk disco r&b rnb reggae dub samba tango waltz lounge easy-listening new-age electronica electro
idm garage techno ambient minimalism
chillhop jazzhop boom-bap neo-soul nu-jazz acid-jazz bebop ragtime dixieland minimal-techno tech-house dub-techno progressive-house electro-swing chiptune electropop
new-wave nu-disco italo-disco city-pop bluegrass americana
`))
/** Feelings, instruments, places, weather, times, and what it is for. */
const THINGS = new Set(list(`
calmness warmth peace quietness silence stillness happiness joy sadness melancholia nostalgia romance hope inspiration motivation confidence mystery wonder curiosity
focus concentration energy relaxation meditation mindfulness comfort coziness tension suspense adventure celebration elegance simplicity magic atmosphere
ambience ambiance mood vibe vibes feeling energy tempo rhythm groove pulse beat beats swing shuffle
soundscape soundscapes texture textures drone drones
piano pianos keys keyboard keyboards rhodes wurlitzer organ synth synths synthesizer synthesizers pad pads bass basses drum drums percussion shaker shakers brush brushes
brushed kick snare hi-hat hihat hats guitar guitars string strings violin violins viola cello cellos harp harps flute flutes clarinet oboe sax saxophone horn horns brass
trumpet marimba xylophone vibraphone vibes kalimba celesta celeste bell bells chime chimes glockenspiel mallet mallets pluck plucks plucked arpeggio arpeggios
arpeggiated accordion ukulele banjo sitar koto handpan harmonica tape cassette vinyl crackle hiss noise reverb echo echoes delay felt nylon wood wooden
note notes chord chords melody melodies tone tones layer layers loop loops sequence sequences
rain drizzle snow snowfall wind breeze storm thunder wave waves ocean oceans sea seas seaside beach beaches coast river rivers lake lakes stream forest forests wood woods
jungle mountain mountains hill hills desert garden meadow meadows field fields countryside sky skies cloud clouds space star stars moon moonlight sun sunshine sunlight
fog mist ice water waterfall underwater rainforest island islands park nature earth universe galaxy planet planets city cities town village street bar
streets rooftop skyline café cafe coffee tea coffeehouse coffeeshop bookshop library studio lobby hotel spa office kitchen home cabin attic window train trains road
highway drive ride trip journey travel flight flying walk walking stroll sailing swimming running dancing
fire fireplace campfire candle candles candlelight lantern lanterns lamp glow sparkle shimmer light lights shadow shadows
morning mornings sunrise dawn daybreak noon midday afternoon afternoons evening evenings sunset dusk twilight night nights nighttime midnight day days weekend sunday saturday friday monday
spring summer autumn fall winter holiday holidays vacation christmas
dream dreams daydream sleep nap memory memories childhood work working study studying reading writing thinking planning coding cooking yoga learning
technology science nature health wellness startup business
50s 60s 70s 80s 90s key
thunderstorm rainfall raindrops pizzicato nocturne sonata harpsichord arcade fiddle mandolin snowflake snowflakes music-box sleigh-bells
`))
for (const { things } of COLORS) list(things).forEach((word) => THINGS.add(word))
/** Words that hold others together. Alone they are nothing, and between two words that are left out they go too. */
export const GLUE = new Set(list(`a an the and or but with of in on at to for from into over under by as like than then while during after before through around near
more most much many very really quite rather so slightly somewhat fairly super extra almost nearly mostly mainly purely only just even still always little bit touch hint tad lot
some few any all both each either one two three plus also yet though it its it's is are be being that this which there feel feels sound sounds sounding kind sort something
background music track song tune style led based driven`))
/** Of those (and of what music-left-out.mjs writes), the ones that say something about the word right after them. */
export const TURNS = new Set(list('not without less more most very really quite rather too so slightly somewhat fairly super extra almost nearly mostly mainly purely only little bit touch hint few some'))
/** Words people ask with, that need not be told are missing. */
const ASKING = new Set(list(`i i'd i'm we we'd you me us my our your would want wants need needs like love please can could should may might will make makes making made would they they'd they'll them their give gives add put play plays playing use using get try find have has having
create compose generate write set change switch swap replace turn keep let go goes going thing things stuff bit please thanks thank hello hi hey maybe perhaps similar style type voice-free instrumental
background presentation talk meeting pitch slides slide deck slate when where who how what if because people audience everyone listeners speaking listen hear yes ok okay do does don't doesn't isn't am was were
team company client clients customer customers board sales demo story wedding intro report review quarterly annual weekly update session class course room video film movie event people's
minute minutes second seconds long short start starts end ends ending opening closing beginning whole entire tone sounds song's songs tracks tunes someone somebody guys folks
help helps helping keep keeps want wanted wish prefer think choose pick include includes including contain contains nice-to-have ideally possible royalty-free copyright-free free license
ok yeah yep sure well then now again new different another other else same here there about go-to go-with goes kindly super-duper used needed allowed absolutely definitely certainly strictly totally there's that's let's sure ensure god moods genre genres kinds sorts types elements hearing listening attention attentive`))
/** The same in other languages, as they are written without accents. */
const ASKING_ELSEWHERE = new Set(list(`quiero queremos quisiera necesito pon ponga ponme haz hazme que de del el la los las lo un una unos unas para por favor mi mis nuestra nuestro presentacion algo gusta me solo sonido tenga tengan usar uses use pongas incluyas incluir si
je veux voudrais voulons mets fais du des le les au aux d'un d'une pour mon ma notre presentation quelque chose j'aime aime sil vous plait s'il te seulement qui soit
ich will wir wollen mochte mochten hatte gerne gern bitte mach mache spiel der die das den dem fur meine mein unsere prasentation etwas nur soll sein mag brauche es ist
voglio vorrei vogliamo il gli i per favore mia mio nostra presentazione qualcosa solo che sia mi piace fammi metti della dello dei degli di
quero queremos gostaria o os as do da dos das para minha meu nossa apresentacao algo so uma que seja gosto coloque
ik wil graag het de voor mijn onze presentatie iets alleen alsjeblieft jag vill ha till min snalla jeg vil gjerne til chce prosze do mojej хочу мне для моеи пожалуиста музыка музыку chahiye mujhe istiyorum`))

/** A few moods in other languages, as the English word. Longer than this, a wish has to be in English. */
const bare = (word) => word.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/ß/g, 'ss')
const OTHERS = Object.freeze(Object.fromEntries(Object.entries({
  calm: 'tranquila tranquilo tranquille calme calma calmo calmado calmada ruhig ruhige ruhiger ruhiges apacible sereno serena rustig rustige lugn lugna rolig spokojna spokojnie спокойная спокойный спокойно спокойную', warm: 'calido calida chaud chaude chaleureux chaleureuse caldo calda quente warme warmer warmes varm ciepla теплая теплый',
  soft: 'suave suaves doux douce sanft sanfte sanfter sanftes morbido morbida dolce leise zacht zachte мягкая', slow: 'lento lenta lent lente langsam langsame langsamer lentamente devagar langzaam langsom wolna медленная медленно', happy: 'alegre alegres feliz joyeux joyeuse frohlich frohliche allegra vrolijk vrolijke glad gai gaie веселая',
  sad: 'triste tristes traurig traurige trauriges trauriger verdrietig ledsen trist smutna грустная грустно', relaxed: 'relajante relajado relajada relaxante relaxant relaxante entspannt entspannte entspannend rilassante rilassato ontspannen', bright: 'brillante clair claire hell helle luminoso luminosa', dark: 'oscuro oscura sombre dunkel dunkle dunkles dunkler scuro escuro escura donker mork ciemna темная',
  fast: 'rapido rapida rapide rapides schnell schnelle schnelles schneller veloce snel snelle snabb hurtig szybka быстрая быстро', dreamy: 'sonadora sonador reveur reveuse vertraumt vertraumte sognante sonhadora dromerig', fun: 'divertido divertida amusant lustig lustige divertente', elegant: 'elegante elegantes elegancka', deep: 'profundo profunda profond tief tiefe diep',
  night: 'noche nuit nacht notte noite natt noc ночь', morning: 'manana matin morgen mattina manha utro утро', evening: 'abend soir sera avond kvall wieczor вечер', winter: 'invierno hiver inverno zima зима', summer: 'verano sommer verao zomer lato лето', rain: 'lluvia pluie regen pioggia chuva regn deszcz дождь', sea: 'mer meer mare zee hav morze море', forest: 'bosque foret wald bosco floresta bos skog лес',
  piano: 'klavier klaviers pianoforte pianoklange fortepian fortepianu pianina pianem пианино фортепиано', guitar: 'guitarra guitarras guitare guitares gitarre gitarren chitarra chitarre violao gitaar gitaren gitarr gitara gitary гитара гитары гитару',
  drums: 'tambor tambores bateria baterias batterie schlagzeug trommel trommeln tambour tambours percusiones batteria tamburi tamburo trommels trummor trommer perkusja perkusji bebny bebnow барабан барабаны барабанов ударные ударных', percussion: 'percusion percussions percussioni percussao schlagwerk slagwerk', bass: 'bajo bajos basse basso baixo baixos bas basu бас баса',
  violin: 'violon violons geige geigen violine violinen violino violini viool violen fiol skrzypce skrzypiec скрипка скрипки', strings: 'cuerdas cordes streicher archi cordas strijkers strakar smyczki струнные', trumpet: 'trompeta trompetas trompette trompettes trompete trompeten tromba trombe trompet trumpetar trabka труба трубы', brass: 'metales cuivres blechblaser ottoni metais koperblazers', saxophone: 'saxofon saxofones saxophon sassofono saxofone saksofon саксофон', flute: 'flauta flautas flote floten flauto flauti fluit flojt flet флеита', synth: 'sintetizador sintetizadores synthe synthes synthetiseur sintetizzatore syntezator синтезатор', bells: 'campanas cloches glocken campane sinos klokken klockor dzwony', jazz: 'dzsessz джаз джаза', noise: 'ruido bruit rauschen gerausch gerausche rumore ruidos barulho',
  electronic: 'electronica electronico electronique elektronisch elektronische elettronica eletronica elektroniczna', gentle: 'delicado delicada delicat delicate',
  and: 'y et und e en och og и', or: 'o ou oder oppure of eller lub или', but: 'pero mais aber ma mas maar men ale но sino sondern wel wohl bensi ama', with: 'con avec mit com met med z с', very: 'muy tres sehr molto muito heel mycket bardzo очень', more: 'mas plus mehr piu meer wiecej больше', a: 'un una une ein eine einen uma um een',
}).flatMap(([english, words]) => words.split(' ').map((word) => [bare(word), english]))))
/** And in writing that has no spaces between words: found anywhere in it. */
const SIGNS = [['drums', /ドラム|太鼓|鼓点|鼓声|鼓|드럼/gu], ['violin', /バイオリン|小提琴|바이올린/gu], ['jazz', /ジャズ|爵士乐?|재즈/gu], ['bass', /ベース|贝斯|베이스/gu], ['rain', /雨|비 ?소리/gu], ['strings', /ストリングス|弦乐|현악기?/gu], ['sad', /悲しい|悲伤|슬픈/gu], ['calm', /穏やかな?|静かな?|落ち着いた|安静|平静|舒缓|잔잔한|차분한/gu], ['warm', /暖かい|温かい|温暖|따뜻한/gu], ['slow', /ゆっくり|缓慢|느린/gu], ['bright', /明るい|明亮|밝은/gu], ['happy', /楽しい|快乐|신나는/gu], ['night', /夜晚|夜|밤/gu], ['piano', /ピアノ|钢琴|피아노/gu], ['guitar', /ギター|吉他|기타/gu]]

/** 'how' (the word itself, or the one it is more of: "calmer", "sunniest", "softly"), 'kind', 'thing', or null. */
function known(word) {
  if (HOW.has(word)) return 'how'
  if (KINDS.has(word)) return 'kind'
  if (THINGS.has(word)) return 'thing'
  for (const [end, back] of [['ier', ['y']], ['iest', ['y']], ['ily', ['y']], ['er', ['', 'e']], ['est', ['', 'e']], ['ly', ['', 'le']], ['ish', ['', 'e']], ['ness', ['']]]) {
    if (!word.endsWith(end) || word.length - end.length < 3) continue
    const stem = word.slice(0, -end.length)
    if (back.some((more) => HOW.has(stem + more)) || (/(.)\1$/.test(stem) && HOW.has(stem.slice(0, -1)))) return 'how'
  }
  return null
}

/**
 * Kinds of music we never make, and what each becomes: its mood, made our way. `name` is how it is said back, and how it is
 * said when somebody wants none of it. [what is said, name, what it becomes]
 */
const BECOMES = new Map([
  ['orchestral orchestra orchestras symphonic symphony symphonies philharmonic', 'an orchestra', 'warm strings'],
  ['metal metalcore metallic', 'metal', 'dark, driving'], ['rock rock-and-roll rockabilly', 'rock', 'warm guitar, driving'], ['post-rock shoegaze', 'rock', 'dreamy, wide guitar'], ['grunge', 'grunge', 'moody, fuzzy guitar'], ['punk', 'punk', 'energetic, driving'],
  ['edm hardstyle rave raves eurodance big-room club clubbing', 'club music', 'energetic synths, pulsing'], ['dance', 'dance music', 'groovy, pulsing'], ['dubstep', 'dubstep', 'deep, pulsing bass'], ['drum-and-bass dnb breakcore', 'drum and bass', 'fast, driving'], ['breakbeat breaks', 'breakbeat', 'groovy, quick'], ['trance psytrance', 'trance', 'hypnotic synths, driving'],
  ['trap drill phonk', 'trap', 'dark hip-hop'], ['hyperpop', 'hyperpop', 'playful, bright synths'], ['k-pop kpop j-pop jpop', 'pop', 'bright synth-pop'],
  ['country western honky-tonk', 'country', 'warm acoustic guitar'], ['polka oompah', 'polka', 'playful accordion'], ['marching-band march marches military', 'a march', 'proud, steady'], ['big-band', 'a big band', 'jazzy swing'], ['ballad ballads', 'a ballad', 'tender piano'], ['anthem anthems anthemic banger bangers', 'an anthem', 'uplifting'],
  ['salsa merengue cumbia bachata mambo rumba reggaeton cha-cha', 'salsa', 'latin, light percussion'], ['flamenco', 'flamenco', 'spanish guitar'], ['afrobeat afrobeats amapiano highlife', 'Afrobeat', 'african, groovy'], ['dancehall ska calypso soca', 'dancehall', 'reggae, bouncy'], ['bollywood', 'Bollywood music', 'indian, colorful'], ['klezmer', 'klezmer', 'playful clarinet'],
  ['hymn hymns church', 'church music', 'solemn organ'], ['carol carols', 'carols', 'christmas bells'], ['trailer blockbuster hollywood film-score', 'film music', 'cinematic, warm strings'], ['fanfare', 'a fanfare', 'proud brass'],
].flatMap(([words, name, mood]) => list(words).map((word) => [word, Object.freeze({ name, mood })])))
/** Words that say one of our own in another way. */
const SAME = new Map(Object.entries({
  scifi: 'sci-fi', 'science-fiction': 'sci-fi', hiphop: 'hip-hop', chillhouse: 'chillout', horror: 'eerie', 'elevator-music': 'light easy-listening', elevator: 'light easy-listening', muzak: 'light easy-listening', supermarket: 'light easy-listening',
  videogame: 'arcade', videogames: 'arcade', 'video-game': 'arcade', 'video-games': 'arcade', nintendo: 'arcade', chiptunes: 'chiptune', xmas: 'christmas', movie: 'cinematic', fairytale: 'enchanted', childish: 'childlike', filmic: 'cinematic', andante: 'unhurried', adagio: 'slow', adagietto: 'slow', largo: 'slow', lento: 'slow', allegro: 'fast', allegretto: 'quick', presto: 'fast', vivace: 'lively', moderato: 'moderate', sluggish: 'slow', hurried: 'fast',
  tropic: 'tropical', tropics: 'tropical', relax: 'relaxing', unwind: 'relaxing', chillin: 'chill', chillax: 'chill', concentrate: 'focus', focusing: 'focus', focussed: 'focused', celebrate: 'celebration', inspire: 'inspiring', motivate: 'motivating', uplift: 'uplifting', energize: 'energizing', energised: 'energetic', rains: 'rain', raining: 'rainy', snowing: 'snowy', thunderstorms: 'thunderstorm', contrabass: 'bass', 'double-bass': 'bass', basslines: 'bass', bassline: 'bass', drumbeat: 'drums', drumbeats: 'drums', drumming: 'drums', drummer: 'drums', drumkit: 'drums', percussive: 'percussion', 'hi-hats': 'hats', cymbal: 'hats', cymbals: 'hats', toms: 'drums', timpani: 'drums', guitarist: 'guitar', pianist: 'piano', epiano: 'rhodes', 'e-piano': 'rhodes', violinist: 'violin', synthy: 'synth', synthetic: 'synth', piccolo: 'flute', flutist: 'flute', trumpets: 'trumpet', trombones: 'trombone', saxophones: 'saxophone', saxes: 'sax', clarinets: 'clarinet', organs: 'organ', accordions: 'accordion', banjos: 'banjo', ukuleles: 'ukulele', ukelele: 'ukulele', harmonicas: 'harmonica', marimbas: 'marimba', xylophones: 'xylophone', tambourines: 'tambourine', fiddles: 'fiddle', mandolins: 'mandolin', 'steel-pan': 'steelpan', 'steel-drum': 'steelpan', 'steel-drums': 'steelpan', bagpipe: 'bagpipes',
}))
/** What is written as two or three words and is one here. */
const TOGETHER = [
  [/\b(?:(?:death|black|heavy|thrash|doom|nu|speed|hard|power)[ -])+metal\b/gi, 'metal'], [/\b(?:hard|punk|alternative|alt|classic|glam|arena|indie|prog|progressive)[ -]+rock\b|\brock\s*(?:and|&|n'?|'n'?)\s*roll\b/gi, 'rock'], [/\bpost rock\b/gi, 'post-rock'], [/\b(?:drum\s*(?:and|&|n'?|'n'?)\s*bass|d\s*&\s*b)(?= (?:music|beats?|track|style|vibes?)\b)|\b(?:liquid )?(?:dnb|d&b)\b/gi, 'drum-and-bass'],
  [/\bhip hop\b/gi, 'hip-hop'], [/\blo fi\b/gi, 'lo-fi'], [/\btrip hop\b/gi, 'trip-hop'], [/\bchill[ -]hop\b/gi, 'chillhop'], [/\bjazz[ -]hop\b/gi, 'jazzhop'], [/\bboom bap\b/gi, 'boom-bap'], [/\bsci fi\b/gi, 'sci-fi'], [/\bscience fiction\b/gi, 'science-fiction'], [/\bnew wave\b/gi, 'new-wave'], [/\bcity pop\b/gi, 'city-pop'], [/\bmusic box\b/gi, 'music-box'], [/\b(?:8|eight) ?bit\b/gi, '8-bit'], [/\b16 ?bit\b/gi, '16-bit'], [/\bfilm noir\b/gi, 'film-noir'], [/\bneo soul\b/gi, 'neo-soul'], [/\bnu jazz\b/gi, 'nu-jazz'], [/\bacid jazz\b/gi, 'acid-jazz'], [/\bnu disco\b/gi, 'nu-disco'], [/\bk pop\b/gi, 'k-pop'], [/\bj pop\b/gi, 'j-pop'], [/\belectro swing\b/gi, 'electro-swing'], [/\bsleigh bells\b/gi, 'sleigh-bells'], [/\bnew age\b/gi, 'new-age'], [/\beasy listening\b/gi, 'easy-listening'], [/\bup tempo\b/gi, 'uptempo'], [/\bdown tempo\b/gi, 'downtempo'], [/\bmid tempo\b/gi, 'mid-tempo'], [/\blaid back\b/gi, 'laid-back'], [/\bold school\b/gi, 'old-school'], [/\blow key\b/gi, 'low-key'], [/\bfeel good\b/gi, 'feel-good'], [/\bbig band\b/gi, 'big-band'], [/\bmarching band\b/gi, 'marching-band'], [/\bzero gravity\b/gi, 'weightless'], [/\bhonky tonk\b/gi, 'honky-tonk'], [/\bcha cha\b/gi, 'cha-cha'], [/\b(?:double|upright|stand-?up) bass\b/gi, 'double-bass'], [/\bchill(?:ed|ing)?[ -]out\b/gi, 'chill-out'], [/\bfinger[ -]?snaps?\b/gi, 'snaps'], [/\bhand[ -]?claps?\b/gi, 'claps'], [/\bouter space\b/gi, 'space'], [/\bcoffee (?:shop|house|bar)s?\b/gi, 'coffeeshop'], [/\bbook ?(?:shop|store)s?\b/gi, 'bookshop'], [/\b(?:sub|deep sub) bass\b/gi, 'bass'], [/\bbass drums?\b/gi, 'kick'], [/\bfairy[ -]?tales?\b/gi, 'fairytale'], [/\be piano\b/gi, 'e-piano'], [/\bsteel (pan|drums?)\b/gi, 'steel-$1'], [/\bhi hats?\b/gi, 'hi-hat'], [/\bvideo games?\b/gi, 'video-game'],
  [/\b(?:elevator|lift|hold|on hold|waiting room|supermarket|lobby|department store) music\b/gi, 'elevator-music'], [/\b(?:film|movie|hollywood) (?:score|soundtrack|music)s?\b/gi, 'film-score'],
]
export const together = (text) => TOGETHER.reduce((all, [re, word]) => all.replace(re, word), text)
/** The speeds a piece can have (music-order.mjs), and the nearest one to what is asked for. */
export const SPEEDS = Object.freeze([60, 70, 80, 96])
export const nearestSpeed = (bpm) => SPEEDS.reduce((best, one) => (Math.abs(one - bpm) < Math.abs(best - bpm) ? one : best))
/** What a word is here: 'mood' (`of`: 'how', 'kind' or 'thing'), 'glue', 'asking' or null, and the word that is sent for it. */
export function wordOf(text) {
  const plain = bare(text), of = known(plain)
  if (/^(?:hopefully|surely|namely)$/.test(plain)) return { is: 'asking', word: text }
  if (of) return { is: 'mood', of, word: text }
  const speed = /^(\d+)-bpm$/.exec(plain)
  if (speed) return { is: 'mood', of: 'speed', word: `${nearestSpeed(Number(speed[1]))} bpm`, ...(SPEEDS.includes(Number(speed[1])) ? {} : { from: Number(speed[1]) }) }
  if (BECOMES.has(plain)) { const { name, mood } = BECOMES.get(plain); return { is: 'mood', of: 'other', word: mood, name } }
  if (SAME.has(plain) && SAME.get(plain)) { const word = SAME.get(plain); return { is: 'mood', of: word.includes(' ') ? 'kind' : known(word), word, ...(plain.startsWith('elevator') || plain === 'muzak' || plain === 'supermarket' ? { name: 'elevator music' } : {}) } }
  // both halves of "piano-led" have to be known
  const halves = plain.split('-').filter(Boolean)
  if (halves.length > 1 && halves.every((half) => known(half) || GLUE.has(half)) && halves.some(known)) return { is: 'mood', of: halves.map(known).find(Boolean), word: text }
  if (GLUE.has(plain)) return { is: 'glue', word: text }
  if (Object.hasOwn(OTHERS, plain)) { const word = OTHERS[plain]; return { is: GLUE.has(word) ? 'glue' : 'mood', of: known(word), word } }
  return { is: ASKING.has(plain) || ASKING_ELSEWHERE.has(plain) || /^(?:musica|musique|musik|muziek|muzyka)$/.test(plain) ? 'asking' : null, word: text }
}
/** Whether it is one word of ours as it stands, a hyphen in it or not: "Lo-Fi" is, "Autumn-Rose" is two. */
export const oneWord = (text) => { const plain = bare(text); return Boolean(known(plain)) || BECOMES.has(plain) || SAME.has(plain) }
/** Signs that mean a mood here, as English words with spaces around them. */
export const signsToWords = (text) => SIGNS.reduce((all, [word, re]) => all.replace(re, ` ${word} `), text.replace(/音楽|音乐|音樂|음악/g, ' music '))
/** Text as words: letters, with an apostrophe or a hyphen in the middle, "r&b", "80s". */
export const wordsOf = (text) => text.match(/r&b|[\p{L}\p{M}\d]+(?:['-][\p{L}\p{M}\d]+)*/giu) ?? []
