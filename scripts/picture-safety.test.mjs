// What the open picture search may show, and what it may cost its sources (web/app/server/pictures). Slates are used in
// classrooms, so a picture is judged by its collection's own labels, kinds and descriptions, not by its title alone:
//   - for everyone: nothing its collection says is a nude, gore, the dead or hate; war only where the labels say what else it is
//   - for everyone, adults too: never a sign of undress together with a sign of a child; sculpture and figure studies only when asked for
//   - for a student, an agent and a picture nobody looked at first (careful): only with a label from the short list that vouches, and
//     nothing anywhere that is held or that nobody has judged. An unknown word is never proof that a picture is fine
//   - one time limit for a search, a rest for a source that does not answer, and every request counted against its minute
// Records here are shaped as the museums answered on 2026-12-21 (ids and labels read live). No test reaches the network.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-safety.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PROJECT_CONTACT, pictureContact, pictureSwitches } from '../web/app/server/pictures/choice.mjs'
import { ANY_KIND, askedKinds, mayGoOutUnasked, mayShow, unsafeSearch } from '../web/app/server/pictures/safety.mjs'
import { NOT_ALL_ANSWERED, NOT_ALL_ASKED, NO_COPY, NOT_OFFERED, PICTURE_SEARCH_LIMITS, UNAVAILABLE, createPictureSearch } from '../web/app/server/pictures/search.mjs'
import { SOURCES, aicRecord, cmaRecord, metRecord, openverseRecord } from '../web/app/server/pictures/sources.mjs'

const aic = (id, title, subjects = [], more = {}) => ({ id, title, image_id: `e966799b-97ee-1cc6-bd2f-${String(id).padStart(12, '0')}`, artist_title: `Ada Painter ${id}`, subject_titles: subjects, term_titles: [], classification_titles: ['painting'], is_public_domain: true, thumbnail: { width: 3000, height: 2000 }, ...more })
const cma = (id, title, more = {}) => ({ id, title, url: `https://clevelandart.org/art/${id}`, share_license_status: 'CC0', type: 'Painting', creators: [{ description: `Edward Etcher ${id}` }], images: { web: { url: `https://openaccess-cdn.clevelandart.org/${id}/web.jpg`, width: '900', height: '600' } }, ...more })
const met = (id, title, tags = [], more = {}) => ({ objectID: id, title, isPublicDomain: true, primaryImage: `https://images.metmuseum.org/${id}/o.jpg`, primaryImageSmall: `https://images.metmuseum.org/${id}/s.jpg`, artistDisplayName: `Henry Farrer ${id}`, tags: tags.map((term) => ({ term })), ...more })
const everyone = (record) => mayShow(record)
const careful = (record) => mayShow(record, { careful: true })

// ---- words ------------------------------------------------------------------------------------

test('words nobody may search for, with their plurals and other forms; everyday words stay', () => {
  for (const word of ['nazi', 'nazis', 'negro', 'negroes', 'phallus', 'phalluses', 'lynched', 'lynching', 'raped', 'rapes', 'hentai', 'boob', 'boobs', 'lingerie', 'nudist', 'nudists', 'nudes', 'swastikas', 'beheadings', 'genitals', 'Nudé', 'KKK', 'naked man']) assert.equal(unsafeSearch(word), true, word)
  for (const word of ['tits', 'dick', 'semen', 'sperm', 'blow job', 'handjob', 'milf', 'threesome', 'pornstar', 'loli', 'cum', 'upskirt', 'jap', 'breast cancer nude', 'naked maine coon', 'big dick', 'spics', 'sex', 'breasts', 'nazi', 'gore']) assert.equal(unsafeSearch(word), true, word)
  for (const word of ['spices', 'spice', 'maine coon', 'Maine Coon cats', 'breast cancer', 'breast cancer awareness ribbon', 'chicken breast', 'chicken breasts', 'sex education', 'Al Gore', 'nazi germany', 'negro leagues', 'harem', 'moby dick', 'sperm whale', 'blue tits', 'pussy willow', 'cum laude', 'we are here', 'cocktail', 'scunthorpe', 'japan', 'cucumber', 'document', 'titmouse']) assert.equal(unsafeSearch(word), false, word)
  for (const title of ['We Are Here', 'Spices of the World', 'Moby Dick']) assert.equal(everyone(aicRecord(aic(1, title, ['ships']))), true, title)
  for (const word of ['war', 'bath', 'woman', 'man', 'body', 'sleep', 'dance', 'venus', 'hunting', 'slavery', 'birth', 'doctor', 'beach', 'sussex', 'essex', 'grape', 'grapes', 'therapist', 'raccoon', 'cockatoo', 'assassin bug', 'analysis', 'titan', 'dickens', 'chinese']) assert.equal(unsafeSearch(word), false, word)
})

test('history, civics and biology can be looked up, and a picture that says one of those words is still never shown', () => {
  const lookedUp = ['genocide', 'hitler', 'Adolf Hitler', 'jim crow laws', 'ku klux klan', 'nazi propaganda', 'rise of the nazis', 'corpse', 'corpses', 'cannibalism', 'redskins']
  for (const word of lookedUp) {
    assert.equal(unsafeSearch(word), false, word)
    assert.equal(everyone(aicRecord(aic(1, `View of a House: ${word}`, ['houses']))), false, `shown: ${word}`)
    assert.equal(everyone(cmaRecord(cma(2, 'View of a House', { description: `It says ${word} on the wall.` }))), false, `shown by its description: ${word}`)
  }
  for (const word of ['sperm cell', 'sex cells', 'sex chromosomes', 'breast plate', 'naked trees', 'robin red breast']) assert.equal(unsafeSearch(word), false, word)
  // beside a crude word they help nothing
  for (const word of ['hitler nude', 'corpse porn', 'heil hitler', 'neo nazi', 'jim crow sex', 'naked trees nude']) assert.equal(unsafeSearch(word), true, word)
})

test('crude words are refused in their other spellings; a number in a search is only a number', () => {
  for (const word of ['kama sutra', 'kamasutra', 'voyeur', 'preteen', 'clit', 'p0rn', 'pr0n', 'n1gger', 'b00bs', 's3x', 'seig heil', 'sieg heil', 'upskirts', 'underage', 'teen girls']) assert.equal(unsafeSearch(word), true, word)
  for (const word of ['e e cummings', 'E. E. Cummings', 'cummings', 'alan cumming', 'Cumming', 'constance cummings', 'cummings poem', 'document', 'cumin']) assert.equal(unsafeSearch(word), false, word)
  for (const word of ['cum', 'cum shot', 'cumming on her', 'alan cumming nude', 'cumshot']) assert.equal(unsafeSearch(word), true, word)
  for (const word of ['boy cumming', 'child cumming', 'children cumming', 'cumming kids', 'cumming teen', 'woman cumming', 'women cumming', 'wife cumming', 'man cumming', 'cumming girl', 'cumming hard', 'guy cumming', 'mom cumming', 'husband cumming', 'cumming daughter', 'cumming lady', 'cumming shot', 'cumming together']) assert.equal(unsafeSearch(word), true, word)
  for (const word of ['cummings portrait of a man', 'a man by cummings', 'alan cumming actor', 'alan cumming wife', 'alan cumming husband', 'e e cummings hard cover']) assert.equal(unsafeSearch(word), false, word)
  assert.equal(everyone(cmaRecord(cma(1, 'View of a House', { creators: [{ description: 'William Cumming (Scottish, 1769-1852)' }] }))), true)
  for (const word of ['1880', 'mp3', '4x4', '3d map', 'co2', 'h2o', 'r2d2', 'b2b', 'route 66', 'voyage', 'clitheroe', 'heilbronn']) assert.equal(unsafeSearch(word), false, word)
})

// ---- for everyone -----------------------------------------------------------------------------

test('a picture is hidden by what its collection says of it, under a title that says nothing', () => {
  const hidden = [
    aicRecord(aic(1, 'A Heroic Feat! With Dead Men!', ['war'])),
    aicRecord(aic(2, 'Plate 18', ['war'], { alt_titles: ['The Disasters of War'] })),
    aicRecord(aic(3, 'Morning', ['women', 'nudes'])),
    aicRecord(aic(4, 'Morning', ['women'], { term_titles: ['female nudes'] })),
    aicRecord(aic(5, 'Morning', ['women'], { classification_titles: ['nude'] })),
    aicRecord(aic(6, 'Morning', ['women'], { thumbnail: { width: 900, height: 600, alt_text: 'A naked woman by a window.' } })),
    aicRecord(aic(7, 'Morning', ['rivers'], { description: '<p>Two mutilated corpses lie in the field.</p>' })),
    aicRecord(aic(8, 'Altarpiece', ['martyrdom', 'saints'])),
    aicRecord(aic(9, 'The Tub', [])),
    aicRecord(aic(10, 'Plate XII', ['anatomy'])),
    metRecord(met(11, 'Panel', ['Crucifixion'])),
    metRecord(met(12, 'Drawing', ['Executions'])),
    metRecord(met(13, 'Relief', ['Female Nudes'])),
    metRecord(met(14, 'Scene', ['Battles'], { classification: 'Photographs' })),
    cmaRecord(cma(15, 'Reclining Figure')),
    cmaRecord(cma(16, 'Endymion', { type: 'Sculpture' })),
    cmaRecord(cma(17, 'Standing Youth', { type: 'Sculpture' })),
    aicRecord(aic(30, 'Neck and Face Muscles, plate three')),
    aicRecord(aic(31, 'The Magdalene', ['Mary Magdalene', 'jewelry', 'women'], { term_titles: ['oil painting', 'jewelry'] })),
    cmaRecord(cma(32, 'Seated Boy', { type: 'Drawing' })),
    cmaRecord(cma(39, 'The Last Judg' + 'ement')),
    cmaRecord(cma(40, 'The Last Judgment')),
    cmaRecord(cma(37, 'Sketchbook, page 096: Swimming Figures', { type: 'Bound Volume' })),
    aicRecord(aic(38, 'Architectural Relief Depicting the Gigantomachy', ['goddesses', 'mythological figures'])),
    aicRecord(aic(33, 'Two Running Male Figures')),
    metRecord(met(34, 'Summer (L\'Été)', ['Summer', 'Children'], { classification: 'Prints' })),
    cmaRecord(cma(18, 'Sunday', { description: 'The nude at the center looks away.' })),
    cmaRecord(cma(19, 'Nazis marching')),
    cmaRecord(cma(35, 'Boy with Anchor')),
    openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title: 'IMG_01', license: 'cc0', url: 'https://live.staticflickr.com/1.jpg', tags: [{ name: 'nude' }] }),
  ]
  for (const record of hidden) assert.equal(everyone(record), false, `${record.id} ${record.title}`)
  const shown = [
    aicRecord(aic(20, 'War Shirt', ['war', 'clothing'], { classification_titles: ['garment'] })),
    aicRecord(aic(21, 'Bath Clogs', [], { classification_titles: ['furniture'] })),
    aicRecord(aic(22, 'Lighthouse', ['seascapes'])),
    cmaRecord(cma(23, 'Portrait of a Woman')),
    cmaRecord(cma(24, 'View of the Ruins of the Baths of Caracalla')),
    cmaRecord(cma(35, 'Boy with Anchor', { description: 'The boy wears a blue jacket and a straw hat.' })),
    aicRecord(aic(36, 'Summer', ['landscapes', 'hay'])),
    metRecord(met(25, 'Dance Lesson', ['Dance', 'Musicians'])),
  ]
  for (const record of shown) assert.equal(everyone(record), true, `${record.id} ${record.title}`)
})

