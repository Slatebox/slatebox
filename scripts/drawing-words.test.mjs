// The words that ask for a picture, and the ones that must not: a picture asked for by mistake is a paid drawing in place of
// the notes somebody wanted, so whatever is left open stays notes (web/app/imports/api/common/drawings.mjs, drawing-words.mjs).
// Slang, plurals, typos, questions, and words that mean both (board, chart, map, plan, icon, logo, note, idea, step). No
// model is asked here or by the code.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalog } from 'slateboxjs/catalog'
import { PICTURE_ASKS, WORK_ASKS, consoleScript } from './drawing-unsure-asks.mjs'
import { drawingAsk, drawingChangeAsk, drawingRead } from '../web/app/imports/api/common/drawings.mjs'

const PICTURES = [
  "draw a colourful axolotl",
  "draw a fox", "draw a cat", "draw me a red bicycle", "illustrate a tree", "sketch a lighthouse at night", "draw me a rocket over a city at night",
  "please draw an owl on a stack of books", "make an illustration of a team around a campfire", "create a badge with a mountain",
  "can you draw me a robot waving?", "draw an icon of a shield", "draw a rocket in this slate's colors", "draw two cats playing chess",
  "draw some flowers", "doodle a cat", "paint a sunset over the ocean", "gimme a pic of a dog", "pls draw me a doggo", "yo draw a dragon plz",
  "draw a chess board", "draw a treasure map", "make a fox sticker", "design a logo with a bee", "design a logo for a coffee shop",
  "could you sketch a sleeping fox please", "draw a running horse", "draw mountains at sunset", 
  "draw a picture of a capybara wearing a hat", "create an image of a whale", "draw a lighthosue", "drwa a castle", "draw a cat on a table",
  "draw a dog on the canvas", "make a cartoon of two penguins", "I'd like a picture of a hot air balloon", "draw a ladder made of candy",
  "draw a Christmas tree", "draw the moon", "sketch us a pirate ship", "draw a UFO", "draw a light bulb", "draw a knight fighting a dragon",
  "draw a birthday cake with candles", "make a sketch of an old map", "draw a cat in a box", "make an icon of a bell", "draw me a picture of my dog",
  "draw a hedgehog eating strawberries", "can u draw a snail pls", "draw me an elephant on a skateboard", 
  "draw a bowl of ramen", "draw a purple narwhal", "draw three penguins on an iceberg", 
  "draw a dog reading a newspaper", "draw a chef holding a pizza", "draw a t-rex playing guitar", "make me an illustration of a rocket launch",
  "draw a bee and a flower", "i want a drawing of a snail", "draw a man walking his dog", "draw a picture of a quokka",
  "make a badge that says champion", "draw a sailboat, seagulls and a sunset", "draw an old wooden bridge", "draw a coffee cup next to a laptop",
  "make a cute mascot for our bakery", "draw a computer on a desk", "draw a superhero mum", "paint me a watercolor of a garden", "draw a butterfly!",
  "ok now draw a snowman", "draw a badger in a waistcoat", "draw me a cute little hamster", "sketch a violin",
  "draw a fire truck", "draw a bunch of balloons", "can you please illustrate a coral reef with fish",
  "draw a wizard casting a spell", "draw a mug that says hello", "draw a sleepy koala", "draw a loaf of bread", "draw five ducks in a pond",
  "draw a person meditating", "create a logo of a mountain", "draw a cartoon cat", "make a clip art of a turkey",
  "draw a scarecrow in a field", "draw a dragon breathing fire over a village", "draw a bike leaning on a wall", "make a portrait of a queen",
  "draw a frog king", "draw a spaceship landing on mars", "draw a fox in the snow at night", "draw a slice of pizza", "draw a pair of shoes",
  "Draw A Fox.", "draw a volcano erupting",
]

