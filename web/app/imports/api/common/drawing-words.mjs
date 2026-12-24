// The words drawings.mjs reads to tell a picture ("draw a fox") from notes and diagrams ("draw three ideas"). Singular and
// lower case; pictureWord and its like take a word as it is typed. Pure, and in the page as well as on the server.

const set = (words) => new Set(words.trim().split(/\s+/))

// What a team writes on notes or draws as a diagram: never a picture, wherever it stands in the message.
const DIAGRAMS = set(`diagram flowchart chart graph mindmap sitemap roadmap storymap heatmap timeline flow workflow process step stage phase plan
schedule calendar matrix quadrant kanban retro retrospective hierarchy structure architecture infrastructure schema pipeline funnel journey sequence
lifecycle cycle topology wireframe mockup prototype layout swimlane lane column row note sticky stickies postit post-it list checklist agenda outline
framework strategy swot okr kpi backlog arrow connector connection slide presentation deck infographic poster pager one-pager onepager factsheet sheet spreadsheet
course quiz venn erd uml bpmn comparison canvas slate persona breakdown overview summary template document brainstorm storyboard timetable recipe bracket formation
forecast blueprint fishbone itinerary part labeled annotated how why what when which versus vs between then followed`)
// What the notes themselves say: work, money, software and ideas, none of them a thing to picture.
const WORK = set(`idea risk owner option decision choice priority goal objective target milestone deadline date task todo action item activity
topic theme point question answer problem issue solution cause effect reason result outcome output input assumption hypothesis insight finding fact example
requirement spec feature release sprint standup epic story ticket bug backlog iteration launch rollout campaign project program portfolio initiative
proposal policy rule principle value mission vision role responsibility stakeholder customer client user buyer vendor supplier partner competitor employee
manager department team org organization company business startup market marketing sales finance budget cost price pricing revenue profit invoice
payment billing subscription account onboarding signup sign-up login log-in logout checkout authentication auth authorization permission approval review
feedback survey interview meeting call email message notification report metric measure number percentage data database dataset api endpoint
service microservice server backend frontend app application software website webpage homepage page dashboard form button menu navigation screen
integration deployment deploy container cluster region queue cache event trigger state status dependency module component package repo repository
code function class object algorithm model method theory concept definition vocabulary lesson curriculum syllabus chapter paragraph essay sentence word
category group section segment tier level type kind way tip pro con strength weakness opportunity threat change improvement experiment test
hire hiring recruitment training support operation logistics inventory shipment order scenario usecase usecases use-case persona growth quality each every`)
// Things that are a picture or a diagram by what is around them: "draw a table" is a table, "a cat on a table" is a cat.
const EITHER = set(`board map table card line box circle square rectangle triangle oval shape block tile grid network system path route web layer frame
label caption text title symbol sign bar loop ring connection link node cell key legend space room area zone scale pyramid gap
stack parking set pair bunch group thing something anything stuff everything it one`)