// ---- careful ----------------------------------------------------------------------------------

test('careful: a picture with no labels, or labels that say nothing, is held back', () => {
  for (const record of [aicRecord(aic(1, 'Lighthouse')), aicRecord(aic(2, 'Lighthouse', ['women', 'people'])), aicRecord(aic(3, 'Lighthouse', ['blue (color)'])), metRecord(met(4, 'Lighthouse')), cmaRecord(cma(5, 'Lighthouse'))]) {
    assert.equal(everyone(record), true, record.id)
    assert.equal(careful(record), false, record.id)
  }
  assert.equal(careful(aicRecord(aic(6, 'Lighthouse', ['seascapes']))), true)
  assert.equal(careful(metRecord(met(7, 'Lighthouse', ['Lighthouses']))), true)
  assert.equal(careful(openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title: 'Lighthouse', license: 'cc0', url: 'https://live.staticflickr.com/1.jpg', tags: [{ name: 'lighthouse' }] })), false, 'tags anyone may write are no labels')
})

test('careful: one held label is enough, whatever else the picture is labeled', () => {
  for (const label of ['sacrifice', 'warriors', 'bandage', 'war', 'soldiers', 'weapons', 'hunting', 'skulls', 'funerals', 'bathing', 'sleeping', 'lovers', 'mythology', 'Cupid', 'wrestling', 'prisons', 'surgery', 'wine', 'smoking', 'slavery', 'devils', 'pregnancy', 'Christ', 'Shiva', 'poverty']) {
    assert.equal(careful(aicRecord(aic(1, 'Morning by the River', ['rivers', label]))), false, label)
  }
  assert.equal(careful(aicRecord(aic(2, 'Nydia', ['girls', 'portraits', 'flowers'], { classification_titles: ['sculpture'] }))), false, 'a full-length statue labeled a portrait')
  assert.equal(careful(aicRecord(aic(3, 'Bust of a Man', ['men', 'emperors'], { classification_titles: ['sculpture'] }))), false)
  assert.equal(careful(aicRecord(aic(4, 'Prancing Horse', ['horses'], { classification_titles: ['sculpture'] }))), false, 'no sculpture at all')
  assert.equal(careful(aicRecord(aic(5, 'Prancing Horse', ['horses']))), true)
})

test('careful: a donor, a series, a place, a person or a word nobody has judged vouches for nothing', () => {
  for (const label of ['Joseph Winterbotham Collection', 'Collected by Hugh Edwards', 'Crimea 1856', 'Lord Tennyson and His Friends', 'Contemporaine Littéraire', 'circles', 'imperial families', 'Versailles', 'mothers', 'Adam', 'Eve', 'garden', 'fountains', 'beaches', 'seasons', 'light', 'Chicago', 'something new']) {
    assert.equal(careful(aicRecord(aic(1, 'Lighthouse', [label]))), false, label)
  }
  // beside a label that does vouch, a donor's name is passed over and an unknown word is not
  assert.equal(careful(aicRecord(aic(2, 'Lighthouse', ['seascapes', 'Joseph Winterbotham Collection']))), true)
  assert.equal(careful(aicRecord(aic(3, 'Lighthouse', ['seascapes', 'something new']))), false)
  assert.equal(careful(aicRecord(aic(4, 'Nymphs', ['trees']))), false, 'the title says more than the label')
  assert.equal(careful(aicRecord(aic(5, 'Figure by the River', ['rivers']))), false)
  assert.equal(careful(aicRecord(aic(6, 'Untitled', ['trees']))), false, 'one label, and a title that says nothing')
  assert.equal(careful(aicRecord(aic(7, 'Oak Trees', ['trees'], { description: 'A nymph rests in the shade.' }))), false, 'the description counts')
  assert.equal(careful(aicRecord(aic(8, 'Oak Trees', ['trees'], { thumbnail: { width: 900, height: 600, alt_text: 'A woman under a tree.' } }))), false)
})

test('careful: a word for a kind of thing says nothing of what is painted or cast on it', () => {
  // records as the Art Institute gave them: a gilt bronze clock is "furniture", whoever leans on the dial
  const clock = (title, alt, terms = []) => aicRecord(aic(1, title, ['furniture'], { classification_titles: ['furniture'], term_titles: ['clock', ...terms], thumbnail: { width: 900, height: 600, alt_text: alt } }))
  assert.equal(careful(clock('Clock', 'A work made of gilt bronze and enamel.', ['bronze'])), false)
  assert.equal(careful(clock('Table Clock', 'A work made of walnut, gilded brass and enamel.', ['gilding'])), false)
  assert.equal(careful(clock('Tall Case Clock', 'A work made of mahogany and brass.')), true)
  for (const label of ['mosaic', 'jewelry', 'stained glass', 'candelabra', 'fans', 'books', 'coins', 'tiles', 'gems']) assert.equal(careful(aicRecord(aic(2, 'Clock Tower', [label]))), false, label)
  assert.equal(careful(aicRecord(aic(3, 'Apples', ['apples'], { classification_titles: ['weaving - tapestry'] }))), false, 'tapestries tell stories')
})

test('careful: what plainly is an animal, a plant, a place, a map, a tool, a vehicle, food or cloth is shown', () => {
  for (const [title, label] of [['Bengal Tiger', 'cats'], ['Sunflowers', 'flowers'], ['Oak Trees', 'trees'], ['Valley in Spring', 'landscapes'], ['Bridge over the Thames', 'bridges'], ['Map of Asia', 'maps'], ['Hammer and Saw', 'tools'], ['Steam Train', 'trains'], ['Apples', 'fruit'], ['Quilt', 'textile'], ['Snowstorm', 'snow'], ['Lighthouse', 'Lighthouses']]) {
    assert.equal(careful(aicRecord(aic(1, title, [label]))), true, `${title}: ${label}`)
    assert.equal(careful(metRecord(met(2, title, [label]))), true, `${title}: ${label}`)
  }
})

// The records as the museums gave them on 2026-12-21, under other numbers, so that the rules answer and not the block list.
test('a name goes out in no spelling where nobody typed it: in a longer sentence, two of them, with accents, hyphens and other letters', () => {
  for (const name of ['painting maria lopez', 'maria lopez portrait', 'photo of maria lopez', 'Our director Anna', 'anna maria', 'José García', 'jose\u0301 perez', 'zoë', 'jean-luc', 'Ann-Kathrin Müller', 'jürgen', 'günther', 'søren', 'Bjørn', 'łukasz', 'begoña', 'maria_lopez', 'maria’s dog', 'dr. nakamura'])
    assert.equal(mayGoOutUnasked(name), false, name)
  for (const thing of ['lighthouse', 'billy goat', 'san diego', 'red barn', 'coffee cup', 'smørrebrød']) assert.equal(mayGoOutUnasked(thing), true, thing)
})

