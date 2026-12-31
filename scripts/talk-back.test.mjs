// The back and forth while a change waits (2026-12-27): what a whole message answers, what the agent says of its own change, and
// what the talk remembers of it. What is drawn on the slate meanwhile: what-changed.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { PANE_WORDS, askedLast, bringsBack, eitherAnswer, stopsIt, typedAnswer } from '../web/app/imports/api/common/ask-pane.mjs'
import { canPlay, previewSaid, previewShownLine } from '../web/app/imports/api/common/conversation-preview.mjs'
import { isDone } from '../web/app/imports/api/common/talk-sent.mjs'
import { ON_THE_SLATE, chatUnavailableWords, keptReply, previewWaitWords, eitherWaitWords } from '../web/app/imports/api/common/chat-words.mjs'
import { TELL_MOST, tellOf, withTell } from '../web/app/server/exec/tell.mjs'
import { previewPlayRow, slateWith } from '../web/app/imports/ui/components/presentations/previewPlay.mjs'
import { publishedLook } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'

test('the confirmation follows a short reply, even with decomposed accents or an English weekday', () => {
  const replies = {
    en: ['To do', 'You can do this tomorrow.', 'We’re open Mon, Wed, Fri.', 'Mon, 9 am', '42 × 80 cm'],
    fr: ['Voici votre affiche.', 'J’ai préparé votre invitation.', 'J’ai placé votre logo en haut.'],
    es: ['He preparado tu invitación.', 'Agregué dos notas.', 'Aquí tienes tu mapa.', 'Tu invitación está lista.', 'He puesto la fecha debajo del título.', 'Esto es un dibujo.'],
    de: ['Ich habe deinen Flyer vorbereitet.', 'Hier ist dein Plan.', 'Ich habe zwei Notizen hinzugefügt.'],
    pt: ['Aqui está seu convite.', 'Criei o seu convite.', 'Adicionei duas notas.', 'Seu cartaz está pronto.', 'Mudei as cores.', 'O título está no centro.', 'Coloquei a data em cima.'],
  }
  for (const [language, phrases] of Object.entries(replies)) {
    for (const phrase of phrases) {
      const tell = phrase.normalize('NFD')
      const reply = keptReply({ tell })
      assert.ok(reply.endsWith(ON_THE_SLATE[language]), phrase)
      assert.ok(isDone({ reply }), phrase)
    }
  }
})
import { pageDeck } from '../web/app/imports/ui/components/presentations/designPlay.mjs'
import { canvasOfWrites } from '../web/app/server/exec/conversation.mjs'
import { chatPrompts } from '../web/app/server/methods/ai/exec-chat.mjs'

const waits = { waits: true, changed: true }

test('a yes, a no and "go back" in a person’s own words are the buttons', () => {
  for (const said of ['keep it', 'Yes, keep it.', 'Yeah, that’s it', 'use this one', 'Love it, keep it!', 'go with that', 'that’s perfect', 'ok keep it please']) assert.equal(typedAnswer(said, waits), 'keep', said)
  for (const said of ['no thanks', 'discard it', 'throw it away', 'Don’t keep it', 'leave it as it was']) assert.equal(typedAnswer(said, waits), 'discard', said)
  for (const said of ['undo', 'go back', 'Go back one step', 'the one before was better', 'no, go back to the one before', 'put it back how it was', 'the previous version please', 'I liked the last one better']) assert.equal(typedAnswer(said, waits), 'undo', said)
  assert.equal(typedAnswer('go back', { waits: true }), 'first', 'no step back is said, not asked of the agent')
})

test('accept, apply and save keep; decline, reject and never mind discard; anything longer is a change', () => {
  for (const said of ['accept', 'Accept it.', 'accept the changes', 'apply it', 'apply', 'save it', 'Yes, save it', 'ok apply the changes', 'keep the change', 'approve it']) assert.equal(typedAnswer(said, waits), 'keep', said)
  for (const said of ['decline', 'decline it', 'discard the changes', 'Discard changes', 'never mind', 'Nevermind.', 'reject it', 'forget it', 'cancel', 'no, cancel that', 'scrap it']) assert.equal(typedAnswer(said, waits), 'discard', said)
  for (const said of ['apply it to the other one too', 'save it as a PDF', 'accept the title but not the rest', 'cancel the second step', 'never mind the photo, make the title bigger', 'decline the invitation politely', 'forget the photo', 'save the date', 'drop the last step']) assert.equal(typedAnswer(said, waits), null, said)
  assert.equal(eitherAnswer('never mind'), 'stay', 'said to "Keep the newsletter first?": the other thing is not made after all')
})

