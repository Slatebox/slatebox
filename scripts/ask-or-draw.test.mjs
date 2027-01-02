// Either ask or draw, never both in one breath: on a new slate Slatebox asks only for something that is missing (the
// email, the list, the numbers), and then it waits. Everything else is drawn at once, and what was taken is said after it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { ASK_FOR, AUTO_GO, EXAMPLE_NOTE, EXAMPLE_NOW, START_LIMITS, asExample, isGoOn, readStartTurn, saysExample, talkAutoStep } from '../web/app/imports/api/common/start-interview.mjs'
import { createStartInterview, talkRequest } from '../web/app/server/start/interview-core.mjs'
import { pointsAtMissing } from '../web/app/server/start/missing.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const PLAN = {
  title: 'Hall for the repair day', blurb: 'Where everything stands.', icon: 'plan', summary: 'They want their hall drawn.', next: 'I took one entrance. Change it?',
  boards: [{ kind: 'slate', name: 'The hall', brief: 'Draw the hall with its entrance, the tables and the way between them.', why: 'You asked for your hall.' }],
}
const ask = (question, missing) => ({ toolCall: { name: 'ask', arguments: { question, ...(missing && { missing }) } } })
const plan = (more = {}) => ({ toolCall: { name: 'propose_plan', arguments: { ...PLAN, ...more } } })

function world() {
  const answers = [], sent = [], saved = []
  const interview = createStartInterview({
    loadUser: async (userId) => ({ _id: userId, isAnonymous: true }), profile: { getSettings: async () => ({}), forPrompt: async () => '' }, connectedTools: async () => [],
    surfaceOff: async () => null, modelMissing: async () => false, allowed: async () => {}, lock: async () => async () => {}, run: (_user, work) => work(), text: promptText,
    request: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true } },
    talk: { canWrite: async () => true, savePlan: async (_user, _slate, kept) => { saved.push(kept) }, fallback: async () => {} },
    tiles: { full: async () => {}, revisable: async () => {}, saveFromTalk: async () => {} },
  })
  return { answers, sent, saved, turn: (input) => interview.turn({ userId: 'gus' }, { shareId: 'talk1', history: [], ...input }) }
}

test('a question waits: nothing is drawn by itself while it is open', async () => {
  const w = world()
  w.answers.push(ask('Which email should I draw? Paste it here.', 'the text or file'))
  const out = await w.turn({ message: 'Draw this email as our hall.' })
  assert.deepEqual([out.reply, out.waits], ['Which email should I draw? Paste it here.', true])
  assert.equal(w.saved.length, 0)
  const turns = [{ id: 'u', role: 'user', content: 'Draw this email as our hall.' }, { id: 'a', role: 'assistant', content: out.reply, waits: out.waits }]
  assert.equal(talkAutoStep({ turns }), null)
  // a question of a talk that does not wait (the start page's) still goes on by itself, and a plan still builds itself
  assert.equal(talkAutoStep({ turns: [turns[0], { ...turns[1], waits: undefined }] }).kind, 'plan')
  assert.equal(talkAutoStep({ turns: [...turns, { id: 'u2', role: 'user', content: 'Here it is' }, { id: 'p', role: 'assistant', content: '', plan: PLAN }] }).kind, 'build')
})

const check = (message, more = {}) => { const { validateResponse } = talkRequest({ message, text: promptText, ...more }); return (answer) => validateResponse({ message: { content: '' }, ...answer }) }
// needless questions the agent asked on a real server, each with the label that fits it best
const NEEDLESS = [['Plan our kitchen renovation', 'What should this slate focus on first?', 'what they want made'], ['Birthday party for 20 kids', 'What would you like this slate to help with?', 'what they want made'],
  ['Brainstorm names for a coffee shop', 'What vibe do you want for the names?', 'which one they mean'], ['We build a small shop. The parts are Catalog, Cart and Invoices.', 'Who uses your small shop?', 'which one they mean'],
  ['Our invoice run crashed in the middle and was started again', 'What does your invoice run use to identify an invoice?', 'the list or its parts']]

test('who gave enough never has to wait, whatever the agent calls missing: sent back once for the plan, then the old way on', async () => {
  for (const [message, question, missing] of NEEDLESS) {
    const answer = check(message)
    assert.match(answer(ask(question, missing)).retryPrompt, /They gave enough to draw\. .*call propose_plan now/, message)
    assert.equal(answer(ask(question, missing)), null, 'never twice: the talk goes on with what came')
    const w = world()
    w.answers.push(ask(question, missing))
    const out = await w.turn({ message })
    assert.equal('waits' in out, false, message)
    // no waits: the page goes ahead by itself, as ever
    assert.equal(talkAutoStep({ turns: [{ id: 'u', role: 'user', content: message }, { id: 'a', role: 'assistant', content: out.reply }] }).kind, 'plan')
  }
  const w = world()
  w.answers.push(ask('Which email?', 'nothing'))
  assert.equal('waits' in await w.turn({ message: 'Draw this email as our hall.' }), false, 'the agent has a say too')
  assert.equal(readStartTurn(ask('Which files?', 'the numbers'), { slateMode: true }).missing, 'the numbers')
  assert.equal('missing' in readStartTurn(ask('How many teams?', 'the numbers')), false, 'the start page’s talk keeps its shape')
})