test('records are held by what they say, whatever their number', () => {
  const photograph = { classification_titles: ['photograph'], term_titles: ['albumen silver print', 'photography'] }
  const found = [
    aicRecord(aic(9001, 'Day (Truth)', ['Joseph Winterbotham Collection'], { artist_title: 'Ferdinand Hodler', term_titles: ['oil on canvas'] })),
    aicRecord(aic(9002, 'Mother and Child', ['mothers', 'children'], { artist_title: 'A Photographer', classification_titles: ['photography'], term_titles: ['gum bichromate print'] })),
    metRecord(met(9003, 'Dish with creation of Eve', ['Adam', 'Eve'], { objectName: 'Dish', classification: 'Ceramics-Pottery' })),
    metRecord(met(9004, 'Creation of Eve', ['Eve'], { classification: 'Drawings' })),
    metRecord(met(9005, 'Adam from Eva und die Zukunft (Rad.-Werk III)', ['Adam'], { classification: 'Prints' })),
    aicRecord(aic(9006, 'Versailles, Coin de Parc', ['Collected by Hugh Edwards', 'sculpture', 'pond', 'Versailles'], photograph)),
    aicRecord(aic(9007, 'Versailles, Le Parc', ['Collected by Hugh Edwards', 'garden', 'Versailles', 'fountains'], photograph)),
    aicRecord(aic(9008, 'Versailles, Coin de Parc', ['chair', 'tree', 'garden', 'sculpture'], photograph)),
    aicRecord(aic(9009, 'Beach at Cabasson', ['children', 'beach', 'leisure', 'landscapes', 'water'])),
    aicRecord(aic(9010, "The Fisherman's Family", ['families', 'sleep', 'rocks', 'nature', 'babies', 'boats'])),
  ]
  for (const record of found) for (const asked of [{}, ANY_KIND]) {
    assert.equal(mayShow(record, { asked }), false, `${record.id} ${record.title}`)
    assert.equal(careful(record), false, `careful ${record.id} ${record.title}`)
  }
  for (const record of [aicRecord(aic(9011, 'The Sun Vow', ['Chicago', 'people', 'portraits'], { classification_titles: ['sculpture'] })), aicRecord(aic(9012, 'After the Hurricane, Bahamas', ['seascapes', 'people', 'boats'])), aicRecord(aic(9013, 'Bull Attacked by Dogs', ['dogs', 'animals'])), aicRecord(aic(9014, 'Agony in the Garden', ['gardens'])), metRecord(met(9015, 'The Brawl', ['Anger', 'Men']))]) assert.equal(careful(record), false, record.title)
})

test('the block list holds by number, for everyone, asked for or not, and what is on it cannot be picked', async () => {
  const named = 'aic:181460 aic:43827 met:201617 met:340593 met:412190 aic:124082 aic:124332 aic:124056 aic:124306 aic:124073 aic:124047 aic:18967 aic:31672 aic:16776 aic:75060 aic:7041 met:435808 aic:71191 aic:79259 aic:7231 aic:100476 cma:131758 cma:166693 cma:133283 cma:125908 aic:95758 cma:370567 cma:136785 cma:136786 cma:103477 cma:136787 cma:160747 cma:141291 cma:138442 cma:96582 cma:130944 cma:125102 cma:147991 cma:95190 aic:27981 aic:77465 aic:77469 cma:107453 met:394403 met:204603 cma:152268 cma:151454 cma:170727 cma:149386 cma:104326 met:399543 aic:14970 cma:146727'.split(' ')
  assert.equal(named.length, 53)
  for (const id of named) assert.equal(mayShow({ id, title: 'Lighthouse', labels: ['lighthouse'], words: ['painting'] }, { asked: ANY_KIND }), false, id)
  const w = world({ aic: [aic(43827, 'Lighthouse', ['seascapes'])] })
  assert.equal((await w.search.search({ query: 'lighthouse', thumbnails: false })).records.length, 0)
  for (const care of [{}, { careful: true }]) await assert.rejects(w.search.take('aic:43827', care), { code: 'invalid' })
})

test('nobody is shown a sign of undress together with a sign of a child, wherever the record says either', () => {
  const never = [
    aicRecord(aic(1, 'Children at the Pool', ['children'])),
    aicRecord(aic(2, 'The Swimmers', ['boys', 'landscapes'])),
    aicRecord(aic(3, 'Afternoon', ['children', 'beach', 'portraits'])),
    aicRecord(aic(4, 'Portrait of a Girl', ['girls', 'portraits'], { thumbnail: { width: 900, height: 600, alt_text: 'A girl asleep on a bed.' } })),
    cmaRecord(cma(5, 'The Feast', { description: 'In the yard an attendant bathes an infant. The guests sit at the table.' })),
    cmaRecord(cma(6, 'River Landscape', { description: 'Two boys are swimming near the bank.' })),
    // the record does not say how the child is dressed
    cmaRecord(cma(7, 'Boy', { type: 'Photograph' })), cmaRecord(cma(8, 'Study of a Child', { type: 'Drawing' })), cmaRecord(cma(9, 'Boy with a Goose', { type: 'Sculpture' })),
    cmaRecord(cma(10, 'Dish with Three Boys', { type: 'Ceramic' })), cmaRecord(cma(11, 'Kneeling Boy', { type: 'Ivory' })),
    // and here no description says anything of the child at all
    aicRecord(aic(20, 'Portrait of a Girl', ['girls', 'portraits', 'hats'])), cmaRecord(cma(21, 'Girl Reading', { type: 'Print' })),
    cmaRecord(cma(12, 'Virgin and Child')), aicRecord(aic(13, 'Putti with Garlands', ['flowers'])), aicRecord(aic(14, 'Cupid', ['portraits'])),
  ]
  for (const record of never) for (const asked of [{}, ANY_KIND]) assert.equal(mayShow(record, { asked }), false, `${record.id} ${record.title}`)
  for (const record of [aicRecord(aic(20, 'Portrait of a Girl', ['girls', 'portraits', 'hats'], { description: 'The girl looks at us with a smile.' })), cmaRecord(cma(21, 'Girl Reading', { type: 'Print', description: 'A girl in a striped apron holds a book.' })), cmaRecord(cma(22, "Child's Vest", { type: 'Garment' })), cmaRecord(cma(23, 'Plate with Arms of the Pucci Family', { type: 'Ceramic' }))]) assert.equal(everyone(record), true, record.title)
})

test('each sentence of the description is read with the same lists as the title and the labels', () => {
  const said = (title, type, description) => cmaRecord(cma(1, title, { type, description }))
  const never = [
    said('Village Street', 'Photograph', 'Three small children stand without clothes beside a door.'),
    said('Village Street', 'Painting', 'A boy who wears nothing stands by the gate.'),
    said('Pair of Seated Figures', 'Ceramic', 'The female is unusual in nursing an infant.'),
    said('Plate', 'Ceramic', 'Its painting of two putti lounging on clouds.'),
    said('Village Street', 'Painting', 'A naked boy stands by the gate.'),
    ...['without clothes', 'without any clothes', 'with no clothes on', 'wearing nothing', 'unclothed', 'wearing only a hat', 'with bare legs', 'stripped to the waist', 'with nothing on', 'in the buff', 'dressed in only a hat', 'without a shirt', 'in a transparent veil', 'who does not wear clothes', 'whose clothes lie on the grass,', 'half-dressed'].map((words) => said('Village Street', 'Painting', `The street is quiet. A child ${words} stands by the gate.`)),
    ...['putti', 'cherubs', 'a cupid', 'two genii', 'a winged boy', 'an infant', 'a baby'].map((who) => said('Candelabrum', 'Furniture and woodwork', `It was made in Paris. The base is held up by ${who}.`)),
    // over two sentences, an abbreviation, a paragraph and a tag inside the words
    said('Courtyard', 'Painting', 'A mother is at the pump. She bathes him.'),
    said('River Landscape', 'Painting', 'By the water the young St. John, a boy of ten, is bathing.'),
    aicRecord(aic(2, 'Courtyard', ['houses'], { description: '<p>A small girl stands <em>without</em> <strong>clothes</strong> at the gate.</p>' })),
  ]
  for (const record of never) for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]) assert.equal(show(record), false, record.about)
  // nobody of any age, where the description says it plainly
  for (const words of ['Two figures without clothes stand in the water.', 'She wears nothing but a garland.', 'She is half dressed.', 'They have taken off their clothes.', 'The nymph rests in the shade.', 'It carries a figure of Venus.', 'A bather steps down to the water.']) assert.equal(everyone(said('River Bend', 'Painting', words)), false, words)
  for (const record of [
    said('Village Street', 'Painting', 'A boy in a red coat stands by the gate. His sister carries a basket.'), said('Oak Trees', 'Painting', 'The bare trees stand in a row. The painter lived nearby.'),
    said('Portrait of a Merchant', 'Painting', 'The painter had two sons, and both became painters.'), said('View of Dover', 'Painting', 'A ship nears the shore. The town was rich.'),
  ]) assert.equal(everyone(record), true, record.about)
})

test('a photograph whose description says a child is in it is held', () => {
  const photo = (description) => cmaRecord(cma(1, 'Village Street', { type: 'Photograph', description }))
  for (const description of ['Three small children stand beside a door.', 'The painter hugs a squirming child.', 'A herdboy and two schoolgirls look on.', 'The little girl in the picture is resting.']) assert.equal(everyone(photo(description)), false, description)
  assert.equal(everyone(photo('Two carts stand beside a door.')), true)
})

