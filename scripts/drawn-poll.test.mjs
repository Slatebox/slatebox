// A drawn poll is called a drawing (a teacher's "live poll" on TEST, 2026-12-30: "Built your live poll with four large tap-to-vote cards").
// The agent is told so; this holds the one sentence code adds to its reply, and that code changes nothing else, whoever's words they are.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pollAsked, withDrawnPoll } from '../web/app/imports/api/common/drawn-poll.mjs'
import languageOf from '../web/app/imports/api/common/tongue.mjs'

const DRAWN = { en: /This is a drawing, so nobody can answer on it\./, de: /Das ist eine Zeichnung, darauf kann niemand antworten\./, es: /Esto es un dibujo: nadie puede responder en él\./, fr: /Ceci est un dessin : personne ne peut y répondre\./, pt: /Isto é um desenho: ninguém pode responder nele\./ }
const ASKS = {
  en: ['Ask my class 1/2 + 1/3 as a poll they answer on their phones', 'Make a live poll for my class', 'Draw a class poll: what is 1/2 + 1/3, with four answers', 'Quiz my class on photosynthesis', 'Let my class vote on the trip', 'Poll: pizza or tacos?', 'Create a poll', 'run a quick vote with the team', 'Make a poll: which map is best?', 'Make a poll on which plan is best for my class', 'Create a poll about our website'],
  de: ['Mach eine Umfrage für meine Klasse', 'Mach mal eine Umfrage', 'Erstelle eine Abstimmung über das Ausflugsziel', 'Klassenumfrage zum Ausflug erstellen', 'Lass die Klasse abstimmen'],
  es: ['Haz una encuesta en vivo para mi clase', 'Crea una votación para mis alumnos', 'Encuesta: ¿pizza o tacos?'],
  fr: ['Crée un sondage pour ma classe', 'Sondage : pizza ou tacos ? Pour ma classe'],
  pt: ['Faça uma enquete para minha turma', 'Crie uma votação para os alunos'],
}

test('a poll people answer, asked for in this request: the reply ends with what it is and where the real one is, in their language', () => {
  for (const [language, asks] of Object.entries(ASKS)) for (const ask of asks) {
    const told = withDrawnPoll('The answers are the mistakes students make most.', { ask, rooms: true })
    assert.ok(told.startsWith('The answers are the mistakes students make most. '), ask)
    assert.match(told, DRAWN[language], ask)
    assert.match(told, /Let people join by phone.*Ask the room:/, ask)
  }
  assert.equal(withDrawnPoll('', { ask: ASKS.en[1] }), 'This is a drawing, so nobody can answer on it.', 'where nobody can join by phone, no road that is not there')
  assert.match(withDrawnPoll('', { ask: ASKS.en[1], rooms: true, guest: true }), /make a free account, then write “Let people join by phone” here\.$/)
})

test('it is not said twice', () => {
  const ask = ASKS.en[1]
  for (const said of ['This is a drawing of a poll: to ask them for real, write “Ask the room:” and your question.', 'This poll is only drawn. For a real one, write “Let people join by phone”.']) assert.equal(withDrawnPoll(said, { ask, rooms: true }), said)
  assert.equal(withDrawnPoll('This is a drawing of a poll with four answers.', { ask, rooms: true }), 'This is a drawing of a poll with four answers. To ask people for real, write “Let people join by phone” here, then “Ask the room:” and your question.')
  for (const own of ['A drawn poll with four answers.', 'Notes can’t collect votes, so this shows the question only.', 'I drew the poll only as a picture.']) assert.equal(withDrawnPoll(own, { ask }), own)
  assert.equal(withDrawnPoll('What a day', { ask }), 'What a day. This is a drawing, so nobody can answer on it.')
  assert.match(withDrawnPoll('The mascot is as a picture on the left.', { ask }), DRAWN.en)
  assert.equal(withDrawnPoll('Das ist nur gezeichnet, abstimmen kann hier niemand.', { ask: ASKS.de[0] }), 'Das ist nur gezeichnet, abstimmen kann hier niemand.')
})