test('a plan for something that is not here is sent back once for the question', () => {
  for (const message of ['Draw this change on a slate, each file as high as the lines it changed.', 'Chart our sales numbers by month', 'Stelle unsere Umsatzzahlen dar', 'Muestra nuestros datos de ventas']) {
    const answer = check(message)
    assert.match(answer(plan()).retryPrompt, /points? at something that is not here\. Do not make it up: call ask/, message)
    assert.equal(answer(plan()), null, 'once')
    for (const missing of ASK_FOR) assert.equal(check(message)(ask('Which one?', missing)), null, missing)
  }
  assert.equal(check('Our order process')(plan()), null)
  // asked for the plan all the same: it is an example, and says so
  assert.match(check('That is enough. Make the plan.', { planNow: true, history: [{ role: 'user', content: 'Chart our sales numbers' }, { role: 'assistant', content: 'Which numbers?' }] })(plan()).retryPrompt, /this is an example/)
})

test('what their words point at: the thing is not here, or it is', () => {
  const says = (...words) => pointsAtMissing(words.map((content) => ({ role: 'user', content })))
  for (const words of ['Draw this email as our hall.', 'Make a chart of our sales numbers', "Draw where our data goes, from our code. Mark what you can't see.", 'Turn my essay into slides', 'Compare the two offers I got', 'help me', 'Make a slate',
    'Zeichne diese E-Mail als Plan', 'Mach aus meinen Notizen eine Mindmap', 'Dibuja este correo', 'Haz un mapa mental de mis notas']) assert.equal(says(words), true, words)
  for (const words of ['Draw our code review process', 'How our data team works: intake, triage, review', 'Organize our files: contracts, invoices, photos', 'Draw the document approval flow', 'Our photo booth for the wedding', 'Turn our garage into a workshop',
    'Zeichne unseren Datenfluss: Formular, Server, Bericht', 'Dibuja el flujo de datos de nuestra tienda', 'Draw this change https://github.com/a/b/commit/1', 'Draw this email as our hall: "Hi Ines, about 400 people, doors open at 10:00"']) assert.equal(says(words), false, words)
  assert.equal(pointsAtMissing([{ role: 'user', content: 'Draw this email' }], { files: true }), false, 'the file is the thing')
  // whatever they answer is an answer: nobody waits twice. The page's own "go ahead" is none
  assert.equal(says('Chart our sales numbers', 'Skip'), false)
  assert.equal(says('Chart our sales numbers', AUTO_GO), true)
})

test('"our" and "my" are something missing only where it is what gets drawn; work about it is drawn at once', () => {
  const says = (content) => pointsAtMissing([{ role: 'user', content }])
  for (const words of ['Track our customer emails from new to answered', 'A board to sort my photos by year and place', 'Where should our data go when a customer signs up', 'Plan how we collect our documents for the tax office', 'A weekly plan to answer my emails in the morning',
    'Retro for our team: what went well with our code and what did not', 'Map who reads our reports and why', 'Checklist for moving our files to Google Drive', 'Kanban for our articles from idea to published', 'Plan für meine Notizen in der Schule, nach Fach sortiert',
    'Ein Board für unsere Artikel von der Idee bis zum Druck', 'Un tablero para organizar mis fotos por año', 'Create a slate roadmap']) assert.equal(says(words), false, words)
  for (const words of ['Visualize my spreadsheet', 'Compare our offers', 'A mind map of my notes', 'Vergleiche unsere Angebote', 'Resume mis notas', 'Make a slate']) assert.equal(says(words), true, words)
})