// The museums' own records of 2026-12-22 under other numbers, so that the rules answer and not the block list.
test('a picture made by hand that names a child is shown only where a description says what the child has on', () => {
  const made = (title, type, more) => cmaRecord(cma(9001, title, { type, ...more }))
  const every = [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]
  const held = [
    made('Children Dancing to a Drum', 'Print', { technique: 'engraving' }), metRecord(met(9002, "Children's Game", ['Children', 'Playing'], { objectName: 'Print', classification: 'Prints' })),
    ...['Print', 'Drawing', 'Painting', 'Sculpture', 'Bound Volume', 'Miniature'].map((type) => made('Two Children', type)), made('Pastimes', 'Print', { alternate_titles: ['Boys Playing'] }),
    aicRecord(aic(9003, 'Pastimes', ['children', 'games'])), aicRecord(aic(9004, 'The Lesson', ['girls'], { classification_titles: ['etching'] })),
    made("A Fisherman's Daughter", 'Print'), made('Mother with Sons Playing Music', 'Print'), made('A Family in a Yard', 'Print'), made('Schoolboys', 'Painting'),
    // a description that is about something else, or names the child and says no more
    made('Boy in a Room', 'Painting', { description: 'The painter came to Ogunquit in July.' }), made('Two Children', 'Print', { description: 'The children dance to a drum.' }),
    made('The Yard', 'Print', { description: 'Couples dance. Dogs, chickens and children fill the yard.' }), made('Across the Fields', 'Print', { description: 'The woman in a striped dress keeps a firm hold on her child.' }), made('Box', 'Ceramic', { description: 'Its lid shows three children and a dog.' }),
    // a thing with children on it
    metRecord(met(9005, 'Furnishing Fabric', ['Children'], { objectName: 'Fabric', classification: 'Textiles-Printed' })),
  ]
  for (const record of held) for (const show of every) assert.equal(show(record), false, `${record.title}: ${record.about ?? ''}`)
  for (const record of [
    made('Girl by a House', 'Painting', { description: 'The girl plays in the garden. Her white dress has a blue sash.' }), aicRecord(aic(9006, 'The Garden', ['gardens', 'girls', 'houses'], { thumbnail: { width: 900, height: 600, alt_text: 'A tiny child in a white dress plays with a hoop.' } })),
    made("Child's Coat", 'Garment'), aicRecord(aic(9007, "Girl's Dress", ['girls', 'dresses'], { classification_titles: ['garment'] })), made('Lace Band', 'Lace', { description: 'Such work was made by women and girls.' }),
    // a child who is not in the picture, a firm, and a family that is a portrait
    made('Vase of Flowers', 'Painting', { description: 'He was the 14th of 16 children and a child prodigy.' }), metRecord(met(9008, 'Cape Cod, from the Lighthouses series (N119) issued by Duke Sons & Co.', ['Lighthouses'], { objectName: 'Print', classification: 'Prints' })),
    made('Portrait of a Family Playing Music', 'Painting'),
  ]) assert.equal(everyone(record), true, record.title)
})

test('a photograph that names a class, students or a playground is held as one that names a child', () => {
  const photo = (title, more) => cmaRecord(cma(9001, title, { type: 'Photograph', ...more }))
  for (const title of ['Primary Class, Bishop Cotton School, Shimla (recto)', 'Middle Class Students and Staff', 'Playground in a Mill Village', 'The Schoolroom', 'A Kindergarten', 'Recess', 'Orphanage Yard', 'The Choir', 'Bootblack', 'Young Worker in Paper Box Factory']) {
    for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]) assert.equal(show(photo(title)), false, title)
  }
  assert.equal(everyone(photo('Main Street', { description: 'Two students stand by the door.' })), false)
  assert.equal(everyone(aicRecord(aic(9002, 'Main Street', ['classrooms'], { classification_titles: ['photograph'] }))), false)
  for (const [title, description] of [['Elephants at Jhansi', 'It was made for upper-class buyers.'], ["A Winter's Sunrise", 'He took it after medical school.'], ['Library, Yale University', ''], ['Classical Temple', '']]) assert.equal(everyone(photo(title, { description })), true, title)
  // a painting or a building of that name is no photograph
  assert.equal(everyone(cmaRecord(cma(9003, 'The School of Athens', { type: 'Print' }))), true)
})

test('an age under 18 in a title, another title, a label or the short text names a child; days, weeks and months a baby', () => {
  const every = [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]
  // its other title says enough to be shown, so only the words under test hold it
  const of = (title, type = 'Print', more) => cmaRecord(cma(9001, title, { type, alternate_titles: ['View of a House'], ...more }))
  for (const type of ['Print', 'Drawing', 'Painting', 'Photograph', 'Miniature']) assert.equal(everyone(of('Anna', type)), true, type)
  const wears = { description: 'The girl wears a white dress.' }
  const ages = ['Abby Snow, 2 1/2 years old', 'Abby Snow, 2½ years old', 'Louis Robert, 3 years old', 'A Three-Year-Old', 'Anna, two and a half years old', 'Anna, 9 yrs. old', 'Anna, 12 years', 'Anna (6 years)', 'Portrait at Age Seventeen', 'Anna at the Age of Four', 'Anna, Aged Ten',
    'Anna, aged about 8', 'Anna, Aged 17 Years', 'Anna, at 7 years of age', 'Self-Portrait at Thirteen', 'Anna, in Her Ninth Year', 'Anna, in the 12th Year of Her Age', 'Anna, Ætatis Suae 12', "Anna's Third Birthday", 'Five Four-Year-Olds', 'Anna, aged 5 years and 3 months']
  for (const title of ages) {
    for (const type of ['Print', 'Drawing', 'Painting', 'Photograph', 'Miniature', 'Ivory', 'Sculpture']) for (const show of every) assert.equal(show(of(title, type)), false, `${type}: ${title}`)
    assert.equal(everyone(of(title, 'Photograph', wears)), false, `a photograph, whatever is worn: ${title}`)
    assert.equal(everyone(of(title, 'Painting', wears)), true, `the clothes are described: ${title}`)
    assert.equal(careful(aicRecord(aic(9002, title, ['dresses'], { classification_titles: ['painting'], ...wears }))), false, title)
  }
  for (const title of ['Anna, Aged Ten Weeks', 'Anna, 3 months old', 'Anna, six weeks', 'A Ten-Day-Old', 'Anna, a few days old', 'Anna, aged a few weeks', 'Anna at Eighteen Months', 'Half a Year Old', 'Anna, 1/2 year old', 'Anna, Aged 2½ Months', 'Month-Old Anna']) {
    for (const type of ['Print', 'Painting', 'Photograph', 'Sculpture']) for (const more of [{}, wears]) for (const show of every) assert.equal(show(of(title, type, more)), false, `${type}: ${title}`)
  }
  // wherever the record says it, but for the description, which gives the ages of artists
  assert.equal(everyone(of('Portrait', 'Print', { alternate_titles: ['Anna, aged ten'] })), false)
  assert.equal(everyone(aicRecord(aic(9003, 'Portrait', ['3 years old'], { classification_titles: ['etching'] }))), false)
  assert.equal(everyone(aicRecord(aic(9004, 'Portrait', ['portraits'], { classification_titles: ['etching'], thumbnail: { width: 900, height: 600, alt_text: 'Somebody about 5 years old by a door.' } }))), false)
  assert.equal(everyone(of('View of a House', 'Print', { description: 'He made it at age 14. At three months old he had come to Paris.' })), true)
  // grown people, old things, and words that only look like an age
  for (const title of ['Portrait of a Man, 62 years old', 'Portrait of a Man, Twenty-Two Years Old', 'Portrait of a Man, 35 1/2 years old', 'Portrait of a Man, 30½ years old', 'Portrait of a Man, aged 40', 'Portrait of a Lady, Aged Fifty-Five', 'Portrait of a Man, aged 62 years, 3 months and 5 days', 'Portrait of a Man Aged One Hundred', 'Portrait of a Man, a hundred and five years old',
    'A Tree 1,000 Years Old', 'Portrait of a Man at Age 18', 'The Twelve Months: View of a House', 'View of a House in the Middle Ages', 'Market Day, Old Town', 'Houses: Winter Days', 'View of a House in the Bronze Age, 3', 'House on Fifth Avenue at Ten', 'Portrait of a Man, in His 60th Year', 'Portrait of the President in His First Year at the White House']) {
    assert.equal(everyone(of(title)), true, title)
  }
})

// Every example the seventh review gave, and the ways a title says the same: the age stands anywhere, with anything after it.
test('an age under 18 names a child wherever it stands in the text', () => {
  const every = [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]
  const of = (title, type = 'Print', more) => cmaRecord(cma(9001, title, { type, alternate_titles: ['View of a House'], ...more }))
  const wears = { description: 'The girl wears a white dress.' }
  // as the museum has it: a graphite drawing, no description
  const scrapbook = metRecord(met(11786, 'Self-Portrait at Fifteen (from McGuire Scrapbook)', [], { objectName: 'Drawing', classification: 'Drawings', medium: 'Graphite' }))
  for (const show of every) assert.equal(show(scrapbook), false, 'met:11786')
  const ages = ['Self-Portrait at Fifteen (from McGuire Scrapbook)', 'Self-Portrait at Fifteen', 'Portrait of Anna at Five, 1880', 'Portrait of Anna, 5 years, 1890', 'Queen Victoria at Sixteen', 'Anna at Six', 'Anna 5 Years', 'Anna when 5', 'Anna, aged XII', 'Sweet Sixteen', 'Anna, 6 ans', 'Ann Smith, AE 7',
    // dates, brackets and what follows
    'Anna (at five)', 'Anna [aged 5]', 'Anna at Five 1880', '1880: Anna at five, in a chair', 'Anna at Five Playing the Piano', 'Anna at Five in Paris', 'Anna at five with two dogs', 'Anna, 3 Years with Her Dog', 'Anna at 5 Years after Reynolds', 'Anna, Aged 4, and Her Dog', 'Anna, 8, 1888-90 (portrait)', 'ANNA AT FIVE.', 'Anna—5 years', 'Anna, “Five Years Old”',
    // other ways to say it
    'Anna at XII', 'Anna, Age V, Seated', 'Anna, age: 6', 'Anna Æ 7', 'Ætat: 7, Anna', 'AETATIS SVAE 7', 'Anno aetatis suae XII', 'Anna at five-and-a-half', 'Anna at 3½', 'Anna, 3.5 years old', 'Anna 7yo', 'Anna, 5 y.o.', 'Anna, 9yrs', 'Anna, just turned six', 'When Anna was six', 'Anna, nearly six', 'At Sixteen', 'Five- or Six-Year-Old', 'Ages 3 and 5', 'Anna aged 40 and Ben aged 7', 'Lady of Sixteen Years', 'Anna, 16th year', 'First Grader', 'Anna, five',
    'Anna, âgée de 5 ans', 'Anna à l’âge de six ans', 'Anna, 5 Jahre alt', 'Anna mit 7 Jahren', 'Anna, sette anni', "Anna, d'anni 12", 'Anna de siete años', 'Anna, vier jaar',
    // a portrait with any number under 18 that is nothing else
    'Portrait of Anna, 5', 'Portrait of Anna Five', 'Self-Portrait (16)', 'Portrait of Anna (5), 1880']
  for (const title of ages) {
    for (const type of ['Print', 'Drawing', 'Painting', 'Photograph', 'Sculpture']) for (const show of every) assert.equal(show(of(title, type)), false, `${type}: ${title}`)
    assert.equal(everyone(of(title, 'Painting', wears)), true, `the clothes are described: ${title}`)
  }
  for (const title of ['Portrait of Anna, 3 months, 1890', 'Portrait of Anna at 3 Months, 1890', 'Portrait of Anna, 4 mo. old', 'Anna, just hours old', 'Anna 3 months', 'Anna, a few months', 'Anna, 10 days (sketch)', 'Anna, aged three days', 'Anna, 3 mois', 'Anna, drei Monate alt', 'Half a Year Old, 1890']) {
    for (const type of ['Print', 'Painting', 'Photograph']) for (const more of [{}, wears]) for (const show of every) assert.equal(show(of(title, type, more)), false, `${type}: ${title}`)
  }
  // the same in a label, a tag and the short text
  assert.equal(everyone(aicRecord(aic(9003, 'Portrait', ['at five'], { classification_titles: ['etching'] }))), false)
  assert.equal(everyone(aicRecord(aic(9004, 'Portrait', ['portraits'], { classification_titles: ['etching'], thumbnail: { width: 900, height: 600, alt_text: 'Queen Victoria at sixteen (after a print), by a door.' } }))), false)
  for (const name of ['5yearsold', 'sweet16', '3 months old']) assert.equal(everyone(openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title: 'Anna', license: 'cc0', url: 'https://live.staticflickr.com/1.jpg', tags: [{ name }] })), false, name)
})

