// Today's free amount is used up, or the agent gives no answer: what goes on the slate is only a board somebody plainly asked for, with their columns (or a task board's three,
// in their language) and not one card. For everything else the slate stays as it is, and nothing says otherwise.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/asked-board.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStartInterview } from '../web/app/server/start/interview-core.mjs'
import { createTalkBuild } from '../web/app/server/start/talk-build.mjs'
import { EMPTY_BOARD, emptyBoard, stillEmpty } from '../web/app/server/start/asked-board.mjs'
import { componentPlacing, firstBoardInstead } from '../web/app/imports/api/common/component-add.mjs'
import { START_TALK_WORDS, refusedWords } from '../web/app/imports/api/common/start-interview.mjs'
import { guestUsedUpWords } from '../web/app/server/metering/allowance.mjs'
import { refusalFor, requestLanguage } from '../web/app/imports/api/common/used-up-words.mjs'

// [language, what they asked, the columns of the board it is, null: no board]
const REQUESTS = [
  ['de', 'Plane den Umzug unseres Teams von Jira zu Linear', null],
  ['de', 'Zeichne, wie eine Bestellung bei uns vom Kunden bis zur Auslieferung läuft', null],
  ['de', 'Erstelle ein Kanban-Board für den Umzug unseres Büros', ['Zu erledigen', 'In Arbeit', 'Erledigt']],
  ['de', 'Erstelle ein Board mit den Spalten Ideen, Geplant und Fertig', ['Ideen', 'Geplant', 'Fertig']],
  ['es', 'Haz un plan de lanzamiento para nuestra aplicación', null],
  ['es', 'Dibuja cómo llega un pedido desde la tienda hasta el cliente', null],
  ['es', 'Crea un tablero kanban para la mudanza de la oficina', ['Por hacer', 'En curso', 'Hecho']],
  ['es', 'Crea un tablero con las columnas Ideas, Ahora y Después', ['Ideas', 'Ahora', 'Después']],
  ['fr', 'Fais un plan de lancement pour notre application', null],
  ['fr', 'Dessine le parcours d’une commande jusqu’au client', null],
  ['fr', 'Crée un tableau kanban pour le déménagement du bureau', ['À faire', 'En cours', 'Terminé']],
  ['fr', 'Crée un tableau kanban avec les colonnes Idées, En cours et Fini', ['Idées', 'En cours', 'Fini']],
  ['pt', 'Faça um plano de lançamento para o nosso aplicativo', null],
  ['pt', 'Desenhe como um pedido chega da loja até o cliente', null],
  ['pt', 'Crie um quadro kanban para a mudança do escritório', ['A fazer', 'Em andamento', 'Concluído']],
  ['pt', 'Crie um quadro kanban com as colunas Ideias, Agora e Depois', ['Ideias', 'Agora', 'Depois']],
  ['en', 'Track our sales pipeline', null],
  ['en', 'Make a flyer for our bakery opening', null],
  ['en', 'Set up a smart task board for the opening day', ['To do', 'Doing', 'Done']],
  ['en', 'Make a board with the columns Ideas, Now and Later', ['Ideas', 'Now', 'Later']],
]
const TASKS = new Set(['Zu erledigen', 'In Arbeit', 'Erledigt', 'Por hacer', 'En curso', 'Hecho', 'À faire', 'En cours', 'Terminé', 'A fazer', 'Em andamento', 'Concluído', 'To do', 'Doing', 'Done'])
const WHO = [['a guest', { guest: true, code: 'guest' }], ['a member', { guest: false, code: 'ai-today' }]]
const refused = (code, feature) => Object.assign(new Error('used up'), { error: code, code, reason: guestUsedUpWords(feature) })

