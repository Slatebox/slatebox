// What kind of drawing somebody asks for decides who makes it (common/make/pair.mjs askedOf). Asked for a table or a mind map, they get
// the agent's drawing, whatever design it names; a finished page is for something to print. And whatever is asked for beside a page is
// named in the reply when it is not made with it. On TEST (2026-12-31) a table of four symphonies came as a concert poster.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { designContext, designWarning, pagesContext } from '../web/app/server/exec/design-draft.mjs'
import { readOwnFacts, ownOfDraft, turnBy } from '../web/app/server/own-facts.mjs'
import { pointsBy } from '../web/app/server/methods/presentationPoints.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { notMadeYet } from '../web/app/imports/api/common/chat-words.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'
import { askedNow, askedOf, besideOf } from '../web/app/imports/api/common/make/pair.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { spokenTo, langOf } from '../web/app/imports/api/common/design/lang.mjs'

process.env.SLATEBOX_DESIGN = '1'
const NOW = new Date('2026-12-31T12:00:00Z')

// only another kind of drawing: the agent's own stands
const DRAWINGS = [
  // English
  'Table of the four symphonies the orchestra plays: No. 3 in fall, No. 5 in winter, No. 6 in spring, No. 9 in summer', 'Same thing as a mind map', 'Make a mind map of our bake sale', 'Draw our org chart', 'a flow chart for how we answer a complaint',
  'Show our ticket sales as a chart: Friday 40, Saturday 90, Sunday 60', 'Put our three venues in a table: Hill Hall 80 seats, Rose Hall 120, the park 300', 'a table of the newsletters we sent this year', 'Timeline of the concert week, Monday to Saturday',
  'Make a checklist for the menu tasting on Friday', 'I need a task board for the poster campaign', 'Turn the flyer into a checklist', 'A list of who hands out the flyers', 'Can you make a map of the stalls at the plant sale?', 'We need a seating chart for the wedding, 8 tables of 10', 'please draw a diagram of how the choir is organized',
  // German
  'Tabelle der vier Sinfonien, die wir spielen: Nr. 3 im Herbst, Nr. 5 im Winter', 'Das Gleiche als Mindmap', 'Mach eine Mindmap zu unserem Sommerfest', 'Eine Checkliste für den Umzug am 3. Mai', 'Zeig das als Tabelle', 'Wir brauchen eine Aufgabenliste für das Hoffest', 'Zeichne ein Organigramm von unserem Verein', 'Zeitstrahl der Konzertwoche von Montag bis Samstag', 'Erstelle ein Diagramm mit den Verkäufen: Freitag 40, Samstag 90', 'Eine Gästeliste für die Hochzeit',
  // Spanish
  'Tabla de las cuatro sinfonías que tocamos: la 3 en otoño, la 5 en invierno', 'Lo mismo como mapa mental', 'Haz un mapa mental de la feria', 'Una lista de quién trae qué', 'Necesitamos un tablero con las tareas de la feria', 'Muestra las ventas como gráfico: viernes 40, sábado 90', 'Un diagrama de cómo se organiza el coro', 'Crea una línea de tiempo de la semana del concierto', 'Haz una tabla con los precios de los tres salones',
  // French
  'Tableau des quatre symphonies que nous jouons : la 3 en automne, la 5 en hiver', 'La même chose sous forme de carte mentale', 'Fais une liste de qui apporte quoi', 'Un diagramme de notre association', 'Crée un schéma du chœur', 'Une frise chronologique de la semaine du concert', 'Nous voulons un tableau des tâches pour la kermesse', 'Montre les ventes, vendredi 40, samedi 90, comme graphique',
  // Portuguese
  'Tabela das quatro sinfonias que tocamos: a 3 no outono, a 5 no inverno', 'O mesmo como mapa mental', 'Faça um mapa mental da feira', 'Uma lista de quem traz o quê', 'Precisamos de um quadro com as tarefas da festa', 'Crie um fluxograma para as inscrições', 'Uma linha do tempo da semana do concerto',
  // Italian
  'Tabella delle quattro sinfonie che suoniamo: la 3 in autunno, la 5 in inverno', 'Lo stesso come mappa mentale', 'Fai una mappa concettuale della festa', 'Una lista di chi porta cosa', 'Vorrei un diagramma del coro', 'Un elenco delle cose da fare per la sagra', 'Disegna una linea del tempo della settimana', 'Mostra le vendite come grafico: venerdì 40, sabato 90', 'Una tabella con i prezzi delle tre sale',
  'Mostre as vendas como gráfico: sexta 40, sábado 90', 'Uma tabela com os preços dos três salões', 'Compare our three venues in a table', 'Wir brauchen einen Sitzplan für die Hochzeit',
]
// something to print: a finished page is made, and nothing else is asked for
const PAGES = [
  'Make a flyer for our bake sale on May 8 at 12 Mill Street', 'a poster with the date and a list of the bands', 'A sign for the cake table: walnuts in the carrot cake', 'Turn this list into a poster', 'Make the timetable into a flyer', 'a flyer for our chess club and a board game night', 'A flyer for the fundraiser and a board meeting on Monday', 'a flyer for the garage sale: a sofa, a table and a lamp',
  'We need something to hang on the door for our bake sale: May 8, 10 am to 2 pm', 'Put our menu on a page for the tables: soup $6, pie $4', 'A poster that says "a list of heroes"', 'A flyer for the camp and a schedule: 9 am swimming, 10 am crafts', 'a menu board for the café: soup $6',
  'For Saturday we would love a flyer that says when the sale is', 'Ein Plakat für das Sommerfest am 5. Juni', 'Etwas zum Aushängen für unser Hoffest am 8. Mai', 'Mach aus der Liste einen Flyer für das Hoffest', 'Un volante para la feria del barrio, sábado 5 de junio', 'Algo para colgar en la puerta de la feria', 'Une affiche pour la kermesse du 5 juin', 'Quelque chose à accrocher sur la porte pour la kermesse', 'Um cartaz para a feira do dia 5 de junho', 'Una locandina per la sagra del 5 giugno',
]
// their words name neither: as before, the agent says
const NEITHER = ['soup night, Friday June 4, 6 pm, Hill Hall, $8', 'We collect canned food until November 20. Table by the main entrance of Oak School.', 'Now the same for the Lisbon office', 'Wren and Otis are getting married', 'Unser Hoffest ist am 8. Mai um 15 Uhr', 'La feria es el 5 de junio', '', null]
// a page and more: [their words, what the reply names, every one of it]
const BOTH = [
  ['Our café has soup $6, pie $4 and coffee $3. The pie contains almonds. Make a page for the tables and a checklist for the kitchen', 'Not made yet: a checklist for the kitchen. Ask for it after this.'],
  ['Plan our street party on June 12 at 3 pm in Oak Lane: a flyer for the neighbors, a timeline and a list of jobs. The burgers contain sesame', 'Not made yet: a timeline and a list of jobs. Ask for it after this.'],
  ['Show our bake sale on one side as a poster and on the other side as a board with the jobs: May 8, 12 Mill Street, everything contains nuts', 'Not made yet: a board with the jobs. Ask for it after this.'],
  ['Two things please, a sign for the cake table that says what is in them (carrot cake: walnuts, brownies: milk and egg) and a sign-up sheet for helpers', 'Not made yet: a sign-up sheet for helpers. Ask for it after this.'],
  ['Something for the notice board about the plant sale, Sunday May 16, 9 am, Lakeview Park, cash only, and a list of who brings what', 'Not made yet: a list of who brings what. Ask for it after this.'],
  ['Make a flyer for our bakery opening on Saturday, May 8 at 9 am, 12 Mill Street, call 612-555-0142. Everything contains nuts. And a board with the jobs until then', 'Not made yet: a board with the jobs until then. Ask for it after this.'],
  ['Draw a flyer and a task board for our bake sale on May 8 at 12 Mill Street, cakes $4 each, everything contains nuts', 'Not made yet: a task board for our bake sale on May 8 at 12 Mill Street. Ask for it after this.'],
  ['A poster for the summer concert in Riverside Park on Saturday, June 5 at 7 pm, tickets $12, and a plan of who does what until then', 'Not made yet: a plan of who does what until then. Ask for it after this.'],
  ['Make a menu for our cafe: tomato soup $6, quiche $9, apple pie $4. And a timetable for the staff: Ana mornings, Ben afternoons, Lea on weekends', 'Not made yet: a timetable for the staff: Ana mornings, Ben afternoons, Lea on weekends. Ask for it after this.'],
  ['A birthday invitation for Mia, she turns 6, Saturday, February 13 at 3 pm, 24 Oak Lane, and a guest list to fill in', 'Not made yet: a guest list to fill in. Ask for it after this.'],
  ['An invitation to our wedding, Ana and Luis, June 12 at 4 pm, Rose Hall, and a budget for it: 15,000 dollars for the hall, food, music and flowers', 'Not made yet: a budget for it: 15,000 dollars for the hall, food, music and flowers. Ask for it after this.'],
  ['a sign for the shop door: closed for inventory on Monday, January 11, and a checklist for the three of us for that day', 'Not made yet: a checklist for the three of us for that day. Ask for it after this.'],
  ['A flyer for the plant sale on May 16, a map of the stalls, a checklist for the helpers and a chart of last year’s sales', 'Not made yet: a map of the stalls, a checklist for the helpers and a chart of last year’s sales. Ask for it after this.'],
  ['Wir brauchen etwas zum Aushängen für unser Hoffest am 8. Mai um 15 Uhr, Mühlstraße 12. Alle Kuchen enthalten Nüsse. Und eine Aufgabenliste für das Team', 'Noch nicht gemacht: Aufgabenliste für das Team. Frag danach, wenn das hier fertig ist.', 'de'],
  ['Ein Plakat für das Sommerfest am 5. Juni, eine Checkliste für den Aufbau und eine Tabelle mit den Schichten', 'Noch nicht gemacht: Checkliste für den Aufbau und Tabelle mit den Schichten. Frag danach, wenn das hier fertig ist.', 'de'],
  ['Necesitamos algo para colgar en la puerta de la feria del 8 de mayo a las 10, calle Mayor 5, todo contiene nueces, y un tablero con las tareas', 'Aún no está hecho: un tablero con las tareas. Pídelo después de esto.', 'es'],
  ['Une affiche pour la kermesse du 5 juin et un tableau des tâches', 'Pas encore fait : un tableau des tâches. Demandez-le ensuite.', 'fr'],
  ['Um cartaz para a feira do dia 5 de junho e uma lista de quem traz o quê', 'Ainda não foi feito: uma lista de quem traz o quê. Peça depois disto.', 'pt'],
]