const NOTES = [
  "draw a labelled volcano", "draw our organisation",
  "draw a colorful infographic", "make an infographic picture of a whale", "draw a cute poster", "make a poster illustration of a fox",
  "create a flowchart with icons for login and payment", "make a mind map with pictures of animals",
  "create a kanban board with stickers for owners", "add a note with a picture of a cat", "draw three ideas for the launch party",
  "draw some risks and owners", "draw a flowchart of our signup", "draw a login system", "Make a mind map of onboarding",
  "draw a line from sing to asfd", "draw steps: a, b, c", "draw a customer journey", "make an infographic about cats",
  "add a picture of our launch plan", "draw a kanban board", "put icons on these notes", "draw a table with 3 columns", "draw a house → garden",
  "draw a comparison of Miro and Slatebox", "add three notes about risks", "", "make a timeline with illustrations of each era",
  "draw a customer onboarding", "draw a decision for pricing", "create a slide with an illustration of a fox", "draw a chart",
  "draw a bar chart of fruit sales", "draw a map", "draw a site map", "draw a plan for the party", "draw a project plan", "draw an idea",
  "draw some ideas", "draw a step", "draw the next steps", "draw a family tree", "draw a decision tree", "draw a board", "draw a story map",
  "draw a red team exercise", "draw a blue team", "draw a standup", "draw an API", "draw a CRM", "draw a flowchrt", "draw a diagarm of the app",
  "add icons for login and payment", "add icons to each step", "add stickers for each owner", "what is a fox?", "how do I draw a fox?",
  "why is the fox red?", "draw how photosynthesis works", "draw boxes and arrows", "draw a note", "draw a happy path", "draw a network",
  "draw a poster about cats", "make a poster with a fox", "create a presentation about foxes", "draw a budget", "draw a login page with a logo",
  "sketch out a plan", "sketch a wireframe", "draw a fox and three facts about it", "make a list of animals", "a fox", "draw a sprint",
  "draw three personas", "draw 5 options for the logo", "draw a house plan", "draw the water cycle", "draw a picture of a mind map",
  "create a one-pager with a picture of a dog", "draw a server and a database", "draw a dashboard", "draw a team", "draw a fact sheet about whales",
  "give me ideas for a logo", "make a board with animals", "draw a loop", "draw a seating chart for a wedding", "draw our org structure",
  "draw a data center migration", "draw a user signing in", "draw a mindmap about dogs", "make a diagram with cute icons",
  "draw a swimlane of the hiring process", "add stickers to the board", "draw a spider diagram of causes", "draw a fishbone",
  "draw a fishbone diagram", "draw a tree diagram", "draw the org tree", "draw a star schema", "draw a snowflake schema", "draw a waterfall chart",
  "draw a bridge between marketing and sales", "draw a rocket launch plan", "draw a house of quality", "draw a lean canvas", "draw an onion diagram",
  "draw two columns", "draw a big box called Now", "draw a circle", "draw a quick mockup of a camera app",
  "make a card for each animal", "create a wall of ideas", "draw a car buying checklist", "draw an apple pie recipe", "draw a recipe for pancakes",
  "draw a bus schedule", "draw the seating plan for the train", "draw a water treatment process", "draw a sales pipeline with icons",
  "add an icon to the login note", "make a chart of cats vs dogs", "draw a menu for the restaurant", "draw a storyboard",
  "draw a storyboard about a fox", "draw a science experiment", "draw a meeting agenda with a logo", "draw a cat's life cycle",
  "draw parts of a flower", "draw the parts of a plant cell", "draw a labeled volcano", "draw a kitchen layout", "draw a tennis bracket",
  "draw a football formation", "draw a tournament bracket", "draw a weather forecast for the week", "draw a computer network",
  "draw a school timetable", "draw a wedding guest list", "draw a party to do list", "add a sticker for each finished task", "draw a phone screen",
  "draw a phone tree", "draw a train route", "draw a store floor plan", "draw a doctor appointment workflow", "draw a car engine diagram",
  "draw an engine for growth", "draw a clock in system", "draw a customer support escalation", "draw some goals", "draw a stakeholder map",
  "draw the login screen", "draw a class diagram", "draw our values", "draw a feedback loop", "draw a flywheel", "draw a hierarchy of needs",
  "draw the solar system", "draw a sorting algorithm", "draw a tree of life decisions", "draw a pros and cons table", "draw an eisenhower matrix",
  "draw me a schedule for the week", "draw a business model", "draw up a contract", "draw conclusions from this", "draw attention to the risks",
  "draw a connection between them", "draw arrows between the boxes", "draw a red arrow", "draw a yellow sticky note", "draw a green box",
  "draw a big red circle", "draw a random card", "draw a triangle with three labels",
  "draw a shipping container tracking flow", "draw a release train", "draw a daily standup board", "make a grid of photos", "make a photo wall",
  "add a photo of a cat", "add a video", "draw a lesson about cats", "draw a food chain", "draw a food web",
  "draw a rain cloud chart", "draw a timeline of dinosaurs", "illustrate the steps to bake a cake", "illustrate our strategy",
  "illustrate how a volcano works", "sketch a homepage", "sketch some ideas", "sketch the user flow", "make icons for the roadmap",
  "create stickers for retro", "design a login screen", "design a database", "design a logo review process", "paint the note red",
  "make the note red", "draw a cost breakdown of a house", "draw a house buying process", "draw a car budget",
]