// Things people ask to see drawn.
const THINGS = set(`
person people man woman mum mom dad grandma grandpa boy girl child kid baby family friend crowd face head eye nose mouth ear hair beard mustache moustache hand finger arm leg foot heart brain skeleton skull
astronaut pirate wizard witch knight king queen prince princess ninja viking cowboy farmer gardener chef cook baker doctor nurse firefighter detective dancer singer musician painter artist
sailor pilot athlete runner surfer skater skier climber hiker diver swimmer cyclist teacher student scientist explorer clown santa elf dwarf giant angel devil demon ghost vampire zombie monster
mummy werewolf mermaid fairy genie superhero hero robot android cyborg alien snowman scarecrow gnome troll ogre goblin leprechaun mascot constable celebrity deity character creature animal pet
fox dog puppy doggo pup cat kitten kitty wolf bear panda koala lion tiger leopard cheetah jaguar panther elephant giraffe zebra hippo hippopotamus rhino rhinoceros monkey gorilla chimp
chimpanzee orangutan lemur sloth kangaroo wallaby platypus wombat hedgehog porcupine squirrel chipmunk beaver otter badger skunk raccoon ferret weasel mole mouse rat hamster gerbil rabbit bunny
hare deer reindeer moose elk antelope gazelle buffalo bison cow bull calf ox pig piglet boar sheep lamb goat horse pony foal donkey mule camel llama alpaca bat armadillo anteater capybara
bird owl eagle hawk falcon vulture crow raven magpie robin sparrow finch canary parrot macaw toucan hummingbird woodpecker kingfisher pelican seagull gull albatross penguin puffin flamingo heron
stork crane swan duck duckling goose chicken hen rooster chick turkey peacock ostrich emu pigeon dove fish goldfish shark whale dolphin orca narwhal seal walrus manatee octopus squid jellyfish
starfish seahorse crab lobster shrimp prawn clam oyster snail slug shell coral reef turtle tortoise frog toad newt salamander axolotl lizard gecko iguana chameleon crocodile alligator snake cobra python
dinosaur t-rex trex triceratops stegosaurus dragon unicorn pegasus phoenix griffin yeti bigfoot insect bee bumblebee wasp hornet ant beetle ladybug ladybird butterfly moth caterpillar dragonfly
grasshopper cricket mosquito spider scorpion worm dalmatian
tree sapling oak pine palm willow maple birch bonsai bush shrub hedge plant flower rose tulip daisy sunflower lily lotus orchid daffodil carnation dandelion lavender poppy blossom bouquet petal leaf branch twig root
trunk stump acorn pinecone seed sprout cactus succulent fern moss mushroom toadstool grass clover vine ivy bamboo monstera wreath garden forest wood jungle rainforest meadow field farm orchard
vineyard park mountain hill valley canyon cliff cave volcano desert dune oasis island beach shore coast ocean sea wave lake pond river stream waterfall swamp glacier iceberg landscape seascape cityscape
skyline horizon scenery nature sun moon star planet earth mars saturn jupiter comet asteroid meteor galaxy constellation nebula globe sky cloud rain raindrop rainbow snow snowflake storm thunderstorm
lightning tornado hurricane fog mist wind sunrise sunset dawn dusk night aurora fire flame bonfire campfire smoke spark sparkle water drop puddle bubble ice icicle rock stone pebble boulder crystal gem
diamond ruby emerald jewel pearl gold treasure
house home cottage cabin hut igloo tent tipi castle palace tower fortress temple church cathedral mosque pagoda pyramid sphinx monument statue fountain lighthouse windmill watermill barn silo greenhouse
shed garage school hospital hotel shop store bakery cafe restaurant library museum theater theatre cinema stadium factory warehouse station airport harbor harbour port dock pier skyscraper building city
town village street alley road gate fence wall door window roof chimney balcony porch stair staircase treehouse sandcastle playground carousel ferris rollercoaster circus
car truck lorry van bus minibus taxi tractor bulldozer excavator digger ambulance firetruck motorcycle motorbike scooter bicycle bike tricycle unicycle skateboard skates sled sleigh snowmobile train
locomotive tram trolley subway boat ship sailboat yacht canoe kayak raft submarine ferry tugboat galleon plane airplane aeroplane aircraft jet helicopter drone glider balloon blimp zeppelin parachute
rocket spaceship spacecraft bridge ladder satellite ufo shuttle rover wagon cart carriage chariot wheel tire engine gear anchor sail propeller
chair armchair sofa couch bench stool desk bed cradle lamp lantern candle chandelier lightbulb bulb bookshelf shelf cupboard wardrobe drawer mirror clock watch alarm hourglass vase pot pan kettle teapot
teacup cup mug glass bottle jar jug pitcher bowl plate dish spoon fork knife oven stove fridge refrigerator toaster blender microwave sink bathtub shower toilet towel soap toothbrush comb brush broom
bucket mop vacuum iron rug carpet curtain pillow blanket quilt basket suitcase backpack handbag purse wallet umbrella
hat cap helmet crown tiara glasses sunglasses eyepatch monocle goggles mask scarf glove mitten sock shoe boot sneaker sandal slipper shirt t-shirt tshirt sweater jumper hoodie jacket coat dress skirt
trousers pants jeans shorts suit tie bowtie bow belt cape cloak apron necklace bracelet earring ribbon wing tail horn antler fur feather whisker paw claw
apple pear orange lemon lime banana grape cherry strawberry raspberry blueberry peach plum mango pineapple coconut watermelon melon kiwi avocado tomato potato carrot onion garlic pepper chili chilli
vegetable cucumber broccoli cauliflower cabbage lettuce spinach pea bean corn pumpkin squash eggplant aubergine radish beet turnip olive bread loaf baguette croissant bagel pretzel toast sandwich burger
hamburger hotdog pizza pasta spaghetti noodle ramen sushi taco burrito salad soup stew steak bacon sausage egg omelette cheese butter milk yogurt honey jam pancake waffle donut doughnut cookie biscuit
cake cupcake muffin pie brownie chocolate candy lollipop popsicle icecream ice-cream sundae milkshake smoothie juice soda coffee espresso latte tea cocoa beer wine cocktail champagne lemonade popcorn
ball football basketball baseball volleyball soccer tennis racket racquet bat golf bowling dart frisbee kite yoyo puzzle chess chessboard dice toy doll teddy lego balloon trophy medal badge ribbon
guitar piano keyboard violin cello harp drum trumpet trombone saxophone flute clarinet banjo ukulele accordion harmonica microphone headphones speaker radio gramophone record cassette
camera telescope microscope binoculars magnifier compass map-pin television tv computer laptop tablet phone smartphone telephone typewriter printer calculator battery plug antenna satellite
pencil pen crayon marker paintbrush palette easel paint eraser ruler scissors stapler paperclip book notebook newspaper magazine envelope letterbox mailbox scroll quill inkwell bookmark
hammer screwdriver wrench spanner saw drill axe pickaxe shovel spade rake hoe nail screw bolt nut toolbox rope chain padlock lock key safe chest crate barrel box-kite flag banner ribbon
sword shield bow arrowhead spear dagger cannon armor armour bomb wand cauldron potion crystal-ball amulet talisman feather quiver
gift present parcel stocking ornament bell firework fireworks firecracker confetti party birthday wedding picnic parade carnival halloween christmas easter
portrait caricature cartoon doodle scene silhouette mandala tattoo graffiti mural logo emblem crest stamp sticker emoji smiley`)