/** What a refusal at a talk's message, or at Build it, puts on the slate. */
async function asks(words, { guest, code }, at) {
  const put = [], other = []
  const loadUser = async (userId) => ({ _id: userId, isAnonymous: guest })
  const never = async () => assert.fail('no agent is asked')
  const board = (workshop) => { put.push(workshop); return true }
  let failure = null
  if (at === 'message') {
    const talk = createStartInterview({
      loadUser, surfaceOff: async () => null, modelMissing: async () => false, lock: never, run: never, request: never,
      allowed: async () => { throw refused(code, 'start.interview') },
      talk: { canWrite: async () => true, built: async () => false, savePlan: async () => other.push('plan'), fallback: async () => other.push('job board'), emptyBoard: async (user, shareId, workshop) => board(workshop) },
    })
    failure = await talk.turn({ userId: 'gus' }, { shareId: 'talk1', message: words, history: [] }).catch((error) => error)
  } else {
    const plan = { title: 'Plan', boards: [{ kind: 'component', name: 'Launch', brief: 'Lanes To do, Doing, Done' }] }
    const { build } = createTalkBuild({
      loadUser, talkOf: async () => ({ v: 1, state: 'talk', plan, brief: words, summary: 'Write the weekly update. Set up a kanban board.' }), lock: async () => async () => {}, run: never, draft: never,
      allowed: async () => { throw refused(code, 'start.build') }, setTalk: async () => {}, addBoard: never, emptyBoard: async ({ workshop }) => board(workshop),
    })
    failure = await build({ userId: 'gus' }, { shareId: 'talk1' }).catch((error) => error)
  }
  assert.equal(failure?.code, code, words)
  assert.deepEqual(other, [], words)
  return { put, failure }
}

test('twenty requests in five languages, at a message and at Build it, a guest and a member: no card and no note they did not write', async () => {
  assert.equal(REQUESTS.length, 20)
  for (const [language, words, columns] of REQUESTS) for (const [name, who] of WHO) for (const at of ['message', 'build']) {
    const { put, failure } = await asks(words, who, at), where = `${name}, ${at}: ${words}`
    assert.equal(requestLanguage(words), language, where)
    assert.deepEqual(put.map((board) => board.lanes.map((lane) => lane.label)), columns ? [columns] : [], where)
    assert.equal(failure.details?.fallback, columns ? EMPTY_BOARD : undefined, where)
    for (const board of put) {
      assert.deepEqual(board.cards, [], where)
      // every word on it is theirs, or one of a task board's three columns in their language
      const theirs = words.toLocaleLowerCase()
      for (const label of board.lanes.map((lane) => lane.label)) assert.ok(theirs.includes(label.toLocaleLowerCase()) || TASKS.has(label), `${where}: ${label}`)
      for (const part of board.title.replace(/…$/, '').split(' · ')) assert.ok(theirs.includes(part.toLocaleLowerCase()), `${where}: ${part}`)
    }
  }
})

test('the same twenty when the agent gives no answer: a board only where they asked for one, empty; else a plan of their own words; nothing is counted', async () => {
  for (const [, words, columns] of REQUESTS) for (const [name, { guest }] of WHO) {
    const put = [], plans = []
    let free = 0
    const talk = createStartInterview({
      loadUser: async (userId) => ({ _id: userId, isAnonymous: guest }), profile: {}, connectedTools: async () => [], surfaceOff: async () => null, modelMissing: async () => false, allowed: async () => {},
      lock: async () => async () => {}, run: (userId, fn) => fn(), nothingMade: () => { free += 1 }, request: async () => ({ abort: true, shape: true }), text: () => 'x',
      talk: { canWrite: async () => true, built: async () => false, savePlan: async (user, shareId, { plan }) => plans.push(plan), emptyBoard: async (user, shareId, workshop) => { put.push(workshop); return true } },
    })
    const out = await talk.turn({ userId: 'gus' }, { shareId: 'talk1', message: words, history: [] }), where = `${name}: ${words}`
    assert.deepEqual(put.map((board) => [board.lanes.map((lane) => lane.label), board.cards]), columns ? [[columns, []]] : [], where)
    assert.equal(out.fallback, columns ? EMPTY_BOARD : undefined, where)
    // (a design the words name alone is planned with no agent asked)
    assert.ok(free === 1 || /flyer/.test(words), where)
    if (columns) assert.deepEqual(plans, [], where)
    else {
      assert.equal(plans.length, 1, where)
      assert.ok(plans[0].boards.every((board) => board.kind === 'slate' && board.brief.includes(words)), where)
    }
  }
})