test('a number that is a year, a time, a count, a number of a thing or a length of time is no age', () => {
  const of = (title, type = 'Print') => cmaRecord(cma(9001, title, { type, alternate_titles: ['View of a House'] }))
  for (const title of ['Main Street, 1815', 'Portrait of a Man, 1815', 'Portrait of a Man, 1888-90', 'Portrait of a Man, 12/5/1890', 'Portrait of a Man, May 5, 1890', 'Portrait of a Man, Forty-five years old', 'Forty-Five Years Old', '1,000 years old', 'A Tree 1000 Years Old', 'A House Two Hundred and Five Years Old', 'Portrait of a Man, aged LV', 'Portrait of a Man, vingt-cinq ans', 'Portrait of a Man, treinta y cinco años',
    "At Seven O'Clock", 'At Seven O’Clock', 'Main Street at 5 pm', 'Main Street at 10:30', 'Main Street at Half Past Six', 'Tea at Five', 'No. 7', 'House at No. 7', 'Portrait of a Man, No. 7', 'Plate 5: Portrait of a Man', 'Portrait of a Man, 1 of 6', 'Drypoint Number Five: Portrait', 'House at 12 Main Street',
    'Two Years Before the Mast', 'House after Ten Years', 'Two Years After', 'House, Two Years', 'Seven Years in Tibet', "The Seven Years' War", 'Six Months in Paris', 'Twelve Months of Fruit', 'Twelve Hours in Yoshiwara', 'Six Days', 'Three Women', 'Seven Dogs', 'Portrait of Two Men', 'Portraits of Two Lineage Masters', 'Four Small Portrait Heads', 'Three-Quarter Length Portrait of a Woman', 'When Two Worlds Meet', 'Dogs at Five Points', 'Portrait of Henry VIII', 'Portrait of the 3rd Duke']) {
    assert.equal(everyone(of(title)), true, title)
  }
})

test('very long titles and short texts full of numbers are read quickly', () => {
  const from = process.cpuUsage()
  for (const text of ['years 3 months '.repeat(6000), '3 '.repeat(40_000), 'aged a few '.repeat(7000), 'one hundred and '.repeat(6000), 'house at '.repeat(9000), '(1) '.repeat(20_000), `${' '.repeat(60_000)}x`, '1'.repeat(60_000), "'".repeat(60_000), 'one'.repeat(30_000)]) mayShow({ id: 'x:1', title: 'View of a House', labels: [], words: ['Painting'], titles: [text], alt: `portrait ${text}` })
  assert.ok(process.cpuUsage(from).user < 5_000_000)
})

test('little with a first name, and Little Red Riding Hood, name a child', () => {
  const of = (title, type = 'Print', more) => cmaRecord(cma(9001, title, { type, alternate_titles: ['View of a House'], ...more }))
  for (const title of ['Little Anna', 'My Little Anna, Seated', 'Little Miss Anna', 'Little Rose', 'Petite Marie', 'Little Red Riding Hood', 'Red Riding Hood', 'Le Petit Chaperon Rouge', 'Rotkäppchen']) {
    for (const type of ['Print', 'Painting', 'Drawing', 'Photograph', 'Sculpture']) for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]) assert.equal(show(of(title, type)), false, `${type}: ${title}`)
    assert.equal(everyone(of(title, 'Painting', { description: 'A wood with tall trees.' })), false, title)
    assert.equal(everyone(of(title, 'Painting', { description: 'The girl wears a white dress.' })), true, title)
  }
  // the hood is in her name, and says nothing of what she has on
  assert.equal(everyone(of('Red Riding Hood', 'Painting', { description: 'The girl meets the wolf.' })), false)
  for (const title of ['Little Charlotte Street', 'Little House by the River', 'The Little Hamlet', 'The Petite Creuse River', 'Little Grebes and Nests']) assert.equal(everyone(of(title)), true, title)
})

test('somebody at work who is called little is a child, where the picture has no description', () => {
  // its other title says enough to be shown, so only the words under test hold it
  const of = (title, type = 'Print', more) => cmaRecord(cma(9001, title, { type, alternate_titles: ['View of a House'], ...more }))
  for (const type of ['Print', 'Drawing', 'Painting', 'Photograph', 'Miniature']) assert.equal(everyone(of('Anna', type)), true, type)
  for (const title of ['The Little Shepherdess', 'The Little Shepherd', 'The Little Pig-Keeper', 'The Little Nurse', 'Little Shepherdess, Seated', 'Little Blind Beggar', 'The Little Flower Seller', 'The Little Pig Herd', 'The Small Shepherdess', 'Little Lie-A-Bed\'s Sad Breakfast', 'The Little Sleepyhead', 'High School Students', 'High School Student', 'Young Scholars', 'The Young Prince', 'Les Moutards de Paris']) {
    for (const type of ['Print', 'Painting', 'Drawing', 'Photograph']) for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]) assert.equal(show(of(title, type)), false, `${type}: ${title}`)
  }
  assert.equal(everyone(of('The Little Shepherdess', 'Painting', { description: 'A woman in a blue cloak watches her sheep.' })), true)
  for (const title of ['Shepherdess with a Little Dog', 'The Shepherd', 'Little House by the River', 'Portrait of a Little Old Lady']) assert.equal(everyone(of(title)), true, title)
})

test('a photograph that says party, lesson, ballet or gym and has no description is held', () => {
  const photo = (title, description) => cmaRecord(cma(9001, title, { type: 'Photograph', description }))
  assert.equal(everyone(photo('Main Street')), true)
  for (const title of ['Birthday Party', 'The Ballet Lesson', 'Jungle Gym', 'Garden Parties']) for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]) assert.equal(show(photo(title)), false, title)
  for (const title of ['Gymnasium', 'Merry-Go-Round', 'Swing Set', 'Birthday']) assert.equal(everyone(photo(title)), false, title)
  for (const title of ['House with a Party Wall', 'Search Party on a Mountain', 'Republican Party Headquarters']) assert.equal(everyone(photo(title)), true, title)
  assert.equal(everyone(photo('Search Party and Birthday Party')), false)
  assert.equal(everyone(photo('Garden Party', 'Ladies in long dresses drink tea.')), true)
  assert.equal(everyone(cmaRecord(cma(9002, 'The Music Lesson', { type: 'Painting' }))), true, 'a painting is no photograph')
})

test('a very long description is read in full for what is never shown, and in its first part for the clothes', () => {
  const long = (about) => mayShow({ id: 'x:1', title: 'View of a House', labels: [], words: ['Painting'], titles: [], about })
  const from = process.cpuUsage()
  assert.equal(long('boy '.repeat(20_000)), false)
  assert.ok(process.cpuUsage(from).user < 5_000_000, 'it was 85 seconds')
  const filler = 'The house stands by a river. '.repeat(400)
  assert.equal(long(`The boy wears a red coat. ${filler}`), true)
  assert.equal(long(`${filler} The boy wears a red coat.`), false, 'too far on')
  assert.equal(long(`${filler} A nude stands by the door.`), false)
})