// With one drawing selected.
const CHANGES = [
  "make the sky purple", "give it a hat", "add a moon", "remove the clouds", "more stars", "lighten the sky", "recolor it blue", "fewer clouds",
  "with a hat", "now darker", "use warmer colors", "swap the moon for a sun", "simplify it", "try a red one", "add sunglasses", "add some snow",
  "put a crown on his head", "make it night", "turn it into a badge", "make the fox smile", "add a rainbow in the background", "add a monocle",
  "without the hat", "give the robot a red cape", "more detail", "make it cuter", "take the hat off", "add three birds", "make the box red",
  "change the colors to pastel", "give him glasses", "make the background a forest", "add some sparkles", "get rid of the moon",
  "paint the door red", "make it look like a watercolor", "a bit darker", "add another cat", "change the hat to a crown", "less busy",
  "add a bow tie", "put it on a hill", "more colorful", "make her hair longer", "add a speech bubble", "can you make the sky orange?",
  "please add a butterfly", "make them happier", "use only blue", "replace the car with a bike", "add a small dog next to the man",
  "make it look older", "lighten it", "less blue", "add clouds", "add trees", "make the car green", "swap blue for red", "with sunglasses",
  "set it at night", "add a tiny hat on its head", "use pastel colors", "remove his beard", "make the sign go away",
]
const NOT_CHANGES = [
  "make it bigger", "delete it", "remove this", "add a note next to it", "connect it to the plan", "what is this?", "add three risks",
  "add a step for review", "add an owner", "add two options", "make a timeline", "add a box", "draw a flowchart", "make a list of animals",
  "add a deadline", "turn this into a flowchart", "add a table", "draw a dog", "add more ideas", "more ideas", "add a card for Sam", "add steps",
  "make a cat", "create a plan", "add a caption", "add three sticky notes", "set the due date to Friday", "add a chart", "add a map", "add a goal",
  "now draw the flow", "with owners and dates", "duplicate it", "add a board", "add a widget", "put three ideas here", "add a risk about shipping",
  "add notes about foxes", "make a plan", "add a fourth column", "add an arrow to the next step", "change the owner to Sam", "add a lane for QA",
  "add Budget, Venue and Catering", "add the action items", "add a to do", "put the ideas in a list", "draw a mind map of foxes",
  "make a new drawing of a cat", "draw a cat", "add a heading", "add a summary", "add a comment", "make a kanban board", "add names",
  "add a reminder", "add a question", "make this a poster", "turn this into a plan", "add a picture of a dog", "add a cat sticker",
  "add a follow up", "add people to the slate", "add our competitors", "add two more", "remove the last step", "make a presentation", "add a bullet",
  "add three goals for Q3", "add some tasks", "add Sam and Ana", "add a new idea", "add a column for done", "make a schedule", "put these in order",
  "add a due date", "add cost estimates", "add an agenda", "change the plan", "add a swimlane", "add a section for risks", "give me three ideas",
  "give each card an owner", "add a decision", "draw an arrow to the plan", "add a vote", "add a timer", "add pros and cons", "make a summary",
  "add key takeaways", "add a parking lot",
]