test('what the guest reads says a board is there only when it is, and that it is empty, in their language', async () => {
  const board = { de: /Dein Board ist da.*noch ohne Karten/, es: /Tu tablero ya está aquí.*sin tarjetas/, fr: /Votre tableau est là.*sans cartes/, pt: /Seu quadro já está aqui.*sem cartões/, en: /Your board is here.*no cards yet/ }
  const goesOn = { de: /Danach macht Slatebox mit dem weiter/, es: /Después, Slatebox sigue/, fr: /Slatebox continue ensuite/, pt: /Depois, o Slatebox continua/, en: /Slatebox then goes on with what you asked/ }
  for (const [language, words, columns] of REQUESTS) for (const at of ['message', 'build']) {
    const { failure } = await asks(words, WHO[0][1], at)
    const said = refusalFor(refusedWords({ ...failure, reason: failure.reason, details: failure.details, goesOn: true }), words)
    assert.equal(board[language].test(said), Boolean(columns), said)
    assert.match(said, goesOn[language])
    if (language !== 'en') assert.doesNotMatch(said, /\b(?:board is here|You've used|Save your)\b/, said)
  }
  // a browser that keeps nothing is not told that it goes on
  assert.doesNotMatch(refusedWords({ reason: guestUsedUpWords('start.build') }), /goes on/)
  assert.equal(refusedWords({}), START_TALK_WORDS.outOfTurns)
})

test('the latest thing they name decides; columns nobody named are not made up; a failure is no reason for a board', async () => {
  assert.deepEqual(emptyBoard(['Set up a smart task board for the opening day', 'For three people']).cards, [])
  assert.equal(emptyBoard(['Set up a smart task board for the opening day', 'No, draw a mind map instead']), null)
  assert.equal(emptyBoard(['Set up a board for the move with columns for each room']), null)
  assert.equal(emptyBoard([]), null)
  const { put } = await asks('Set up a smart task board for the opening day', { guest: true, code: 'unavailable' }, 'message')
  assert.deepEqual(put, [])
})

test('once they go on, what is built takes the place of the empty board; one somebody has touched stays', () => {
  const empty = emptyBoard(['Set up a smart task board for the opening day']), slate = { nodes: [], options: { name: 'Opening day', startTalk: { v: 1, fallback: EMPTY_BOARD } } }
  const placed = componentPlacing(slate, empty)
  const on = { ...slate, creative: placed.set.creative, options: { ...slate.options, workshopOrigin: placed.origin } }
  assert.equal(stillEmpty(on), true)
  const built = { ...empty, title: 'Opening day', cards: [{ id: 'c1', label: 'Order the cake', laneId: empty.lanes[0].id }] }
  const made = firstBoardInstead(on, built)
  assert.deepEqual([made.boardId, made.origin, made.set.creative.revision, made.set.creative.model.workshop.cards.length], [placed.boardId, placed.origin, 1, 1])
  assert.equal(made.set['options.startTalk.fallback'], null, 'the one board is the build’s own now')
  assert.equal('options.startTalk.fallback' in placed.set, false)
  assert.equal(stillEmpty({ ...on, creative: made.set.creative }), false)
  assert.equal(stillEmpty({ ...on, creative: { ...on.creative, revision: 1 } }), false)
  assert.equal(stillEmpty({ ...on, options: { ...on.options, startTalk: { v: 1 } } }), false)
  assert.equal(stillEmpty(slate), false)
})