test('which kinds of drawing the words ask for, in six languages', () => {
  assert.ok(DRAWINGS.length >= 60)
  const read = (words) => { const { drawing, printed } = askedOf(words); return [drawing, printed] }
  for (const words of DRAWINGS) assert.deepEqual([read(words), askedOf(words).things], [[true, false], []], words)
  for (const words of PAGES) assert.deepEqual([read(words), askedOf(words).things], [[false, true], []], words)
  for (const words of NEITHER) assert.deepEqual(read(words), [false, false], String(words))
  for (const [words] of BOTH) assert.deepEqual(read(words), [false, true], words)
})

test('the same again is of the kind asked for before, and new words say it anew', () => {
  const kind = (words, before) => { const { drawing, printed } = askedNow(words, before); return drawing ? 'drawing' : printed ? 'printed' : null }
  assert.equal(kind('Now the same for the Lisbon office', ['Draw the org chart of our Dublin office']), 'drawing')
  assert.equal(kind('Now the same for Sunday', ['Make a mind map of it', 'A flyer for our bake sale on Saturday']), 'printed')
  assert.equal(kind('Same thing as a mind map', ['A flyer for our bake sale on Saturday']), 'drawing')
  assert.equal(kind('The same as a poster', ['Make a mind map of it']), 'printed')
  assert.equal(kind('soup night, Friday at 6', ['Make a mind map of it']), null, 'something new')
})