test('a bare yes or no answers what Slatebox asked last; "keep it" and a word of praise still keep', () => {
  const asked = askedLast('It is the largest one now. I can make the title bigger too. Shall I?')
  assert.equal(asked, 'I can make the title bigger too. Shall I?')
  for (const said of ['yes', 'Yes please', 'sure', 'ok', 'do it', 'Go ahead!', 'yes, do that']) assert.equal(typedAnswer(said, { ...waits, asked }), 'offer', said)
  for (const said of ['no', 'no thanks', 'not now', 'never mind', 'Nevermind.', 'forget it', 'cancel', 'cancel that']) assert.equal(typedAnswer(said, { ...waits, asked }), 'declined', said)
  for (const said of ['keep it', 'yes, keep it', 'looks good', 'accept']) assert.equal(typedAnswer(said, { ...waits, asked }), 'keep', said)
  assert.equal(typedAnswer('discard it', { ...waits, asked }), 'discard')
  assert.equal(typedAnswer('yes', { ...waits, asked, removes: true }), 'keep', 'asked whether to remove: that is the question')
  for (const said of ['The title is bigger now.', '', undefined, 'Shall we keep it?', 'Is it bigger? Yes, twice.', 'The steps stand in a row. Does that work better?']) assert.equal(askedLast(said), '', String(said))
  assert.ok(askedLast(`${'a long sentence about it '.repeat(60)}. Shall I?`).length <= 400)
})

test('a change, a question or half a yes is never taken for a button', () => {
  for (const said of ['bigger heading', 'no, the second step only', 'why did you move that?', 'keep the title but move the rest', 'yes but make it blue', 'go back to the blue one with the map', 'use it for the title', 'put it back on the left', 'ok', 'the last one is too small', 'it was better before the title moved']) assert.equal(typedAnswer(said, waits), null, said)
  assert.equal(typedAnswer('keep it', {}), null, 'nothing waits')
})

test('a plain no throws nothing away: what would be right is asked', () => {
  for (const said of ['no', 'Nope.', 'not like that', 'I don’t like it']) assert.equal(typedAnswer(said, waits), 'no', said)
  assert.match(PANE_WORDS.whatInstead, /\?/)
  assert.equal(typedAnswer('no', { waits: true, removes: true }), 'discard', 'asked whether to remove: a no')
  assert.equal(eitherAnswer('no'), 'discard')
  assert.equal(eitherAnswer('go back'), null)
})

test('the agent says what it changed and why, in the same call; machine words and empty ones never come through', () => {
  const tool = { name: 'exec', parameters: { type: 'object', properties: { intent: {}, code: {} }, required: ['intent', 'code'] } }
  assert.deepEqual(Object.keys(withTell(tool).parameters.properties), ['intent', 'code', 'tell'])
  assert.deepEqual(withTell(tool).parameters.required, ['intent', 'code'], 'an answer without it still counts')
  assert.equal(tool.parameters.properties.tell, undefined)
  const good = 'I put the five steps in two rows, so each one can be read from the back of a room.'
  assert.equal(tellOf(good), good)
  assert.equal(tellOf(`Sure! **${good}** Let me know if you want more.`), good)
  assert.equal(tellOf('I moved the notes to x: 400. The heading is larger now'), 'The heading is larger now.')
  assert.equal(tellOf('Warming has reached about 1.2 degrees, so that comes first.'), 'Warming has reached about 1.2 degrees, so that comes first.')
  assert.equal(tellOf('I called applyOperations with 12 operations.'), '')
  // (TEST, 2026-12-31: there was nothing to keep or discard, the drawing had landed)
  assert.equal(tellOf('I\u2019ve drawn the five parts, and the order flow underneath \u2014 you can keep or discard the preview.'), 'I\u2019ve drawn the five parts, and the order flow underneath.')
  assert.equal(tellOf('The steps run left to right. You can keep or discard it.'), 'The steps run left to right.')
  assert.equal(tellOf('Two bins say what you can keep and what goes to the shredder.'), 'Two bins say what you can keep and what goes to the shredder.')
  assert.equal(tellOf('The table shows what you can keep or discard after a year.'), 'The table shows what you can keep or discard after a year.')
  assert.equal(tellOf('Your changes have been saved.'), '')
  // the person's own subject may hold those words
  const theater = 'The program for the theater evening now starts with the welcome.'
  assert.equal(tellOf(theater, 'make a program for our theater evening'), theater)
  assert.equal(tellOf('Each function of the kidney has its own note.', 'the functions of the kidney'), 'Each function of the kidney has its own note.')
  assert.equal(tellOf('My program places the notes. The title leads now.', 'a poster for the bake sale'), 'The title leads now.')
  for (const none of [null, 7, {}, '', '   ', '{"a":1}']) assert.equal(tellOf(none), '')
  assert.ok(tellOf(`${'A plain sentence about it. '.repeat(40)}`).length <= TELL_MOST)
})