// Things no list holds, or not for sure: never decided against by the words. The agent's turn draws them.
const UNUSUAL = {
  'a look beside a word no list holds': [
    'draw a grey blobfish', 'draw a cute blobfish', 'illustrate a cozy cabin in the snow', 'draw a haunted mansion',
    'draw me like a cartoon cat',
  ],
  'animals': [
    'draw a quokka', 'sketch a pangolin', 'draw an okapi', 'draw the aye-aye', 'draw a tardigrade', 'draw some meerkats', 'illustrate a cuttlefish',
    'draw a kookaburra', 'draw an echidna', 'can you sketch a chinchilla?',
  ],
  'objects': [
    'draw a sousaphone', 'draw a theremin', 'draw an astrolabe', 'draw a samovar', 'sketch a pogo stick', 'draw a trebuchet', 'draw a zoetrope',
    'draw some bagpipes', 'draw a sundial', 'draw a vending machine', 'draw a stop sign', 'draw a race car',
  ],
  'places': [
    'draw the Taj Mahal', 'draw the Colosseum', 'sketch the Golden Gate Bridge', 'draw the Great Barrier Reef', 'draw a fjord', 'draw a souk',
    'draw the Matterhorn', 'illustrate a speakeasy', 'draw the northern lights', 'draw a pyramid in the desert',
    'sketch the eiffel tower', 'draw the statue of liberty',
  ],
  'food': [
    'draw some pierogi', 'draw a tiramisu', 'draw a bao bun', 'draw an empanada', 'draw some dim sum', 'draw a jackfruit', 'draw a quesadilla',
    'draw a crepe',
  ],
  'people doing something': [
    'draw a blacksmith hammering a horseshoe', 'draw a sommelier pouring wine', 'draw a beekeeper', 'draw an acrobat on stilts', 'sketch a busker',
    'draw a mime', 'draw a glassblower', 'draw a couple slow dancing', 'draw a plumber fixing a sink', 'draw a kid flying a kite',
  ],
}
// The same way of asking, and never a picture by the words alone: notes, or the agent's to say. The reason is the key.
const NEAR_MISSES = {
  'a saying with "draw", or something that cannot be seen': [
    'draw a conclusion', 'draw a distinction', 'draw the short straw', 'draw a parallel', 'draw a blank', 'draw a salary', 'draw a winner',
    'draw an inference', 'draw the lottery', 'draw a relationship', 'draw the governance', 'draw a negotiation', 'draw the constraints',
    'draw a tradeoff',
  ],
  'no "a", "an", "the" or "some", so another meaning of draw or a list': [
    'draw up a contract', 'draw attention to this', 'draw quokkas', 'draw 5 quokkas',
  ],
  'a line, a box or a shape for the slate itself': [
    'draw a line from A to B', 'draw a box around these', 'draw a hexagon', 'draw a divider', 'draw an underline here', 'draw a boundary',
    'draw a grid', 'draw a circle round those',
  ],
  'a part of a page': [
    'draw a login page', 'draw a popup', 'draw a modal', 'draw the header', 'draw a landing',
  ],
  'a diagram by its name': [
    'draw a gantt', 'draw a burndown', 'draw a T-chart', 'draw a state machine', 'draw a hub and spoke', 'draw a supply chain', 'draw a flywheel',
  ],
  'work, time or software': [
    'draw a handoff', 'draw a stand-up', 'draw the week', 'draw the next quarter', 'draw a merger', 'draw an onboarding', 'draw a runbook',
    'draw a load balancer', 'draw a Kafka consumer', 'draw a Postgres replica', 'draw a webhook', 'draw a bottleneck',
  ],
  'a thing to see beside a word that makes it something else': [
    'draw a raid log', 'draw a chore wheel', 'draw a double diamond', 'draw a plot mountain', 'draw a north star', 'draw a round robin',
    'draw a ladder of inference', 'draw a chain of command', 'draw a ship log', 'draw a mad sad glad',
  ],
  'work no list holds': [
    'draw a vlan', 'draw a bill of materials', 'draw a quorum', 'draw a rubric', 'draw a moat', 'draw the blockers', 'draw a football play',
    'draw some names for the dog', 'draw names out of a hat',
  ],
}