test('every further thing asked for beside a page is named, in their language', () => {
  for (const [words, says, lang = 'en'] of BOTH) assert.equal(notMadeYet(pagesContext(designOf('flyer'), words, null, NOW).notYet, lang), says, words)
  for (const words of PAGES) assert.equal(pagesContext(designOf('flyer'), words, null, NOW).notYet, undefined, words)
  // (a page of its own is no further thing)
  assert.equal(pagesContext(designOf(['flyer', 'menu']), 'Make a flyer for the café and a menu', null, NOW).notYet, undefined)
})

function chat(t, args) {
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000, killGraceMs: 2000 } })
  t.after(() => world.close())
  const { name, description, inputSchema } = renderExecTool(world.exec.manifest).exec, seen = []
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool: { name, description, parameters: inputSchema } })
  const model = async (request) => { seen.push(request); return { toolCall: { name: 'exec', arguments: { intent: 'Draw', ownFacts: 'not_needed', ...args } }, rejected() {} } }
  return { seen, ask: (message, history = []) => conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(world.slate('demo')), message, history, id: 'B'.repeat(17), useAI: true, model, handed: () => true }) }
}
const notes = (...texts) => `return await slatebox.slates.applyOperations({shareId:"demo", expectedRevision:0, plan:{message:"Drew it", operations:${JSON.stringify(texts.map((text) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', text })))}}})`
// (one person may run some fifty programs a minute: every forty asks are somebody else's)
const crowd = (t, args) => { let c, n = 0; return { ask: (words) => { if (n++ % 40 === 0) c = chat(t, args); return c.ask(words) } } }
const TEXTS = ['No. 3', 'Fall', 'No. 5', 'Winter']