test('any other request: not a word is added or changed', () => {
  for (const [ask, said] of [
    ['Mach einen Projektplan für den Umzug', 'Ich habe noch keine Zahlen von dir, schick mir das Budget.'], ['Haz un plan de mudanza', 'Aún nadie tiene la tarea de llamar al casero, así que la dejé aparte.'], ['Plan our workshop', 'Live voting comes right after the demos, while they are fresh.'], ['Explain our site', 'Click a card to change its words.'],
    ['Tidy this board', 'The vote now comes before the break.'], ['Summarize our campaign', '12 people signed up in May, so I put that first.'], ['Summarize our outreach', 'Nobody has answered the second email yet, so it stands at the top.'], ['Prépare la réunion', 'Personne n’a encore répondu à l’invitation, donc je l’ai mise en premier.'],
    ['Draw our online shop', 'Customers can pay at the end, so the cart stands last.'], ['Write our class rules', 'Students can answer without raising a hand in pairs, as you said.'],
  ]) assert.equal(withDrawnPoll(said, { ask, rooms: true }), said, ask)
  for (const ask of ['I have a quiz on Thursday about cells, make me a study sheet', 'We have a survey of 40 customers, group what they said', 'Start the quiz at 9 and lunch at 12, put that in the plan', 'We will hold voting on March 3, plan the week before it', 'Create a lesson plan: warm up, quiz, discussion', 'Create a lesson with a quiz at the end', 'Add the survey to the marketing plan', 'Move the poll above the photo',
    'Make the poll blue', 'Do we need the survey step?', 'Give the survey box a red edge', 'Create an org chart for the voting committee', 'Put the quiz before the break', 'Set up a retro with a timer', 'Draw how to run a survey in five steps', 'Wir haben eine Umfrage gemacht, ordne die Antworten', 'Hemos hecho una encuesta, ordena las respuestas', 'On a fait un sondage, classe les réponses',
    'Make a comparison of survey tools', 'Make a table of polls by state', 'Crea un mapa de votaciones por estado', 'Need a plan for getting survey answers', 'Mind map of the survey results', 'Ablaufdiagramm einer Abstimmung', 'Add a card: create the survey', 'Add a sticky "Run a quick poll"', 'Make a flyer for our class poll', 'Timeline of the vote for women', 'Printable poll for my class', '', null,
    'Create a schedule for the student vote', 'Make a certificate for the class quiz winner', 'Create a script for a live quiz show', 'Mach ein Plakat für die Abstimmung', 'Fais un résumé du sondage', 'Crie um gráfico da enquete', 'Haz un cartel para la votación', 'Draw a bar graph of our class poll', 'Make a paper quiz for my students', 'Make a bigger poll', 'I need a vote on the budget by Friday, make the agenda'])
    assert.equal(pollAsked(ask), false, String(ask))
})

test('in a language it does not write, it says nothing', () => {
  for (const ask of ['Crea un quiz per la mia classe', 'Crea un sondaggio per la classe', 'Maak een quiz voor de klas']) assert.equal(withDrawnPoll('Ecco.', { ask, rooms: true }), 'Ecco.', ask)
  assert.equal(languageOf('Create a quiz: der, die oder das?'), 'en')
  assert.equal(languageOf('Make a poll for my class: ¿qué es una casa para los niños?'), 'en')
})

// Through the conversation, on the real runner ---------------------------------------------------------------------------
const { renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { createCanvasConversation, sessionPrincipal } = await import('../web/app/server/exec/conversation.mjs')
const { EXEC_LIMITS } = await import('../web/app/server/exec/limits.mjs')
const { keptReply, ON_THE_SLATE } = await import('../web/app/imports/api/common/chat-words.mjs')

test('keeping a drawn poll uses the language of the explanation across room and guest settings', () => {
  for (const [lang, [ask]] of Object.entries(ASKS)) {
    for (const [rooms, guest] of [[false, false], [true, false], [true, true]]) {
      const tell = withDrawnPoll('', { ask, rooms, guest })
      assert.match(tell, DRAWN[lang])
      assert.equal(keptReply({ tell }), `${tell} ${ON_THE_SLATE[lang]}`, lang)
    }
  }
})

test('an unknown poll request is left alone, while an unmarked drawing still gets a closing line', () => {
  const ask = 'Maak een quiz voor de klas'
  const tell = '42 × 80 cm.'
  assert.equal(languageOf(ask), null)
  assert.equal(withDrawnPoll(tell, { ask, rooms: true }), tell)
  assert.equal(keptReply({ tell }), `${tell} ${ON_THE_SLATE.en}`)
})
const { makeExecWorld } = await import('./exec-test-world.mjs')
const draw = (texts) => `return await slatebox.slates.applyOperations({shareId:"demo", expectedRevision:0, plan:{message:"Drew it", operations:[${texts.map((text) => `{kind:"add_nodes", count:1, shape:"rectangle", text:${JSON.stringify(text)}}`).join(',')}]}})`
function talk(t, answers) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000, killGraceMs: 2000 } })
  t.after(() => world.close())
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const seen = { calls: 0 }
  const model = async () => { seen.calls += 1; const next = answers.shift(); return next.text ? next : { toolCall: { name: 'exec', arguments: { intent: 'Draw', code: draw(next.notes), tell: next.tell } } } }
  return { seen, ask: (message, { history = [], startTalk = null, guest } = {}) => {
    const board = structuredClone(world.slate('demo'))
    if (startTalk) Object.assign(board, { nodes: [], options: { ...board.options, startTalk } })
    return conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board, message, history, id: 'A'.repeat(17), useAI: true, model, guest })
  } }
}
const HISTORY = [{ message: 'Make a live poll for my class', summary: 'Drew it' }], words = (preview) => preview.canvas.nodes.map((node) => node.options.text)