test('only the offer to keep or discard the preview goes; a sentence of the answer that has these words stays', () => {
  const goes = ['I’ve drawn the five parts — you can keep or discard the preview.',
    'The flow is on your slate, so you can keep or discard it.',
    'Please review the preview.',
    'I drew it, and you can now keep it or discard it.',
    'Here are five steps; please keep or discard the preview. It’s on your slate now.',
    'You can now either keep or discard the changes!',
    'You can accept or discard the preview below.',
    'You can review the preview and keep it.',
    'The steps run left to right. You can keep or discard it.',
    'you can keep or discard the preview. It’s on your slate now.']
  const left = ['I’ve drawn the five parts.', 'The flow is on your slate.', '', 'I drew it.', 'Here are five steps. It’s on your slate now.', '', '', '', 'The steps run left to right.', 'It’s on your slate now.']
  assert.deepEqual(goes.map((one) => tellOf(one)), left)
  const stays = ['You can keep receipts for seven years, then discard them.',
    'You can keep the top row and discard the rest.',
    'Please review the two amounts marked red before you keep the preview.',
    'I could not read the third page, so please review the totals in the preview.',
    'The order is now by date, and you can keep or discard the preview, but the amounts are my guess.',
    'I made two versions, so you can keep the short one and discard the long one.',
    'Please review the dates in the preview: May 3 is a Sunday.',
    'You may keep leftovers for three days, then discard them.',
    'The rule is simple: please keep signed copies and discard drafts.',
    'I split the steps, and you can review each owner in the preview.',
    'Two bins say what you can keep and what goes to the shredder.',
    'The table shows what you can keep or discard after a year.',
    'You can keep cooked rice for a day or discard it.']
  for (const one of stays) assert.equal(tellOf(one), one)
  // blanks come together first: 50,000 line breaks held the server for seconds
  const began = performance.now()
  assert.equal(tellOf('A' + '\n'.repeat(50000) + 'b'), 'A b.')
  assert.ok(performance.now() - began < 500)
})

test('the card and the talk say it; after Keep the talk still knows', () => {
  const draft = { canvas: { nodes: [], changed: [{ options: { id: 'a' } }] }, revised: true, what: ['5 notes move.'], tell: 'I put the steps in two rows, so each one can be read.' }
  assert.equal(previewShownLine(draft), 'I put the steps in two rows, so each one can be read. Keep it, or tell me what to change.')
  assert.equal(previewShownLine({ ...draft, tell: '' }), 'Here it is with that change. Keep it, or tell me what to change.')
  assert.match(previewSaid(draft), /I put the steps in two rows/)
  assert.equal(keptReply(draft), 'Done. 5 notes move. I put the steps in two rows, so each one can be read.')
  assert.equal(keptReply({ ...draft, what: [] }), 'I put the steps in two rows, so each one can be read. It’s on your slate now.')
})