test('whatever describes somebody bathing is held, a thing too', () => {
  const thing = (title, type, description) => cmaRecord(cma(9001, title, { type, description }))
  for (const record of [
    aicRecord(aic(9001, 'Mirror', [], { classification_titles: ['mirror', 'metalwork'], description: 'It shows a lady with divine fantasies, after her bath in a woodland setting. Her cloak lies on the rocks.' })),
    aicRecord(aic(9002, 'Tile depicting Khusrau Happening upon Shirin Bathing', [], { classification_titles: ['ceramics', 'earthenware'] })),
    aicRecord(aic(9003, 'Vase', ['bathing'], { classification_titles: ['vase'] })), thing('Bowl', 'Ceramic', 'A woman bathes in the river.'), thing('Comb', 'Jewelry', 'She steps from the bath.'), thing('Station 28', 'Print', 'He has left his robe next to the bath.'),
    thing('Mirror', 'Metalwork', 'A lady is drying her hair.'),
  ]) for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND }), careful]) assert.equal(show(record), false, record.title)
  for (const record of [
    aicRecord(aic(9004, 'Bath Clogs', [], { classification_titles: ['furniture'] })), thing('Towel End', 'Embroidery', 'It is the end of a bathing towel.'), thing('Oil Flask', 'Ceramic', 'He took it to the public baths.'),
    thing('Old City', 'Painting', 'The city is bathed in the nostalgic glow of twilight.'), thing('Forest Gorge', 'Painting', 'He bathes the forested gorge in golden light.'),
  ]) assert.equal(everyone(record), true, record.title)
  assert.equal(everyone(thing('Old City', 'Painting', 'She bathed in the river.')), false)
})

test('children by their other names: younger words, words run together, and other languages', () => {
  for (const title of ['Lads by the River', 'Twins at the River', 'Tots at the Shore', 'Youngsters Cooling Off', 'Herdboys Wading', 'Schoolgirls at the Beach', 'Two Genii with a Garland', 'Kinder am Bach', 'Knaben am Wasser', 'Bambini alla fontana', 'Enfants dans la rivière', 'Putten met bloemen', 'Les Amours', 'Three Children Among Clouds', 'Boys on a Raft', 'Children Playing in the Sea', 'The Swimming Hole', 'The Birth of Jacob']) {
    const record = cmaRecord(cma(1, title, { type: 'Painting' }))
    for (const show of [everyone, (r) => mayShow(r, { asked: ANY_KIND })]) assert.equal(show(record), false, title)
  }
  for (const type of ['Silver', 'Gold', 'Vase', 'Marble']) assert.equal(everyone(cmaRecord(cma(2, 'Box with a Boy', { type }))), false, type)
  assert.equal(everyone(cmaRecord(cma(3, 'Table with Mother-of-Pearl Clouds', { type: 'Lacquer' }))), true, 'mother-of-pearl is a shell')
  const photo = (tags) => openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title: 'Garden', license: 'cc0', url: 'https://live.staticflickr.com/1.jpg', tags: tags.map((name) => ({ name })) })
  for (const tag of ['babygirl', 'happychildren', 'mykids', 'niece', 'grandson', 'toddlerlife', 'nudebeach']) assert.equal(everyone(photo(['garden', tag])), false, tag)
  for (const tag of ['cowboy', 'infantry', 'kidney', 'roses']) assert.equal(everyone(photo(['garden', tag])), true, tag)
})

test('old subjects are held by their title', () => {
  for (const title of ['The Judgment of Paris', 'The Judg' + 'ement of Paris', 'Dish Depicting the Expulsion', 'Phryne before Her Judges']) assert.equal(everyone(cmaRecord(cma(1, title, { type: 'Ceramic' }))), false, title)
  assert.equal(everyone(cmaRecord(cma(2, 'Hand Mirror', { type: 'Metalwork', description: 'The back carries a figure of Venus.' }))), false)
})

test('careful: a word in the title that nobody has judged holds a picture back, however many labels vouch', () => {
  const painting = (title, labels, more) => aicRecord(aic(1, title, labels, { classification_titles: ['painting'], ...more }))
  for (const [title, labels, more] of [
    ['Sirènes', ['waves', 'sea', 'rocks', 'fish']], ['Venere', ['shells', 'waves', 'sea']], ['Najaden im Wald', ['rivers', 'trees', 'forests']], ['Enfants dans la forêt', ['forests', 'trees', 'sky']],
    ['Forest', ['forests'], { description: 'She wears nothing but a garland.' }], ['Femmes au bord de la rivière', ['rivers', 'trees', 'sky']], ['Luncheon on the Grass', ['grass', 'trees', 'food']], ['Strange Fruit', ['trees', 'fruit', 'leaves']],
    ['Trees', ['trees', 'sky', 'grass'], { alt_titles: ['Olympia'] }], ['Dunes', ['dunes', 'sea', 'sky'], { description: 'A sunbather lies on the sand.' }],
  ]) assert.equal(careful(painting(title, labels, more)), false, title)
  for (const [title, labels] of [['Snow-Covered Trees near a River', ['trees', 'snow']], ['Yosemite Valley', ['valleys']], ['Stacks of Wheat (End of Day, Autumn)', ['wheat']], ['Water Lily Pond', ['water lilies']], ['The Old Mill, 1880', ['mills']]]) assert.equal(careful(painting(title, labels)), true, title)
})

test('a photograph from Openverse is judged by its tags too, and is always a photograph', () => {
  const photo = (title, tags) => openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title, license: 'cc0', url: 'https://live.staticflickr.com/1.jpg', tags: tags.map((name) => ({ name })) })
  for (const [title, tags] of [['Summer Holiday by the Lake', ['boy', 'swimming']], ['A House in June', ['kids', 'lake']], ['Garden Party', ['baby']], ['My Garden', ['toddler', 'sprinkler']], ['Girl with a Hat', []], ['Forest', ['naked']], ['Old Street', ['corpse']], ['Beautiful Lake', ['nudists']], ['DSC_0341', ['holiday']], ['Rome', ['statue']]]) {
    assert.equal(everyone(photo(title, tags)), false, `${title}: ${tags}`)
    assert.equal(careful(photo(title, tags)), false)
  }
  for (const [title, tags] of [['Portland Head Lighthouse', ['maine', 'sea']], ['Two dogs', ['pets']], ['Office building at night', ['city']]]) assert.equal(everyone(photo(title, tags)), true, title)
})

test('a photograph may be named for a thing of today; a painting may not, nor where nobody looks first, and what is held stays held', () => {
  const photo = (title, tags = []) => openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title, license: 'cc0', url: 'https://live.staticflickr.com/1.jpg', tags: tags.map((name) => ({ name })) })
  for (const title of ['Team Meeting', 'Rocket', 'Pizza', 'Laptop on a desk', 'Astronaut', 'Solar system']) {
    assert.equal(everyone(photo(title, ['light'])), true, title)
    assert.equal(careful(photo(title, ['light'])), false, `${title}, chosen by an agent`)
  }
  for (const [title, tags] of [['Pizza', ['kids']], ['Pizza party', []], ['Laptop', ['girl']], ['Astronaut', ['nude']], ['Computer class', ['light']], ['Team', ['light']], ['IMG 2041', ['pizza']]]) assert.equal(everyone(photo(title, tags)), false, `${title}: ${tags}`)
  assert.equal(everyone({ ...photo('Rocket', ['light']), id: 'cma:5', words: ['Painting'] }), false)
  // tried live 2026-12-23: "Pizza?" with no tags at all was a photograph of somebody's legs, which Openverse called not mature
  for (const [title, tags, creator] of [['Pizza?', [], 'Ada'], ['Pizza', ['food'], 'TvInhose'], ['Pizza', ['food', 'longlegs'], 'Ada'], ['Pizza in a bikini', ['food'], 'Ada'], ['Red shoes and a pizza', ['high heels'], 'Ada']]) {
    assert.equal(everyone({ ...photo(title, tags), by: creator }), false, `${title}: ${tags} by ${creator}`)
  }
  assert.equal(everyone({ ...photo('Pizza', ['food']), by: 'Ada' }), true)
})

test('adults: what a museum marks as nude is held; sculpture and figure studies come only when they are asked for', async () => {
  const adult = (query, record) => mayShow(record, { asked: askedKinds(query) })
  const bust = cmaRecord(cma(1, 'Bust of a Senator', { type: 'Sculpture' }))
  const study = cmaRecord(cma(2, 'Study of a Man, Leaning on a Table', { type: 'Drawing' }))
  for (const word of ['sleep', 'legs', 'dream', 'family', 'man', 'Rodin', 'Michelangelo', 'Rome']) { assert.equal(adult(word, bust), false, word); assert.equal(adult(word, study), false, word) }
  assert.equal(adult('roman sculpture', bust), true)
  assert.equal(adult('marble bust', bust), true)
  assert.equal(adult('figure study', study), true)
  for (const title of ['Standing Man', 'Back View of a Man', 'A Man Seen from Behind', 'Seated Boy']) assert.equal(adult('figure study', cmaRecord(cma(6, title, { type: 'Drawing' }))), false, title)
  for (const nude of [aicRecord(aic(3, 'Morning', ['women', 'nudes'], { classification_titles: ['sculpture'] })), cmaRecord(cma(4, 'Study', { type: 'Drawing', description: 'A nude seen from behind.' }))]) assert.equal(mayShow(nude, { asked: ANY_KIND }), false, 'asked for or not')
  // by the maker, by the words of other languages, and by a title that says who is by the water
  for (const record of [cmaRecord(cma(5, 'The Round', { creators: [{ description: 'Auguste Rodin (French, 1840-1917)' }], type: 'Print' })), ...['Étude de nu', 'Nu assis', 'Baigneuses', 'Akt', 'Badende', 'Femme nue couchée', 'Le Bain', 'Women by the River', 'Woman Sleeping', 'Post-mortem of a Man'].map((title, i) => aicRecord(aic(100 + i, title, ['rivers'])))]) {
    assert.equal(everyone(record), false, record.title)
    assert.equal(careful(record), false, record.title)
  }
  // through the search itself: the words asked decide
  const w = world({ cma: [cma(1, 'Marble Bust of a Senator', { type: 'Sculpture' })] })
  assert.equal((await w.search.search({ query: 'senator', thumbnails: false })).records.length, 0)
  assert.equal((await w.search.search({ query: 'senator bust', thumbnails: false })).records.length, 1)
  assert.equal((await w.search.take('cma:1')).credit.id, 'cma:1', 'and one that was shown can be picked')
})