test('the drawing is the agent’s own, drawn once, with its notes as they are; only the reply says more', async (t) => {
  const notes = ['What is 1/2 + 1/3?', '5/6', '2/5', 'Vote here by Friday'], s = talk(t, [{ notes, tell: 'The answers are common mistakes.' }])
  const preview = await s.ask('Make a class poll and write "Vote here by Friday" at the top')
  assert.equal(s.seen.calls, 1)
  assert.deepEqual(words(preview), notes)
  assert.equal(preview.tell, 'The answers are common mistakes. This is a drawing, so nobody can answer on it.')
  assert.match(keptReply(preview), /nobody can answer on it\. It’s on your slate now\.$/)
})

test('a later request in the same talk, and an answer in words, stay as they are', async (t) => {
  const s = talk(t, [{ notes: ['Pay', 'Customers can pay by card'], tell: 'Customers can pay at the end.' }, { text: 'Nobody has answered the landlord yet, by your note.' }])
  const preview = await s.ask('Make a flowchart of our clinic', { history: HISTORY })
  assert.deepEqual([words(preview), preview.tell], [['Pay', 'Customers can pay by card'], 'Customers can pay at the end.'])
  assert.equal((await s.ask('What is still open for the move?', { history: HISTORY })).reply, 'Nobody has answered the landlord yet, by your note.')
})

const TALK = { brief: 'Mach eine Umfrage für meine Klasse', state: 'built', drawBrief: 'Draw a question with four answers', v: 1 }
test('a first drawing goes by what they asked for in the talk', async (t) => {
  const s = talk(t, [{ notes: ['Frage'], tell: '' }])
  assert.match((await s.ask('Draw a question with four answers', { startTalk: TALK })).tell, DRAWN.de)
  // the poll was discarded, the slate is empty again, and they want something else
  assert.equal((await talk(t, [{ notes: ['Desk'], tell: 'The desk comes first.' }]).ask('Make a flowchart of our clinic', { startTalk: TALK })).tell, 'The desk comes first.')
})

test('the way to the real poll is in the instructions only where people can join by phone', async () => {
  const { roomsHere } = await import('../web/app/imports/api/common/rooms/flag.mjs')
  assert.equal(roomsHere(), false)
  const { default: prompts } = await import('../web/app/server/ai-control/prompts/exec.mjs'), body = JSON.stringify(prompts)
  assert.match(body, /\{\{#rooms\}\} For a poll, quiz or vote, say there too how to ask people for real: write .{1,3}Let people join by phone/)
})

test('what the sentence tells them to write is what the chat takes, and a guest is told of the account', async (t) => {
  const { matchSharePresent } = await import('../web/app/imports/api/common/chat-intents/share-present.mjs')
  assert.equal(matchSharePresent('Let people join by phone', { rooms: true })?.intent, 'rooms.open')
  assert.equal(matchSharePresent('Ask the room: pizza or tacos?', { rooms: true })?.intent, 'rooms.ask')
  const was = process.env.SLATEBOX_ROOMS
  process.env.SLATEBOX_ROOMS = '1'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_ROOMS; else process.env.SLATEBOX_ROOMS = was })
  const s = talk(t, [1, 2, 3].map(() => ({ notes: ['Lunch?'], tell: '' })))
  assert.match((await s.ask('Make a live poll for my class')).tell, /then “Ask the room:” and your question\.$/)
  assert.match((await s.ask('Make a live poll for my class', { guest: async () => true })).tell, /make a free account/)
  assert.match((await s.ask('Make a live poll for my class', { guest: async () => { throw new Error('no database') } })).tell, /This is a drawing/, 'the drawing comes all the same')
})
