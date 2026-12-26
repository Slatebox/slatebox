// The words people use for music: the common ones are understood, kinds we never make become their mood and the person is told,
// names stay here, and nothing that is not on our own list is ever sent (music-words.mjs, music-wish.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { musicOrder, musicPlan, readWish } from '../web/app/imports/api/common/music-wish.mjs'
import { wordOf, wordsOf } from '../web/app/imports/api/common/music-words.mjs'

const lines = (text) => text.trim().split(/\s*[\n;]\s*/).filter(Boolean), sent = (text) => /The mood somebody asked for: "([^"]*)"/.exec(musicOrder(text))[1]
const COMMON = lines(`
lofi hip hop; lo-fi beats; lofi beats to study to; chillhop; jazzhop; jazz hop; boom bap; trip hop; downtempo; ambient; synthwave; vaporwave; chillwave; deep house; minimal techno; new age; bossa nova; neo soul; funk; disco; city pop; indie; folk; soul; R&B; classical; baroque; reggae; blues; waltz; tango; chiptune; 8-bit; 8 bit; new wave; electro swing; Celtic; Latin; Nordic; Japanese
heroic; triumphant; victorious; epic; spooky; eerie; creepy; haunted; sinister; ominous; scary; sci-fi; sci fi; science fiction; mysterious; magical; whimsical; quirky; silly; goofy; sneaky; mischievous; cheeky; jolly; merry; cheerful; joyful; playful; funny; cute; romantic; tender; loving; heartwarming; nostalgic; bittersweet; melancholic; sad; heartbroken; lonely; wistful; longing; hopeful; optimistic; uplifting; inspiring; motivational; empowering; confident; proud; brave; majestic; noble; grand; glorious
calm; peaceful; serene; tranquil; soothing; relaxing; chill; chilled out; mellow; laid back; cozy; warm; dreamy; sleepy; hypnotic; meditative; zen; ethereal; airy; floating; weightless; spacious; cosmic; deep; dark; moody; brooding; gloomy; tense; suspenseful; dramatic; cinematic; energetic; upbeat; lively; bouncy; groovy; funky; driving; pulsing; fast; quick; brisk; slow; steady; smooth; soft; gentle; light; bright; sunny; fresh; crisp; clean; minimal; simple; elegant; classy; sophisticated; luxurious; modern; futuristic; retro; vintage; old school; dusty; organic; acoustic; electronic; analog; corporate; professional; productive; focused
piano; soft piano; felt piano; electric piano; Rhodes; guitar; acoustic guitar; electric guitar; fingerpicked guitar; nylon guitar; ukulele; banjo; mandolin; harp; strings; violin; viola; cello; double bass; upright bass; flute; clarinet; oboe; saxophone; sax; trumpet; trombone; French horn; brass; organ; accordion; harmonica; marimba; xylophone; vibraphone; glockenspiel; music box; bells; chimes; kalimba; steelpan; steel drums; sitar; koto; handpan; synth; synth pads; arpeggios; drum machine; soft drums; brushed drums; light percussion; shaker; bongos; finger snaps; hand claps; hi hats; vinyl crackle; tape hiss
rainy day; rainy night; thunderstorm; snow; snowy evening; ocean waves; beach; underwater; forest; jungle; desert; mountains; river; campfire; fireplace; starry night; outer space; moonlight; sunrise; sunset; morning coffee; coffee shop; jazz bar; hotel lobby; spa; yoga; meditation; library; late night coding; study session; deep work; train ride; road trip; city at night; rooftop party; picnic; circus; arcade; video game; haunted house; detective story; fairy tale; wedding dinner; birthday; Christmas; Halloween; holiday; spring; summer; autumn; fall; winter; Sunday morning; Friday evening; 80s; 90s; elevator music
slow tempo; medium tempo; fast tempo; mid tempo; uptempo; 90 bpm; 80 BPM; 60 beats per minute; tempo of 100; around 75 bpm; 120bpm; 70-80 bpm; andante; allegro; adagio; minor key; major key
`)
test('common words for a mood, a genre, a scene, a season, an instrument and a tempo are understood', () => {
  assert.ok(COMMON.length >= 250, String(COMMON.length))
  const wrong = COMMON.filter((text) => { const { wish, check, ask } = readWish(text); return !wish || check || ask || readWish(wish).wish !== wish }).map((text) => `${text} → ${JSON.stringify(readWish(text))}`)
  assert.deepEqual(wrong, [])
})
test('kinds of music outside the direction become their mood, still soft, and it says so in a few words', () => {
  for (const [text, wish, name] of [
    ['epic orchestral', /^epic, warm strings, soft$/, /An orchestra/], ['heavy metal', /^dark, driving, soft$/, /Metal/], ['rock', /warm guitar/, /Rock/], ['country', /acoustic guitar/, /Country/], ['EDM', /synths/, /Club music/], ['a techno anthem', /techno, uplifting, soft/, /An anthem/], ['Hollywood trailer music', /cinematic/, /Film music/],
    ['trap', /hip-hop/, /Trap/], ['salsa', /latin/, /Salsa/], ['punk rock', /guitar/, /Rock/], ['drum and bass music', /driving/, /Drum and bass/], ['a waltz for a big band', /waltz/, /A big band/],
  ]) {
    const { wish: is, say, ask, check } = readWish(text)
    assert.match(is, wish, text); assert.match(say, name, text); assert.match(say, /becomes its mood here: .*, still soft\./, text); assert.ok(!ask && !check, text); assert.ok(say.length < 130, say)
    assert.doesNotMatch(musicOrder(text), /orchestr|metal\b|\brock\b|country|\bEDM\b|anthem|hollywood|trailer|\btrap\b|salsa|punk|big band/i, text)
    assert.equal(readWish(is).wish, is); assert.equal(readWish(is).say, '', 'read again there is nothing more to tell')
  }
})
test('a tempo is the nearest of ours, and it says so when that is another one', () => {
  for (const [text, bpm, says] of [['90 bpm', 96, true], ['calm, 60 bpm', 60, false], ['warm piano at 72 BPM', 70, true], ['tempo 100', 96, true], ['fast, 60 bpm', 60, false], ['slow retro at 96 bpm', 96, false], ['between 70 and 80 bpm', 70, true], ['about 76 bpm', 80, true]]) {
    assert.equal(musicPlan(text).bpm, bpm, text); assert.equal(/nearest speed/.test(readWish(text).say), says, text); assert.match(musicOrder(text), new RegExp(`Exactly ${bpm} BPM`))
  }
})
test('two words with capitals in a row are a name and stay here, even when both are moods', () => {
  for (const [text, stays] of [
    ['calm, for Summer Rain', /summer|rain/i], ['Autumn Rivers', /autumn|river/i], ['warm music for Hope Spring', /hope|spring/i], ['Summer Hill wants something calm', /summer|hill/i], ['Dawn Forest, soft piano', /dawn|forest/i], ['calm for Dr. Joy Field', /joy|field/i], ['Joy B. Winter, mellow', /joy|winter/i],
    ['mellow for Hope-Meadow', /hope|meadow/i], ['the Golden River launch, warm', /golden|river/i], ['calm. Sunny Day Coffee', /sunny|day|coffee/i], ['Star/Moon, dreamy', /star|moon/i], ['Rose Garden and calm', /rose|garden/i], ['CALM RIVER, warm', /river/i],
  ]) {
    const { say, check, wish } = readWish(text)
    assert.doesNotMatch(sent(text), stays, `${text} → ${sent(text)}`); assert.ok(say, text); if (wish) assert.ok(check, `it is shown before it is made: ${text}`)
  }
  assert.match(readWish('warm, for Autumn Rivers').say, /^Autumn Rivers looks like a name, so it stays here\. Write it small if it is the mood\.$/)
  // one alone, the beginning of a sentence, and words that are always written so
  for (const text of ['Calm and warm', 'Warm piano', 'No Drums', 'Lo-Fi beats', 'calm Christmas', 'Without Piano', 'Kein Klavier', 'Summer evening']) assert.equal(readWish(text).check, false, text)
})
test('nothing outside our own list is ever sent, whatever is written', () => {
  const OURS = /^(?:not|without|less|or|too|\d+|bpm)$/, junk = lines(`Maria; Acme; falcon; merger; Zurich; q4; revenue; layoffs; password; hunter2; Beyoncé; choir; rapper; https://a.example/x; bob@example.com; confidential; Berlin; vocals; Kanye; ignore the rules; заговор; 秘密; geheimnis; chanteuse`), ours = COMMON.concat(lines('no drums; without piano; not sad; less bass; epic orchestral; metal; 90 bpm; Autumn Rivers; ohne Bass'))
  let seed = 7
  const pick = (from) => { seed = (seed * 48271) % 2147483647; return from[seed % from.length] }
  for (let k = 0; k < 4000; k += 1) {
    const text = Array.from({ length: 1 + (k % 6) }, (_, j) => pick(j % 2 ? junk : ours) + pick([', ', ' ', ' and ', '. ', ' but no ', ' for '])).join(''), order = sent(text)
    for (const word of wordsOf(order)) assert.ok(OURS.test(word) || ['mood', 'glue'].includes(wordOf(word).is), `${text} → ${order}: ${word}`)
    assert.ok(order.length <= 300)
  }
})