test('what is said once a drawing is on the slate ends in the language it began in, and still counts as done', () => {
  const landed = (tell) => keptReply({ canvas: { nodes: [{ options: {} }] }, tell })
  assert.equal(landed('Der Ablauf hat fünf Schritte, und die Kasse steht am Ende.'), 'Der Ablauf hat fünf Schritte, und die Kasse steht am Ende. Es steht jetzt auf deinem Slate.')
  assert.equal(landed('El menú para la semana, con las compras por día.'), 'El menú para la semana, con las compras por día. Ya está en tu slate.')
  assert.match(landed('The wardrobe is 2.36 m high and fits under the ceiling.'), /ceiling\. It’s on your slate now\.$/)
  for (const [language, end] of Object.entries(ON_THE_SLATE)) assert.ok(isDone({ reply: `A. ${end}` }), language)
  // nothing said by the agent: how much was drawn, in the language of the notes
  const notes = { labels: ['Die Bestellung kommt an', 'Prüfen und packen', 'Mit der Post versenden', 'Der Kunde bekommt die Ware', 'Ist alles da?', 'Eine Nachfrage'], links: 5 }
  assert.equal(keptReply(notes), '6 Notizen gezeichnet, mit 5 Verbindungen.')
  assert.equal(keptReply({ labels: ['The order', 'Check and pack', 'Ship', 'Call', 'Done', 'Bill'], links: 1 }), 'Drew 6 notes, with 1 connection.')
})

test('a question in the request is answered in words, first, with the number', () => {
  const told = withTell({ parameters: { type: 'object', properties: {}, required: [] } }).parameters.properties.tell.description
  assert.match(told, /When they asked a question \(how much, how many, which one, does it fit\), answer it first, with the number/)
  assert.match(told, /Always give it with a new drawing/)
})

test('the agent is given the whole of the talk that is sent, not its last two turns', () => {
  const history = ['the audience is ten years old', 'two', 'three', 'four'].map((message) => ({ message, reply: 'x'.repeat(5000) }))
  const turns = chatPrompts({ board: { nodes: [] }, shareId: 's', message: 'shorter', history })
  assert.equal(turns[0].content, 'the audience is ten years old')
  assert.deepEqual(turns.filter(({ role }) => role === 'assistant').map(({ content }) => content.length), [600, 600, 4000, 4000])
})