// Trees and maps that are diagrams.
const DIAGRAM_PHRASES = /\b(?:decision|family|org|organi[sz]ation|issue|file|folder|directory|fault|problem|skill|tech|logic|dependency|opportunity|driver|category|menu|phone)[\s-]?trees?\b|\b(?:food|supply|value) (?:chain|web)s?\b|\btrees? of\b|\b(?:mind|site|road|story|journey|empathy|concept|process|user|heat|value stream|affinity|impact|stakeholder|service|network|argument)[\s-]?maps?\b|\bclock[\s-]?(?:in|out)\s+(?:system|process|page|flow|form|app)\b/i
// What "draw a ..." asks for that is no picture: sayings, shapes and lines for the slate itself, parts of a page, and
// diagrams by a name of their own. Only what is certain: any other word is left to the agent (drawings.mjs drawingRead).
const UNSEEN = set(`conclusion parallel inference distinction contract blank breath salary wage winner number lottery raffle attention inspiration
arc curve axis outline border boundary margin divider separator underline stroke ellipse hexagon pentagon octagon polygon semicircle rhombus
header footer sidebar popup modal tooltip dropdown navbar toolbar ui ux gui
gantt raci burndown flywheel t-chart
these those this them here`)

// People a picture may show though notes are about them too: "an illustration of a team around a campfire".
const PEOPLE = set('team customer client user buyer employee manager vendor partner')

// Compounds whose words mean something else apart.
const COMPOUNDS = /\b(?:chess|surf|skate|snow|circuit|cutting|diving|dart|ironing|paddle)\s?-?boards?\b|\btreasure\s?-?maps?\b|\bmusic(?:al)? notes?\b|\bplaying cards?\b|\b(?:christmas|xmas|palm|oak|pine|apple|cherry|olive|maple|willow|birch|lemon|orange) trees?\b|\b(?:light|flash)\s?bulbs?\b|\brolling pins?\b|\b(?:solar|space) stations?\b|\bteddy bears?\b|\bdim sum\b|\b(?:stop|road|traffic|neon|street) signs?\b|\b(?:swing|drum|chess|train|tea) sets?\b|\b(?:post|music|letter|tool|juke|lunch|cardboard|gift) box(?:es)?\b|\bhot air balloons?\b/gi