test('asked for another kind of drawing, the agent’s own stands, whatever design it names', async (t) => {
  const c = crowd(t, { design: ['poster'], code: notes(...TEXTS) })
  for (const words of DRAWINGS) {
    const answer = await c.ask(words)
    assert.equal(answer.handed, undefined, words)
    assert.deepEqual(answer.canvas.nodes.map(({ options }) => options.text), TEXTS, words)
  }
  const once = chat(t, { design: ['poster'], code: notes(...TEXTS) })
  assert.equal((await once.ask('Now the same for the summer', [{ message: DRAWINGS[0], reply: 'Here it is.' }])).handed, undefined)
  assert.equal(once.seen.length, 1, 'and it is asked once')
})

test('asked for something to print, or in words that name neither, the finished page is made as before', async (t) => {
  const c = crowd(t, { design: ['poster'], code: notes(...TEXTS) })
  for (const words of [...PAGES, ...BOTH.map(([one]) => one), ...NEITHER.filter(Boolean)]) assert.deepEqual(await c.ask(words), { handed: ['poster'] }, words)
})

test('a drawing that lacks what only they know stays a drawing', async (t) => {
  const answer = await chat(t, { ownFacts: 'missing', ownFactsSay: 'Paste the ticket sales here.', design: ['poster'], code: '' }).ask('Show our ticket sales as a chart')
  assert.deepEqual([answer.handed, answer.reply], [undefined, 'Paste the ticket sales here.'])
})