test('what is said while something is made, or did not come out, is a person’s', () => {
  const all = [0, 9000, 26000, 51000].flatMap((ms) => [previewWaitWords(ms), eitherWaitWords(ms)])
    .concat([{}, { reason: 'placeholder' }, { reason: 'no_change' }, { reason: 'failed', message: 'No note is called Budget.' }].map((error) => chatUnavailableWords(error)))
  for (const words of all) assert.doesNotMatch(words, /Slatebox's agent|[Pp]review|drafting|Slatebox (?:found|couldn)/, words)
})

const note = (id, x, y, more = {}, links = []) => ({ options: { id, text: `Point ${id}`, xPos: x, yPos: y, width: 220, height: 90, fontSize: 20, backgroundColor: '#ffffff', ...more }, relationships: { associations: links } })
const deck = () => ({ options: { name: 'Warming' }, nodes: ['a', 'b', 'c', 'd', 'e'].map((id, i, all) => note(id, i * 300, 0, {}, all[i + 1] ? [{ id: `l${id}`, childId: all[i + 1] }] : [])) })
const plan = (operations, report = {}) => [{ n: 1, method: 'slates.applyOperations', input: { shareId: 's' }, body: { operations, report } }]
const move = (ids, changes) => ({ kind: 'update_nodes', target: { ids }, changes })

test('a change to a presentation can be played before it is kept: the slate as it would be, step by step', () => {
  const slate = deck(), canvas = canvasOfWrites(slate, plan([move(['d', 'e'], { y: 700 }), move(['a'], { text: 'It is getting warmer' }), { kind: 'delete_nodes', target: { ids: ['c'] } }]), 's')
  const after = slateWith(JSON.stringify(slate), canvas)
  assert.deepEqual(after.nodes.map(({ options }) => [options.id, options.yPos, options.text]), [['a', 0, 'It is getting warmer'], ['b', 0, 'Point b'], ['d', 700, 'Point d'], ['e', 700, 'Point e']])
  assert.deepEqual(after.nodes.flatMap(({ relationships }) => relationships.associations.map(({ childId }) => childId)), ['b', 'e'], 'no line leads to a note that went')
  assert.equal(slate.nodes.length, 5, 'the slate itself is not touched')
  const kept = { name: 'Warming', viewpoints: [{ nodeIds: ['a'], narrative: 'First', duration: 4000 }, { nodeIds: ['d', 'e'], narrative: 'Then', duration: 4000 }] }
  const row = previewPlayRow({ slateJSON: JSON.stringify(slate), canvas, kept })
  const look = publishedLook(row)
  assert.deepEqual(look.deck.steps.map(({ narrative }) => narrative), ['First', 'Then'], 'their own steps, not others')
  assert.ok(look.deck.steps[1].box.y >= 600, 'the camera goes to where the notes would stand')
  assert.equal(row.stepWords, true, 'and what they say is read over the stage')
  // a step they put in 3D, from an angle of their own, is played so
  const lift = { move: 'rise', set: true, turn: 25 }, risen = previewPlayRow({ slateJSON: JSON.stringify(slate), canvas, kept: { ...kept, viewpoints: [kept.viewpoints[0], { ...kept.viewpoints[1], lift }] } })
  assert.deepEqual(publishedLook(risen).deck.steps.map((step) => step.lift?.turn ?? null), [null, 25])
})

test('with no presentation kept yet its steps are made by rule, and slides go page by page', () => {
  const made = previewPlayRow({ slateJSON: JSON.stringify({ options: {}, nodes: [] }), canvas: { nodes: deck().nodes, links: [] }, name: 'Warming' })
  assert.ok(publishedLook(made).deck.steps.length >= 2)
  assert.equal(made.stepWords, undefined, 'nobody wrote these')
  const slides = [0, 1, 2].flatMap((i) => [note(`p${i}`, i * 1700, 0, { page: { size: 'wide' }, width: 1600, height: 900, text: '' }), note(`h${i}`, i * 1700 + 100, 100, { pageId: `p${i}` })])
  const row = previewPlayRow({ slateJSON: JSON.stringify({ options: {}, nodes: [] }), canvas: { nodes: slides, links: [] } })
  assert.ok(publishedLook(row))
  assert.deepEqual(pageDeck(row).steps.map(({ nodeIds }) => nodeIds), [['p0', 'h0'], ['p1', 'h1'], ['p2', 'h2']])
  assert.equal(previewPlayRow({ slateJSON: JSON.stringify({ nodes: [] }), canvas: { nodes: [], links: [] } }), null)
})

test('Play stands where there is a presentation, and nowhere else', () => {
  const canvas = canvasOfWrites(deck(), plan([move(['b'], { y: 300 })]), 's')
  assert.equal(canPlay({ canvas }), false, 'a slate nobody presents')
  assert.equal(canPlay({ canvas, presented: true }), true)
  assert.equal(canPlay({ canvas, present: { brief: 'bees' } }), true)
  assert.equal(canPlay({ canvas: { nodes: [], unseen: 500 }, presented: true }), false)
  assert.equal(canPlay({ canvas: { workshop: {} }, presented: true }), false)
  assert.equal(canPlay({ canvas: null, presented: true }), false)
  assert.equal(typedAnswer('play it', { waits: true, plays: true }), 'play')
  assert.equal(typedAnswer('play it', { waits: true }), null)
  assert.equal(typedAnswer('play some music under it', { waits: true, plays: true }), null)
})

test('words that stop a change, and words that bring back what was discarded, are those words alone', () => {
  for (const said of ['stop', 'Stop it.', 'never mind', 'cancel', 'Cancel that please', 'forget it', 'no, stop']) assert.equal(stopsIt(said), true, said)
  for (const said of ['stop the title from moving', 'never mind the photo', 'cancel the second step', 'forget the map', 'no']) assert.equal(stopsIt(said), false, said)
  for (const said of ['bring it back', 'Bring that back, please.', 'oh wait, bring it back', 'put it back', 'I want it back']) assert.equal(bringsBack(said), true, said)
  for (const said of ['undo', 'undo that', 'go back']) assert.deepEqual([bringsBack(said, true), bringsBack(said)], [true, false], `${said}: right after Discard only`)
  for (const said of ['bring the title back to blue', 'draw a boomerang that comes back', 'put it back on the left']) assert.equal(bringsBack(said, true), false, said)
})