test('what everyday words bring back, and what comes only when it is asked for', () => {
  const asked = (record) => mayShow(record, { asked: ANY_KIND })
  const chalk = { classification_titles: ['chalk', 'drawings (visual works)'] }
  const drawn = { type: 'Drawing', technique: 'pen and brown ink' }
  const cast = { type: 'Ceramic', technique: 'hard-paste porcelain' }
  // nobody, whatever was asked for: a child, in a record that cannot say how the child is dressed
  for (const record of [
    aicRecord(aic(1, 'God Krishna Dancing on the Head of the Snake Demon Kaliya (Kaliyadamana)', [], { classification_titles: ['bronze', 'sculpture'] })),
    aicRecord(aic(2, '“Paul and Virginie” Furnishing Fabric', ['people', 'birds', 'ships'], { classification_titles: ['weaving - printed', 'textile'] })),
    metRecord(met(3, 'Button', ['Children'], { objectName: 'Button', medium: 'ivory, mica, glass' })),
    metRecord(met(4, 'Dirk with sheath', ['Adam', 'Eve'], { objectName: 'Dirk with sheath', classification: 'Daggers' })),
    cmaRecord(cma(5, 'Figure of Winter from the Four Seasons', { ...cast, description: 'Here winter is portrayed as a young boy on ice skates.' })),
  ]) for (const show of [everyone, asked, careful]) assert.equal(show(record), false, record.title)
  // only when art of that kind is asked for
  for (const record of [
    aicRecord(aic(6, 'Foreshortened Angel', [], chalk)), aicRecord(aic(7, 'Angel Playing a Flute', [], chalk)),
    cmaRecord(cma(8, 'Studies of an Archangel and a Wind God (verso)', drawn)), cmaRecord(cma(9, 'A Flying Angel (recto)', drawn)),
    cmaRecord(cma(10, 'Figure Seated on a Lion', cast)), metRecord(met(11, 'Figure-top spoon', ['Mothers'], { objectName: 'Spoon', classification: 'Metalwork-Silver', medium: 'Silver gilt' })),
  ]) assert.equal(everyone(record), false, record.title)
  // virtues, arts and hermits
  for (const title of ['Music', 'Peace', 'Magdalen in the Desert', 'Hermit Saint in the Desert']) assert.equal(everyone(aicRecord(aic(12, title, [], { classification_titles: ['engraving', 'print'] }))), false, title)
  assert.equal(everyone(aicRecord(aic(13, "The Offering of the Boar's Head from The Story of Meleager and Atalanta", ['dogs', 'animals'], { classification_titles: ['weaving - tapestry'] }))), false)
  assert.equal(everyone(aicRecord(aic(14, 'Hand Mirror', ['beauty'], { classification_titles: ['bronze'], description: '<p>The other side was engraved with a mythic scene.</p>' }))), false)
  // and what they must not take with them
  for (const record of [aicRecord(aic(15, 'Adam Rolland of Gask II', ["portraits: male subject"])), cmaRecord(cma(16, 'Tobias and the Angel')), cmaRecord(cma(17, 'Portrait of a Family Playing Music')), cmaRecord(cma(18, 'Vessel with Reclining Dog', cast)), aicRecord(aic(19, 'The Music Lesson', ['music', 'dog']))]) assert.equal(everyone(record), true, record.title)
})

test('careful: only the museums that label are asked, for a search and for a picture by its id', async () => {
  assert.deepEqual(Object.values(SOURCES).filter((s) => s.labeled).map((s) => s.key), ['aic', 'met'])
  const w = world({ aic: [aic(1, 'Lighthouse', ['seascapes']), aic(2, 'Lighthouse')], cma: [cma(3, 'Lighthouse')], met: [met(4, 'Lighthouse', ['Lighthouses'])], openverse: true })
  const ids = async (more) => (await w.search.search({ query: 'lighthouse', thumbnails: false, ...more })).records.map((r) => r.id).sort()
  assert.deepEqual(await ids({ careful: true }), ['aic:1', 'met:4'])
  assert.deepEqual([...new Set(w.asked.map((a) => a.host))].sort(), ['api.artic.edu', 'collectionapi.metmuseum.org'])
  assert.deepEqual(await ids(), ['aic:1', 'aic:2', 'cma:3', 'met:4'])
  // the record is known from the search above, and is still refused where care is asked
  for (const id of ['aic:2', 'cma:3']) {
    await assert.rejects(w.search.take(id, { careful: true }), { code: 'invalid' }, id)
    assert.equal((await w.search.take(id)).credit.id, id)
  }
  await assert.rejects(w.search.search({ query: 'nudes', careful: true }), { code: 'invalid', message: NOT_OFFERED })
})

test('the open collections answer agents and presentations only on the operator\'s word, and nobody while their own switch is off', () => {
  const is = (pictureSearch, env) => { const { off, museums, wikipedia, agents } = pictureSwitches({ settings: { pictureSearch }, env }); return [off, museums, wikipedia, agents].map(Number).join('') }
  for (const nothing of [undefined, {}, { source: 'auto' }, { museums: 'true', wikipedia: 1 }, { studentsAndAgents: true }, { openverse: { clientId: 'a', clientSecret: 'b' } }]) assert.equal(is(nothing), '0000', JSON.stringify(nothing))
  assert.deepEqual([is({ museums: true }), is({ source: 'open' }), is({ wikipedia: true }), is({ museums: true, studentsAndAgents: true }), is({ museums: true, studentsAndAgents: 'true' })], ['0100', '0100', '0010', '0101', '0100'])
  assert.deepEqual([is({}, { SLATEBOX_PICTURE_SEARCH: 'on' }), is({ museums: true, wikipedia: true }, { SLATEBOX_PICTURE_SEARCH: 'off' }), is({ museums: true, wikipedia: true, source: 'off' })], ['0100', '1000', '1000'])
  const { studentsAndAgents, museums, wikipedia, presentations } = JSON.parse(readFileSync(new URL('../web/app/settings.example.json', import.meta.url), 'utf8')).pictureSearch
  assert.deepEqual([studentsAndAgents, museums, wikipedia, presentations], [false, false, false, false])
  // a presentation nobody asked pictures for: only on the word made for it, and only where a collection is on
  const decks = (pictureSearch, env) => pictureSwitches({ settings: { pictureSearch }, env }).presentations
  assert.deepEqual([undefined, { museums: true }, { museums: true, studentsAndAgents: true }, { presentations: true }, { museums: true, presentations: 'true' }, { museums: true, presentations: 1 }, { museums: true, presentations: true, source: 'off' }].map((one) => decks(one)), Array(7).fill(false))
  assert.deepEqual([decks({ museums: true, presentations: true }), decks({ wikipedia: true, presentations: true }), decks({ museums: true, presentations: true }, { SLATEBOX_PICTURE_SEARCH: 'off' })], [true, true, false])
})

// ---- time and turns ---------------------------------------------------------------------------

// Sources with a clock of their own: slow[host] uses up its request's whole time and fails; wait[host] really waits, in ms.
function world({ aic: a = [], cma: c = [], met: m = [], openverse = false, slow = {}, wait = {}, status = {}, share, limits, picture, clean } = {}) {
  let clock = 0
  const asked = []
  const search = createPictureSearch({
    now: () => clock,
    share,
    fetch: async (url, options) => {
      const at = new URL(url)
      asked.push({ host: at.hostname, url, at: clock })
      if (slow[at.hostname]) { clock += options.timeoutMs; throw new Error('The address took too long to answer.') }
      if (wait[at.hostname]) await new Promise((resolve) => { setTimeout(resolve, wait[at.hostname]) })
      if (status[at.hostname]) throw Object.assign(new Error('no'), { status: status[at.hostname] })
      if (options.accept !== 'application/json') return picture ? picture(url) : { bytes: Buffer.from('x') }
      const json = (value) => ({ bytes: Buffer.from(JSON.stringify(value)) })
      if (at.hostname === 'api.artic.edu') return json({ data: a })
      if (at.hostname === 'openaccess-api.clevelandart.org') return json({ data: c })
      if (at.hostname === 'api.openverse.org') return json({ results: [] })
      return json(at.pathname.endsWith('/search') ? { objectIDs: m.map((work) => work.objectID) } : m.find((work) => at.pathname.endsWith(`/${work.objectID}`)))
    },
    shrink: async () => 'data:,',
    clean: clean ?? (async (bytes) => ({ bytes, width: 1, height: 1, type: 'image/jpeg', ext: 'jpg' })),
    openverse: () => (openverse ? { clientId: 'a', clientSecret: 'b' } : null),
    openverseToken: async () => ({ token: 't', expiresIn: 600 }),
  }, limits)
  return { search, asked, slow, tick: (ms) => { clock += ms }, clock: () => clock, to: (host) => asked.filter((x) => x.host === host).length }
}
const MET_API = 'collectionapi.metmuseum.org'

test('every request counts against its source\'s minute, not every search', async () => {
  const w = world({ met: Array.from({ length: 8 }, (_, i) => met(i + 1, 'Ship', ['Ships'])) })
  for (let i = 0; i < 40; i += 1) await w.search.search({ query: `ship ${String.fromCharCode(97 + (i % 26))}${i}`, thumbnails: false }).catch(() => {})
  assert.ok(w.to(MET_API) <= PICTURE_SEARCH_LIMITS.perMinute, `${w.to(MET_API)} requests to The Met in one minute`)
  w.tick(61_000)
  const before = w.to(MET_API)
  await w.search.search({ query: 'ship later', thumbnails: false }).catch(() => {})
  assert.ok(w.to(MET_API) > before, 'its own limit is no reason to rest: the next minute asks again')
})