const SAYS = [
  ['en', 'Draw a board of our open tickets', 'These are examples: put your own in their place.', 'Example'], ['de', 'Zeig ein Board mit unseren offenen Tickets für die Woche', 'Das sind Beispiele: Setze deine eigenen an ihre Stelle.', 'Beispiel'],
  ['es', 'Haz un tablero con los tickets para la semana', 'Son ejemplos: pon los tuyos en su lugar.', 'Ejemplo'], ['fr', 'Fais un tableau avec les tickets pour la semaine', 'Ce sont des exemples : mettez les vôtres à la place.', 'Exemple'],
  ['pt', 'Faça um quadro com os tickets da semana para minha equipe', 'São exemplos: coloque os seus no lugar deles.', 'Exemplo'],
]
test('a sentence the agent left out comes in the language they wrote in, and never in English to somebody who did not', () => {
  for (const [lang, words, says, word] of SAYS) {
    assert.deepEqual(readOwnFacts({ ownFacts: 'examples' }, words).own, { kind: 'examples', say: says, word, from: null }, lang)
    const { say } = readOwnFacts({ ownFacts: 'missing' }, words).own
    assert.equal(/Slatebox does not have/.test(say), lang === 'en', lang)
    const one = ownOfDraft({ kind: 'not_needed', say: null, word: null, from: null }, { cards: [{ label: 'Example: fix the gate' }] }, words)
    assert.equal(/^The one card/.test(one.say), lang === 'en', lang)
    assert.equal(pointsBy({ ownFacts: 'missing' }, words).asks, say)
    // the agent's own sentence is never replaced
    assert.equal(readOwnFacts({ ownFacts: 'examples', ownFactsSay: 'Own words.' }, words).own.say, 'Own words.')
  }
  // the newest message that tells its language counts; a few English words are enough
  assert.equal(readOwnFacts({ ownFacts: 'examples' }, ['ok', SAYS[1][1]]).own.say, SAYS[1][2])
  assert.equal(readOwnFacts({ ownFacts: 'examples' }, 'sprint board').own.say, SAYS[0][2])
  // a language there is no sentence in: the drawing's own mark says it, nothing is said in English
  for (const words of ['Rita en tavla över våra ärenden', 'Maak een bord met onze tickets voor de week', 'Zrób tablicę z naszymi zadaniami', '今週のタスクのボードを作って', 'Сделай доску с нашими задачами']) assert.equal(readOwnFacts({ ownFacts: 'examples' }, words).own.say, null, words)
  // and then nothing is hung on the answer
  const own = readOwnFacts({ ownFacts: 'examples' }, 'Сделай доску с нашими задачами').own
  assert.equal(turnBy(own, { reply: 'Готово.', workshop: { cards: [{ id: 'a', label: 'Одна' }], lanes: [] } }, { cards: [], lanes: [] }).reply, 'Готово.')
})

test('what to check on a design is said in the language it was asked for in', () => {
  const said = (words, ...texts) => designWarning(texts.map((text, i) => ({ options: { id: `n${i}`, text } })), designContext(designOf('flyer'), words, null, NOW))
  assert.equal(said('Make a flyer for our bake sale, call 612-555-0142', 'Bake sale'), 'Check it before you use it: 612-555-0142 is not on it.')
  assert.equal(said('Mach einen Flyer für unser Sommerfest, Telefon 612-555-0142', 'Sommerfest'), 'Bitte vor dem Verwenden prüfen: nicht auf der Seite: 612-555-0142.')
  assert.equal(said('Haz un volante para la feria, teléfono 612-555-0142', 'Feria'), 'Revísalo antes de usarlo: no está en la página: 612-555-0142.')
  assert.equal(said('Fais une affiche pour la kermesse, téléphone 612-555-0142', 'Kermesse'), 'Vérifiez avant de l’utiliser : absent de la page : 612-555-0142.')
  assert.equal(said('Faça um cartaz para a nossa feira, telefone 612-555-0142', 'Feira'), 'Confira antes de usar: não está na página: 612-555-0142.')
})

test('a second thing asked for in everyday words is never left out in silence', () => {
  for (const [said, thing] of [
    ['A poster for the concert on June 5, along with a checklist for the crew', 'checklist'], ['A poster for the concert on June 5, together with a task board', 'task board'], ['A poster for the concert on June 5. Next to it a task board for the crew.', 'task board'],
    ['Ein Plakat für das Konzert am 5. Juni, außerdem eine Aufgabenliste', 'Aufgabenliste'], ['Cartel para la feria del 8 de mayo y además una lista de voluntarios', 'lista de voluntarios'],
    ['Un cartel para el concierto del 5 de junio junto con una lista de tareas', 'lista de tareas'], ['Un cartel para el concierto del 5 de junio. Necesitamos también una tabla de turnos.', 'tabla'],
    ['Fais un flyer pour la kermesse le 8 mai. Il nous faut aussi un tableau des tâches.', 'tableau'], ["Une affiche pour le concert du 5 juin ainsi qu'une liste des tâches", 'liste'], ['Um cartaz para o concerto de 5 de junho, além de uma lista de tarefas', 'lista de tarefas'],
  ]) { const { notYet } = pagesContext(designOf('poster'), said, null, NOW); assert.ok([notYet ?? []].flat().some((one) => one.includes(thing)), `${said} => ${notYet}`) }
})