test('just draw an example: one, named as an example on the slate and by its title', async () => {
  assert.equal(isGoOn(EXAMPLE_NOW), true)
  const history = [{ role: 'user', content: 'Draw this email as our hall.' }, { role: 'assistant', content: 'Which email?' }]
  const w = world()
  w.answers.push(plan({ title: 'Example: a hall' }))
  const { plan: made } = await w.turn({ message: EXAMPLE_NOW, planNow: true, history })
  assert.ok(made.boards[0].brief.startsWith(PLAN.boards[0].brief) && made.boards[0].brief.endsWith(EXAMPLE_NOTE))
  assert.deepEqual(w.saved[0].plan, made)
  // the title is asked for once more when it does not say so
  const { validateResponse } = w.sent[0]
  const { validateResponse: fresh } = talkRequest({ message: EXAMPLE_NOW, history, planNow: true, text: promptText })
  assert.equal(validateResponse({ message: { content: '' }, ...plan({ title: 'Example: a hall' }) }), null)
  assert.match(fresh({ message: { content: '' }, ...plan() }).retryPrompt, /this is an example/)
  assert.equal(fresh({ message: { content: '' }, ...plan() }), null)
  for (const title of ['Example hall', 'Beispiel: eine Halle', 'Ejemplo de sala', 'Exemple de salle', 'Esempio di sala', '会場の例']) assert.equal(saysExample({ title }), true, title)
  assert.equal(saysExample({ title: 'Our hall' }), false)
  // the plan asked for in another way while the email is still not here: an example too, never a made-up email
  w.answers.push(plan({ title: 'Example: a hall' }))
  assert.ok((await w.turn({ message: AUTO_GO, planNow: true, history })).plan.boards[0].brief.endsWith(EXAMPLE_NOTE))
  // where nothing is missing, a plan is left as it is
  w.answers.push(plan())
  assert.equal((await w.turn({ message: AUTO_GO, planNow: true, history: [{ role: 'user', content: 'Draw a hall for 80 people.' }, { role: 'assistant', content: 'Round tables or rows?' }] })).plan.boards[0].brief, PLAN.boards[0].brief)
  // a long brief keeps the sentence, a design and a board keep their words
  const long = asExample({ boards: [{ kind: 'slate', brief: 'x'.repeat(START_LIMITS.brief) }, { kind: 'slate', design: ['flyer'], brief: 'y' }, { kind: 'component', brief: 'z' }] }).boards
  assert.ok(long[0].brief.length <= START_LIMITS.brief && long[0].brief.endsWith(EXAMPLE_NOTE))
  assert.deepEqual([long[1].brief, long[2].brief], ['y', 'z'])
})

test('the page: the box is ready under a question that waits, an example is one press away, and the open point comes after the drawing', () => {
  const panel = app('imports/ui/components/start/StartTalkPanel.jsx'), hook = app('imports/ui/components/start/useStartTalk.js'), pane = app('imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(hook, /out\.waits === true && \{ waits: true \}/)
  assert.match(panel, /asks && matchMedia\('\(pointer: fine\)'\)\.matches\) input\.current\?\.focus/)
  assert.match(panel, /turn\.waits && !chips\.includes\(START_TALK_WORDS\.guessSkip\) \? \[\{ label: START_TALK_WORDS\.example, 'data-start-talk-example': '', onClick: \(\) => send\(EXAMPLE_NOW, \{ planNow: true \}\) \}\]/)
  assert.match(panel, /\.\.\.\(plan \? \[\] : \[\{ label: 'Make the plan now'/, 'the way on is never taken away')
  assert.match(pane, /quiet \? withOpenPoint\(reply,began\) : reply/, 'the agent hears its own open point later')
  assert.match(panel, /lines\?\.refine && index === lastPlan && !going && waiting !== 'build'/, 'no question over a plan that builds itself')
  assert.match(pane, /turn\.quiet && turn\.reply && !turn\.failed && !turn\.waiting && turn\.reply!==PANE_WORDS\.discarded && <OpenPoint words=\{openPoint\(began\)\} \/>/)
  assert.match(pane, /openAtOnce\(began\) && !history\.some\(turn=>turn\.quiet\)/)
})

test('what the agent is told', () => {
  const first = talkRequest({ message: 'Our order process', text: promptText })
  assert.match(first.system, /Either ask or draw, never both\. Ask \(with ask\) only when the thing itself is missing/)
  assert.match(first.system, /No brief holds a figure, a date, a file name or a person's name that they, their files or their site did not give/)
  assert.match(first.prompts.at(-1).content, /Call propose_plan now, with what you took for the open point in next, unless the thing itself is missing/)
  assert.match(talkRequest({ message: EXAMPLE_NOW, planNow: true, text: promptText }).prompts.at(-1).content, /plan one clearly named example of it/)
  assert.match(app('server/ai-control/prompts/exec.mjs'), /or the name of a file: use only those .{0,160}Only a drawing asked for as an example may hold made-up ones/)
})

test('what points at something of theirs is known in Portuguese, French and Italian too, and a thing that is named is none of it', () => {
  const missing = (content) => pointsAtMissing([{ role: 'user', content }])
  for (const text of ['desenhe este e-mail', 'mostre nossos dados', 'dessine ce document', 'montre nos chiffres', 'disegna questa lista', 'aide-moi', 'ajuda', 'aiutami', 'fais un dessin', 'desenhe algo']) assert.equal(missing(text), true, text)
  for (const text of ['une affiche pour ma boulangerie', 'dessine un chat', 'disegna un gatto', 'desenhe um gato', 'uma lista de compras para a semana', 'nos vacances en Grèce', 'dessine notre projet', 'make me a post']) assert.equal(missing(text), false, text)
})