// How a picture looks, or what is happening in it: enough to say that a word this list does not hold is a thing to see.
const LOOKS = set(`red orange yellow green blue purple violet pink brown black white grey gray golden silver turquoise teal colorful colourful bright pastel neon striped spotted
cute fluffy furry fuzzy cuddly adorable chubby smiling laughing happy sad angry grumpy sleepy sleeping crying surprised friendly spooky scary creepy haunted magical majestic mystical shiny sparkly glowing
wooden rusty snowy sunny rainy stormy misty moonlit starry vintage steampunk medieval cartoon watercolor watercolour isometric pixel anime chibi origami
flying dancing jumping swimming waving wearing riding sitting standing eating drinking playing surfing skating climbing floating roaring dabbing juggling napping galloping`)
const SETTING = /\b(?:at|by|before|during) (?:night|sunset|sunrise|dawn|dusk|midnight|christmas)\b|\bin (?:the )?(?:space|snow|rain|sky|woods|wild|dark|fog|jungle|forest|desert|garden|sunshine|moonlight)\b|\bunder ?(?:the )?(?:sea|water|stars|moon)\b|\bon (?:a|the) (?:beach|moon|hill|mountain|roof|cloud)\b/i

const IRREGULAR = new Map(Object.entries({ men: 'man', women: 'woman', children: 'child', mice: 'mouse', geese: 'goose', feet: 'foot', teeth: 'tooth', wolves: 'wolf', leaves: 'leaf', knives: 'knife', elves: 'elf',
  dwarves: 'dwarf', oxen: 'ox', matrices: 'matrix', hypotheses: 'hypothesis', criteria: 'criterion', analyses: 'analysis', scarves: 'scarf', loaves: 'loaf', shelves: 'shelf', calves: 'calf', cacti: 'cactus' }))
/** The words a typed word may be in the singular. */
function forms(word) {
  const w = word.toLowerCase().replace(/[’']s$|[’']$/, '').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
  const out = [w]
  if (IRREGULAR.has(w)) out.push(IRREGULAR.get(w))
  if (/ies$/.test(w)) out.push(`${w.slice(0, -3)}y`)
  if (/(?:s|x|z|ch|sh|o)es$/.test(w)) out.push(w.slice(0, -2))
  if (/[^s]s$/.test(w)) out.push(w.slice(0, -1))
  return out
}

// One letter wrong, missing, extra or swapped with its neighbor.
function oneSlip(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}
// A longer word mistyped ("flowchrt", "lighthosue") is still that word; a short one is too near others to say.
const holds = (list, word) => forms(word).some((form) => list.has(form) || (form.length >= 7 && [...list].some((known) => known.length >= 7 && known[0] === form[0] && oneSlip(form, known))))

export const tokens = (text) => text.toLowerCase().split(/[^a-z0-9'’-]+/).filter(Boolean)
/** The compounds taken out as the pictures they are ("a chess board"), so no word of theirs is read alone. */
export const withoutCompounds = (text) => text.replace(COMPOUNDS, 'picture-thing')
export const diagramWord = (word) => holds(DIAGRAMS, word)
export const diagramPhrase = (text) => DIAGRAM_PHRASES.test(text)
export const personWord = (word) => holds(PEOPLE, word)
export const workWord = (word) => holds(WORK, word)
export const eitherWord = (word) => holds(EITHER, word)
export const pictureWord = (word) => word === 'picture-thing' || holds(THINGS, word)
export const unseenWord = (word) => holds(UNSEEN, word)
// Said of any picture, and no name of its own: "a big old tree".
const PLAIN_WORDS = set('a an the and my his her big small little tiny huge giant tall short long old young new baby great beautiful pretty simple cool nice funny silly crazy real good one two')
/** Whether a word beside a thing to see leaves it one. "a chore wheel" and "a double diamond" are something else, or may be. */
export const knownWord = (word) => pictureWord(word) || LOOKS.has(word) || PLAIN_WORDS.has(word) || /ing$/.test(word)
/** Whether the words say how something looks or where it is seen. */
export const seen = (text) => SETTING.test(text) || tokens(text).some((word) => LOOKS.has(word))