test('a thing with a price of its own is sold on the page, and words left on it never grow together', () => {
  const menu = 'A menu: a burger $9, a cheese board $12 and a charcuterie board $14', page = pagesContext(designOf('menu'), menu, null, NOW)
  assert.equal(page.notYet, undefined); assert.match(page.words, /cheese board \$12.*charcuterie board \$14/)
  const party = pagesContext(designOf('flyer'), 'Flyer for the street party June 12, a budget of $900 for the band and food, and call Rosa 612-555-0188', null, NOW)
  assert.match(party.words, /June 12\b.*call Rosa 612-555-0188/); assert.doesNotMatch(party.words, /12and/)
})

test('what joins a second thing to the page is cut out by the same words it is named by', () => {
  for (const [said, page, thing] of [
    ['An invitation to our wedding, Ana and Luis, June 12 at 4 pm, Rose Hall, along with a budget for it: 15,000 dollars for the hall, food, music and flowers', 'An invitation to our wedding, Ana and Luis, June 12 at 4 pm, Rose Hall', 'a budget for it: 15,000 dollars for the hall, food, music and flowers'],
    ['An invitation to our wedding, June 12, Rose Hall, together with a timetable for the staff: Ana mornings, Ben afternoons', 'An invitation to our wedding, June 12, Rose Hall', 'a timetable for the staff: Ana mornings, Ben afternoons'],
    ['Um cartaz para o concerto de 5 de junho, além de uma lista de tarefas', 'Um cartaz para o concerto de 5 de junho', 'uma lista de tarefas'], ['Ein Plakat für das Konzert, daneben eine Aufgabenliste', 'Ein Plakat für das Konzert', 'eine Aufgabenliste'],
  ]) assert.deepEqual(besideOf(said, { design: true }), { part: thing, text: page }, said)
  // (a price behind what else is asked for is the page's, and the thing is named)
  const entry = besideOf('Make a flyer for our bake sale on May 8 and a sign-up list $5 entry', { design: true })
  assert.equal(entry.part, 'a sign-up list'); assert.match(entry.text, /\$5 entry/)
})

test('nobody is answered in a neighbor of their language', () => {
  for (const said of ['Un volantino per la vendita di torte, 612-555-0142', 'Fai un volantino per la festa della scuola', 'Una locandina per il concerto di Marta', 'En flyer til vores fest på lørdag', 'En affisch till vår fest och marknad']) assert.equal(spokenTo(said), 'en', said)
  for (const [lang, said] of [['es', 'Haz un volante para la feria'], ['es', 'Un cartel con lo mejor de la feria'], ['pt', 'Faça um cartaz para a nossa feira'], ['fr', 'Fais une affiche pour la kermesse, il y a des crêpes'], ['de', 'Mach einen Flyer für den Basar, Anmeldung per Mail'], ['en', 'Make a flyer for the fair, $5 per person'], ['en', 'flyer bake sale']]) assert.equal(spokenTo(said), lang, said)
  const said = 'Un volantino per la vendita di torte, 612-555-0142'
  // (a finished page is still made for them)
  assert.equal(langOf(said), 'es')
  for (const theirs of [said, 'Volantino per la lezione di yoga, martedì alle 19, palestra Luna, 12 euro', 'Una locandina per la sagra della castagna del 10 ottobre']) assert.equal(servedBy(designContext(designOf('flyer'), theirs, null, NOW))?.lang, 'en', theirs)
  assert.equal(servedBy(designContext(designOf('poster'), 'Un cartel para la pizzería Casa di Marco', null, NOW))?.lang, 'es')
  assert.equal(designWarning([{ options: { id: 'n', text: 'Torte' } }], designContext(designOf('flyer'), said, null, NOW)), 'Check it before you use it: 612-555-0142 is not on it.')
})

test('through the chat: a German request, and the agent left its sentence out', async (t) => {
  const c = chat(t, { ownFacts: 'examples', code: notes('Beispiel: Tor reparieren'), exampleWord: 'Beispiel' })
  assert.deepEqual((await c.ask(SAYS[1][1])).warnings, [{ rule: 'own_facts', words: SAYS[1][2] }])
  assert.deepEqual((await c.ask('Сделай доску с нашими задачами')).warnings, [])
})