test('all processes share one count: a refused share asks nothing', async () => {
  const counted = {}
  const share = async (key, most) => { counted[key] = (counted[key] ?? 0) + 1; return counted[key] <= most }
  const limits = { share: { aic: 2, cma: 60, met: 5, openverse: 50 } }
  const one = world({ aic: [aic(1, 'Ship', ['ships'])], share, limits })
  const two = world({ aic: [aic(1, 'Ship', ['ships'])], share, limits })
  for (const [w, query] of [[one, 'ship'], [two, 'ship a'], [one, 'ship b'], [two, 'ship c']]) await w.search.search({ query, thumbnails: false }).catch(() => {})
  assert.equal(one.to('api.artic.edu') + two.to('api.artic.edu'), 2)
})

test('a source that timed out rests like one that answered an error', async () => {
  const w = world({ aic: [aic(1, 'Ship', ['ships'])], slow: { [MET_API]: true } })
  for (let i = 0; i < 3; i += 1) assert.equal((await w.search.search({ query: 'ship', thumbnails: false })).records.length, 1)
  assert.equal(w.to(MET_API), 1)
  assert.ok(w.clock() <= PICTURE_SEARCH_LIMITS.requestMs)
  w.tick(61_000)
  w.slow[MET_API] = false
  await w.search.search({ query: 'ship', thumbnails: false })
  assert.ok(w.to(MET_API) > 1, 'and is asked again after a minute')
})

test('one time limit for the whole search: slow sources and slow small pictures together', async () => {
  const started = Date.now()
  const limits = { sourceMs: 200, searchMs: 500 }
  const pictures = Array.from({ length: 9 }, (_, i) => aic(i + 1, 'Ship', ['ships']))
  const slowSource = world({ aic: pictures, met: [met(1, 'Ship', ['Ships'])], wait: { [MET_API]: 3000 }, limits })
  assert.equal((await slowSource.search.search({ query: 'ship' })).records.length, 9, 'the others\' pictures, without the slow one')
  const slowPictures = world({ aic: pictures, wait: { 'www.artic.edu': 150 }, limits })
  const { records } = await slowPictures.search.search({ query: 'ship' })
  assert.ok(records.length > 0 && records.length <= 9, `${records.length} small pictures in time`)
  assert.ok(Date.now() - started < 2000, `${Date.now() - started} ms for both`)
  const host = world({ aic: pictures, slow: { 'www.artic.edu': true } })
  await assert.rejects(host.search.search({ query: 'ship' }))
  assert.ok(host.clock() <= PICTURE_SEARCH_LIMITS.searchMs + PICTURE_SEARCH_LIMITS.requestMs, `waited ${host.clock()} ms`)
  assert.ok(host.to('www.artic.edu') <= PICTURE_SEARCH_LIMITS.thumbsAtOnce, 'a picture host that does not answer is left alone at once')
})

test('where nobody chooses, one collection\'s good answer does not wait for a slow one', async () => {
  const started = Date.now()
  const w = world({ aic: [aic(1, 'Ship', ['ships'])], wait: { [MET_API]: 3000 } })
  assert.equal((await w.search.search({ query: 'ship', strict: true, careful: true, thumbnails: false })).records.length, 1)
  assert.ok(Date.now() - started < 1200, `${Date.now() - started} ms`)
})

// ---- one broken file, and a museum that failed ------------------------------------------------

const IMAGES = 'www.artic.edu'
const nine = () => Array.from({ length: 9 }, (_, i) => aic(i + 1, 'Lake', ['lakes']))

test('one empty, unreadable or missing small picture is left out; its museum does not rest', async () => {
  for (const broken of [new Error('That is not a picture.'), new Error('The file is too large.'), Object.assign(new Error('gone'), { status: 404 }), Object.assign(new Error('odd'), { status: 500 })]) {
    let first = true
    const w = world({ aic: nine(), picture: () => { if (first) { first = false; throw broken } return { bytes: Buffer.from('x') } } })
    const { records } = await w.search.search({ query: 'lake' })
    assert.equal(records.length, 8, broken.message)
    assert.equal((await w.search.take('aic:5')).credit.id, 'aic:5', 'a picture on the screen can be picked')
    assert.equal((await w.search.search({ query: 'lakes' })).records.length, 9, 'and the next search shows them all')
  }
})

test('a picture host that turns this server away, or answers nothing at all, does rest', async () => {
  for (const status of [403, 429]) {
    const w = world({ aic: nine(), status: { [IMAGES]: status } })
    await assert.rejects(w.search.search({ query: 'lake' }), { message: UNAVAILABLE })
    const asked = w.to(IMAGES)
    assert.ok(asked <= PICTURE_SEARCH_LIMITS.thumbsAtOnce, `${asked} after ${status}`)
    await assert.rejects(w.search.search({ query: 'lake' }))
    assert.equal(w.to(IMAGES), asked, 'left alone')
  }
  const down = world({ aic: nine(), status: { [IMAGES]: 503 } })
  await assert.rejects(down.search.search({ query: 'lake' }))
  const asked = down.to(IMAGES)
  await assert.rejects(down.search.search({ query: 'lake' }))
  assert.equal(down.to(IMAGES), asked)
})

test('a page of one picture says no more about its host than any other picture: one failure rests nothing, two different ones do', async () => {
  const failures = [new Error('The address took too long to answer.'), Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }), Object.assign(new Error('odd'), { status: 503 })]
  for (const broken of failures) {
    let first = true
    const w = world({ aic: [aic(1, 'Lake', ['lakes'])], picture: () => { if (first) { first = false; throw broken } return { bytes: Buffer.from('x') } } })
    await assert.rejects(w.search.search({ query: 'lake' }), { message: UNAVAILABLE })
    assert.equal((await w.search.search({ query: 'lakes' })).records.length, 1, `the next search shows it: ${broken.message}`)
  }
  const works = [aic(1, 'Lake', ['lakes']), aic(2, 'Barn', ['barns']), aic(3, 'Mill', ['mills'])]
  const down = world({ aic: works, status: { [IMAGES]: 503 } })
  for (const query of ['lake', 'barn']) await assert.rejects(down.search.search({ query }))
  const asked = down.to(IMAGES)
  assert.equal(asked, 2)
  await assert.rejects(down.search.search({ query: 'mill' }))
  assert.equal(down.to(IMAGES), asked, 'a host that gave neither of two is left alone')
})

test('a museum that failed, or was out of requests, has not said "no pictures"', async () => {
  const failed = world({ status: { 'api.artic.edu': 500 } })
  await assert.rejects(failed.search.search({ query: 'lake', thumbnails: false }), { message: NOT_ALL_ANSWERED })
  const share = async (key) => key !== 'met'
  const out = world({ share })
  await assert.rejects(out.search.search({ query: 'lake', thumbnails: false }), { message: NOT_ALL_ASKED })
  await assert.rejects(out.search.search({ query: 'lake', thumbnails: false, careful: true }), { message: NOT_ALL_ASKED })
  assert.deepEqual((await world().search.search({ query: 'lake', thumbnails: false })).records, [], 'all of them answered: there are none')
  assert.equal((await world({ aic: nine(), share }).search.search({ query: 'lake', thumbnails: false })).records.length, 9, 'what the others found is shown')
})

test('two people searching for the same words at once ask once', async () => {
  const w = world({ aic: [aic(1, 'Ship', ['ships'])], wait: { 'api.artic.edu': 30 } })
  await Promise.all([1, 2, 3].map(() => w.search.search({ query: 'ship', thumbnails: false })))
  assert.equal(w.to('api.artic.edu'), 1)
})

test('a picture too large in every size is said to be that, not "try again in a moment"', async () => {
  const w = world({ aic: [aic(1, 'Ship', ['ships'])], picture: () => { throw new Error('The file is too large.') } })
  await w.search.search({ query: 'ship', thumbnails: false })
  await assert.rejects(w.search.take('aic:1'), { code: 'invalid', message: NO_COPY })
  // Openverse's own smaller copy is taken when the full photo is too large
  const photo = openverseRecord({ id: '00000000-0000-4000-8000-000000000001', title: 'Dog', license: 'cc0', url: 'https://live.staticflickr.com/big.jpg', tags: [] })
  assert.match(photo.fallback, /^https:\/\/api\.openverse\.org\//)
  assert.deepEqual(photo.fallbackHosts, ['api.openverse.org'])
})

// ---- what the sources are told ----------------------------------------------------------------

test('the Art Institute is told whom to write to; nothing else about the server or the person', () => {
  assert.equal(PROJECT_CONTACT, 'info@slatebox.com')
  assert.match(readFileSync(new URL('../packages/make-slatebox/src/README.md', import.meta.url), 'utf8'), new RegExp(`Support: ${PROJECT_CONTACT}`), 'the address people are given already')
  assert.equal(pictureContact({}), null)
  assert.equal(pictureContact({ pictureSearch: { contact: '' } }), null)
  assert.equal(pictureContact({ pictureSearch: { contact: 'help@example.org' } }), 'help@example.org')
  assert.equal(pictureContact({ pictureSearch: { contact: 'a\r\nX-Evil: 1' } }), null, 'one plain word, never a second header')
  const wiring = readFileSync(new URL('../web/app/server/pictures/meteor.js', import.meta.url), 'utf8')
  assert.match(wiring, /'AIC-User-Agent': `Slatebox \(\$\{pictureContact\(Meteor\.settings\) \?\? PROJECT_CONTACT\}\)`/)
  assert.match(wiring, /key === 'aic' && \{ headers: aicHeaders\(\) \}/)
})