const wrong = (list, ask, want) => list.filter((words) => ask(words) !== want)

test(`${PICTURES.length} ways to ask for a picture draw one`, () => {
  assert.ok(PICTURES.length >= 80)
  assert.deepEqual(wrong(PICTURES, drawingAsk, true), [])
})

test(`${NOTES.length} asks for notes, plans, diagrams and the team's own things never do`, () => {
  assert.ok(NOTES.length >= 80)
  assert.deepEqual(wrong(NOTES, drawingAsk, false), [])
})

for (const [kind, asks] of Object.entries(UNUSUAL)) test(`never notes by the words alone: ${kind}`, () => assert.deepEqual(asks.filter((ask) => drawingRead(ask) === 'notes'), []))
for (const [why, asks] of Object.entries(NEAR_MISSES)) test(`never drawn at once: ${why}`, () => assert.deepEqual(wrong(asks, drawingAsk, false), []))

test('sayings, lines, shapes and parts of a page are notes for certain, and the agent is not offered a picture', () => {
  for (const ask of ['draw a conclusion', 'draw a distinction', 'draw up a contract', 'draw attention to this', 'draw a line from A to B', 'draw a box around these', 'draw a hexagon', 'draw a login page', 'draw a modal', 'draw a gantt',
    'paint a picture of our quarter', 'paint me a clear picture of where we are', 'paint a picture of the market'])
    assert.equal(drawingRead(ask), 'notes', ask)
  for (const ask of ['paint a picture of the sea', 'paint a picture of our dog', 'draw a picture of the Taj Mahal']) assert.equal(drawingRead(ask), 'picture', ask)
})

test('the 40 asks for a real model are the ones the words leave open', () => {
  assert.deepEqual([PICTURE_ASKS.length, WORK_ASKS.length, new Set([...PICTURE_ASKS, ...WORK_ASKS]).size], [20, 20, 40])
  assert.deepEqual([...PICTURE_ASKS, ...WORK_ASKS].filter((ask) => drawingRead(ask) !== 'unsure'), [])
  assert.doesNotThrow(() => new Function(consoleScript('abc')))
})

test('a board of the catalog is never drawn as a picture by its name (from the catalog itself; "a tree" is the one that is both, and is a tree)', () => {
  const names = catalog.flatMap((entry) => [entry.name, ...(entry.synonyms ?? [])]).filter((name) => name !== 'tree')
  assert.ok(catalog.length >= 30 && names.length > 100)
  assert.deepEqual(names.flatMap((name) => ['draw a ', 'draw the ', 'sketch a '].map((ask) => ask + name)).filter(drawingAsk), [])
})

test('with a drawing selected: a change to the picture is one, something new for the slate is not', () => {
  assert.deepEqual(wrong(CHANGES, drawingChangeAsk, true), [])
  assert.deepEqual(wrong(NOT_CHANGES, drawingChangeAsk, false), [])
})

test('any words, however long or odd, are read at once', () => {
  const long = ['a'.repeat(1200), 'draw a ' + 'ab '.repeat(300), 'make a ' + 'ab, '.repeat(250), 'draw a ' + 'xing '.repeat(200), 'yo '.repeat(350) + 'draw a fox']
  const started = performance.now()
  for (const words of long) { drawingAsk(words); drawingChangeAsk(words) }
  assert.ok(performance.now() - started < 500)
})
