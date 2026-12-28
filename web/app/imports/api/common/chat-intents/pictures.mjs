// Public domain and CC0 pictures, looked for in Ask Slatebox: "find a picture of a lighthouse", "search for pictures of old
// maps". The answer is the picture card (chat-cards/PicturesCard.jsx): it searches with pictures.search and, when the
// person presses a picture, adds it with slates.addPicture, the two actions an agent calls on the API. The same search is
// the style bar's More > Picture.
// Narrow on purpose: the whole message is find, search for or look for, then a picture, then a short plain subject. The subject is
// read by a rule for what it may be: one to three words, and after them at most one "in a…", "on a…", "of…" or "and…". A place on
// the slate, a purpose, a second action, a change to the picture and anything of the person's own go to the agent, as they did
// before: "find a picture of a cat near the title", "find a picture of a cat in a circle", "find a photo of a sunset we could use
// behind everything", "find an image of the login page", "find pictures of Bob" or "of bob", "find untitled images". So does everything this
// cannot read; the agent can find a picture too. Where the museums' pictures are off (design/parts.mjs), every such message goes to
// the agent as before. Pure: no Meteor, no React.
import { museumPicturesHere } from '../design/parts.mjs'
import { guestPicturesHere } from '../picture-words.mjs'

const FIND = String.raw`(?:please\s+|(?:can|could|would)\s+you\s+(?:please\s+)?)?(?:find|search\s+for|search|look\s+for)(?:\s+(?:me|us))?`
const SOME = String.raw`(?:(?:a|an|some|any|one|two|three|a few)\s+)?`
const FREE = String.raw`(?:(?:free|public domain|cc0)\s+(?:and\s+)?){0,2}`
const LOOK = String.raw`(?:(?:free|public domain|cc0|nice|good|old|vintage|historic)\s+(?:and\s+)?){0,2}`
const PICTURE = String.raw`(?:pictures?|photos?|photographs?|images?|paintings?)`
// the card adds the picture to this slate anyway, so naming it asks for nothing more
const HERE = String.raw`(?:\s+for\s+(?:this|the|my|our)\s+(?:slate|board|canvas))?(?:\s+please)?`

const OF = new RegExp(String.raw`^${FIND}\s+${SOME}${LOOK}(${PICTURE})\s+of\s+(.{2,60}?)${HERE}$`, 'i')
// "a lighthouse photo", "some cat pictures": with "a" or "some", as "find lighthouse photos" may mean the ones already here
const NAMED = new RegExp(String.raw`^${FIND}\s+(?:a|an|some|any)\s+${LOOK}([\p{L}\p{N} -]{2,40}?)\s+(${PICTURE})${HERE}$`, 'iu')
const ANY = new RegExp(String.raw`^${FIND}\s+${SOME}${FREE}${PICTURE}(?:\s+(?:to\s+use|(?:i|we)\s+can\s+use))?${HERE}$`, 'i')

// "the" goes with one thing everybody knows, or with a place that has a name (places); "the team" and "the login page" are the person's
const KNOWN = /^(?:moon|sun|earth|world|sky|stars|planets|solar system|milky way|sea|ocean|beach|desert|jungle|rainforest|mountains|countryside|seaside|northern lights|snow|rain|fog|mist|wind|dark|water|waves|woods|forest|grass|sand|river|lake|wild|city|air|alps|andes|himalayas|arctic|colosseum|parthenon|acropolis|taj mahal|louvre|mona lisa)$/i
// A name is somebody or something of the person's ("Bob", "the Jones Account", "the CEO") unless it says what kind of place it is, or
// is one everybody knows.
const LANDMARK = /^(?:mount|mt|lake|river|bay|sea|ocean|gulf|cape|island|islands|isle|mountains?|canyon|valley|falls|desert|forest|reef|glacier|volcano|wall|tower|bridge|statue|pyramids?|sphinx|temple|palace|castle|cathedral|abbey|mosque|lighthouse|arch|gate|canal|harbor|square|coast)$/i
const PLACE = /^(?:africa|america|antarctica|asia|australia|europe|austria|belgium|brazil|canada|china|cuba|denmark|egypt|england|finland|france|germany|greece|greenland|holland|hungary|iceland|india|indonesia|iran|iraq|ireland|israel|italy|japan|kenya|korea|mexico|morocco|nepal|netherlands|norway|peru|poland|portugal|russia|scotland|spain|sweden|switzerland|thailand|tibet|turkey|ukraine|vietnam|wales|alaska|arizona|california|colorado|florida|hawaii|maine|new|york|hampshire|zealand|orleans|jersey|guinea|brunswick|texas|vermont|virginia|amsterdam|athens|barcelona|beijing|berlin|boston|brooklyn|brussels|cairo|chicago|delhi|dublin|edinburgh|florence|geneva|hong|kong|istanbul|jerusalem|kyoto|lisbon|london|madrid|manhattan|moscow|mumbai|munich|naples|oxford|paris|philadelphia|pompeii|prague|rome|san|francisco|santorini|seattle|seville|shanghai|singapore|stonehenge|stockholm|sydney|tokyo|toronto|venice|vienna|washington|yellowstone|yosemite|everest|fuji|kilimanjaro|niagara|nile|amazon|thames|seine|sahara|mars|venus|jupiter|saturn|mercury|neptune|uranus|pluto|christmas|halloween|thanksgiving|easter)$/i
// Words that are never in a plain subject: who or which is meant, what to do, what for, and where on a slate.
const NEVER = new RegExp(String.raw`^(?:${[
  'i|me|my|we|us|our|you|your|he|she|his|her|it|its|they|them|their|this|that|these|those|which|who|whose|what|where|when|while|how|each|every|everything|everyone|all|both|any|anything|something|same|other|another|next|previous',
  'an?|the|for|to|from|into|onto|behind|above|below|beside|besides|beneath|between|inside|outside|around|across|instead|replacing|but|or|so|as|if|then|also|plus|not|without|using|like|than|just|only|here|there|now|please',
  'add|put|place|insert|drop|use|make|set|turn|paste|attach|give|show|showing|tell|write|explain|describe|label|draw|create|build|replace|change|crop|resize|move|link|send|save|copy|download|summari[sz]e|compare|list|remove|delete|edit|trace|animate|rotated?|flip|flipped|framed|resized|centered|centred|enlarged?|zoom|zoomed|blur|recolou?r|colou?r|colou?red|could|can|would|should|will|must|have|has|is|are|was|be',
  'title|titles|subtitle|header|heading|headline|footer|caption|captions|captioned|page|pages|slide|slides|section|sections|cover|top|bottom|middle|center|centre|left|right|corner|side|margin|background|backdrop|foreground|text|note|notes|card|cards|step|steps|slate|slates|board|boards|canvas|column|row|grid|layer|frame|lane|selection|selected',
  'team|teams|teammates?|staff|employees?|members?|classmates?|attendees|competitors?|colleagues?|coworkers?|office|company|logo|logos|login|log-in|signup|sign-up|screen|screens|screenshots?|site|website|app|dashboard|homepage|product|products|customers?|clients?|org|organization|chart|charts|graph|graphs|diagram|diagrams|plan|plans|roadmap|report|sales|revenue|budget|project|projects|meeting|meetings|profile|avatar|me|myself',
  'ceo|cto|cfo|coo|cmo|cio|vp|hr|boss|manager|managers|director|directors|founder|founders|intern|interns|account|accounts|q[1-4]|agenda|agendas|invoice|invoices|receipt|receipts|invitation|invitations|invite|invites|persona|personas|wireframes?|mock-?ups?|prototypes?|kanban|retros?|retrospective|okrs?|kpis?|mom|mum|mommy|dad|daddy|grandma|grandpa|icon|icons|emoji',
  'vertically|horizontally|diagonally|sideways|upside|centrally|twice|once|again|today|tonight|tomorrow|yesterday|later|soon|opacity|opaque|translucent|see-through|sepia|wide|wider|taller|narrower|rounded|cropping|inserted|added|placed|pasted|dropped|attached|thats|whats|theres|ours|yours|theirs|hers|please',
  'untitled|unnamed|unlabell?ed|unused|missing|duplicate|duplicated|duplicates|broken|blank|empty|uploaded|attached|existing|current|recent|latest|new|newer|newest|older|oldest|big|bigger|biggest|large|larger|largest|small|smaller|smallest|tiny|huge|low|high|size|sized|low-res|high-res|lowres|hires|hi-res|resolution|quality|blurry|pixelated|sharp|sharper|clearer|better|best|nicer|nicest|prettier|cuter|funnier|brighter|darker|lighter|simpler|first|last|similar|matching|different|relevant|suitable|appropriate|random|cool|perfect|transparent|cropped|png|jpe?g|gif|svg|webp|ai|generated',
].join('|')})$`, 'i')

// A first name typed in lower case ("find pictures of bob") is somebody the person knows, as "Bob" is. Names that are as often a
// plant, a color, a month or a place ("rose", "ivy", "florence") are not here.
export const FIRST_NAMES = new Set(`
  aaron abby abdul abigail adam adele aditya adrian agnes ahmed aidan aiden aisha akira alan alana albert alberto alejandro alex alexa alexander alexandra alexis alfie alfred ali alice alicia alina
  alison allan allen allie allison alma alyssa amanda amelia amina amir amit amy ana anders andre andrea andreas andrei andrew andy angela angelina angie anika anil anita anjali ann anna anne annie
  anthony antoine anton antonio anya archie ari ariana arjun arnold arthur arturo arun ashley ashton audrey ava avery ayesha aziz barbara barry bart beatrice becca becky belinda bella ben benjamin
  bernard bernie bert beth bethany betsy betty beverly bianca bilal billy bjorn blake bob bobby bonnie brad bradley brandon brayden brenda brendan brent brett brian brianna bridget britney brittany
  bruce bruno bryan bryce caitlin caleb calvin cameron camila candice carl carla carlos carmen carol caroline carrie casey cassandra cassie catherine cathy cecilia cedric celia celine chandra charlene
  charles charlie charlotte chelsea cheryl chloe chris chrissy christa christina christine christoph christopher chuck cindy claire clara clarence claudia clive clyde cody colin colleen connie connor
  conor corey cory craig cristina curtis cynthia daisuke damian damien damon dan dana daniel daniela danielle danny daphne daria darius darla darlene darrell darren dave david dean deb debbie deborah
  debra deepak deirdre denis denise dennis derek derrick desmond devin devon diana diane dianne diego dimitri dina dirk dmitri dmitry dominic donald donna doris dorothy doug douglas duncan dustin dwayne
  dwight dylan ed eddie edgar edith eduardo edward edwin eileen elaine elena eli elias elijah elisa elizabeth ella ellen ellie elliot elliott elsa elsie emil emilia emilio emily emma emmanuel enrique
  eric erica erik erika erin ernest ernesto ernie esteban esther ethan eugene eva evan eve evelyn fatima felicia felipe felix fernanda fernando fiona frances francesca francesco francis francois fred
  freddie frederick frida fritz gabriel gabriela gabrielle gareth gary gavin geoff geoffrey george gerald gerard gertrude gianni gina giovanni giulia gladys glenda glenn gloria gordon graham greg
  gregory greta gretchen guillermo gustavo gwen hailey hana hank hannah hans harold harriet harris harry harvey hassan hector heidi helen helena helene henri henrik henry herbert herman hiro hiroshi
  howard hugh hugo ian ibrahim ida igor imran ines ingrid irene irina isaac isabel isabella isabelle isaiah ishaan ivan jack jackie jackson jacob jacqueline jacques jaime jake jamal james jamie jane
  janet janice jared jasmin jason javier jayden jean jeanette jeanne jeff jeffrey jen jenna jennifer jenny jeremiah jeremy jerome jerry jess jesse jessica jessie jill jillian jim jimmy jo joan joanna
  joanne joaquin joe joel joey johan johann johannes john johnny jon jonah jonas jonathan jorge jose josef joseph josephine josh joshua joyce juan juana juanita judith judy jules julia julian juliana
  julie julio justin kai kaitlyn kamal karen karim karina karl karla kate katelyn katherine kathleen kathryn kathy katie katrina kavita kayla keiko keith kelly kelsey ken kendra kenji kenneth kenny
  kerry kevin khalid kim kimberly kiran kirsten kirsty klaus kris krista kristen kristin kristina kumar kurt kyle lakshmi lana larry lars laura lauren laurence laurie lawrence leah lee leila lena lenny
  leo leon leonard leonardo leslie lewis liam lila linda lindsay lindsey lisa liz lizzie logan lois lola lorenzo lori lorraine louis louisa louise lucas lucia lucy luigi luis luisa luke lydia lynn
  mackenzie maddie madeleine madeline madison maggie mahmoud malcolm malik mandy manuel marc marcel marcia marco marcos marcus margaret margarita maria mariam mariana marie marilyn mario marion marissa
  marjorie marlene marta martha martin martina marvin mary maryam mateo mathew matt matteo matthew matthias maureen maurice maurizio max maxine maya megan mehmet mei melanie melinda melissa meredith mia
  michael michele michelle miguel mikael mike mikhail mila mildred milo mina ming miranda miriam misha mitch mitchell mohamed mohammad mohammed moira molly mona monica monique morgan muhammad muriel
  myra nadia nadine nancy naomi natalia natalie natasha nate nathan nathaniel neal ned neil nell nia nicholas nick nicola nicolas nicole nigel nikhil nikita nikki nikola nina noah noel noor nora norma
  norman octavia oleg olga oliver olivia omar oscar otto owen pablo paige pam pamela paola paolo patricia patrick patty paul paula pauline pavel pedro peggy penelope percy pete peter petra phil philip
  philippa phillip phoebe phyllis pierre piotr polly prakash preston priya quentin rachel rafael rahul raj rajesh ralph ramon randy raphael raquel rashid raul ravi raymond rebecca reggie regina renata
  rene renee rhonda ricardo richard rick ricky rita rob robbie robert roberta roberto rodrigo roger rohan roland ron ronald ronan ronnie rosa rosalind rosemarie rosie ross roxanne roy ruben rudy rupert
  russell ruth ryan sabrina sadie sally salma sam samantha samir samuel sandeep sandra sanjay santiago sara sarah saul scott sean sebastian serena serge sergei sergey sergio seth shane shannon sharon
  shaun shawn sheila shelley sheryl shirley sid sidney silvia simon simone sofia sonia sonya sophia sophie stacey stacy stan stanley stefan stefano stella steph stephan stephanie stephen steve steven
  stuart sue sunil suresh susan susana susie suzanne sven svetlana sylvia tamara tammy tanya tara tariq tasha tatiana ted terence teresa teri terrence terry tess tessa thea theo theodore theresa thomas
  tiffany tim timothy tina tobias toby todd tom tomas tommy toni tony tracey traci tracy travis trevor tricia trisha tristan troy tyler ursula valentina valerie vanessa vera vernon veronica vicky victor
  victoria vijay vikram vince vincent vivian vladimir wanda warren wayne wei wendy wes wesley whitney wilfred wilhelm william willie winston xavier yan yasmin yolanda yosef yuki yuri yusuf yvette yvonne
  zach zachary zack zara zeynep zoe
  ada agnieszka alvaro annette annika aurelie ayse begona benoit bjarne brigitte clement elodie gokhan gonzalo gunter gunther gyorgy hakan heinrich istvan jiri joao jorg jurgen katarzyna laetitia
  laszlo lukasz malgorzata milos monika nuria ondrej oystein pawel rocio soren stephane thibault tomasz ulrich uwe vaclav wolfgang zoltan
`.trim().split(/\s+/))
// Things, places and people everybody knows that are called by a first name, with or without capitals.
const NAMED_THING = /^(?:billy goats?|tom ?cats?|jack rabbits?|jack russells?(?: terriers?)?|jack pines?|jack o lanterns?|joshua trees?|harris hawks?|victoria falls|lake victoria|saint bernards?|st bernards?|king charles spaniels?|christmas carols?|noah(?: s)? ark|maya (?:temples?|pyramids?|ruins)|chelsea boots?|morgan horses?|black eyed susans?|mona lisa|george washington|san diego|san antonio|santiago|madison|charlotte)$/i
const wellKnown = (words) => NAMED_THING.test(words.join(' '))
// Names that are also a word: a name only when nothing else is said ("pictures of mark", but "a will and testament").
const NAME_ALONE = /^(?:bill|chad|clark|don|drew|frank|gene|grant|jan|juliet|mark|miles|pat|rob|romeo|will)$/i
/** Whether these words name somebody, with or without capitals. */
export const somebody = (words) => (words.some((word) => FIRST_NAMES.has(word.toLowerCase())) && !wellKnown(words)) || (words.length === 1 && NAME_ALONE.test(words[0]))

const WORD = /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u
const ARTICLE = /^(?:a|an)$/i
const LINK = /^(?:in|on|at|by|with|under|over|near|of|and)$/i
// "New" before one of these is part of a name.
const NEW = /^(?:York|Zealand|Orleans|Mexico|England|Hampshire|Jersey|Delhi|Guinea|Brunswick)$/
// After "with a", "in a", "and a": what is done to a picture, not what is in one ("a border collie" is a dog; "of mine" is not a mine).
const DRESSING = /^(?:borders?|outlines?|strokes?|shadows?|glow|tints?|filters?|gradients?|effects?|watermarks?|stickers?|banners?|corners?|angles?|circles?|squares?|ovals?|ellipses?|triangles?|rectangles?|hexagons?|polygons?|diamonds?|hearts?|stars?|shapes?|bubbles?|mine)$/i
// One to three plain words. "New York" is a name, "a new logo" is not a plain subject.
const nouns = (words) => words.length > 0 && words.length < 4 && words.every((word, i) => WORD.test(word) && !LINK.test(word)
  && (!NEVER.test(word) || (word === 'New' && NEW.test(words[i + 1] ?? ''))))
const capital = (word) => /^\p{Lu}/u.test(word)
const landmark = (words) => nouns(words) && words.every(capital) && words.some((word) => LANDMARK.test(word))
// Nobody's name in it: no capitals, a place, or what a thing is like ("Victorian houses"). After "a" a capital is only how it was typed.
// After "a" the first word is a thing ("a billy goat"), and a later one may still be a name ("a dog named bob").
const plain = (words, article = false) => nouns(words) && (wellKnown(words) || plainWords(words, article))
const plainWords = (words, article) => !(article ? somebody(words.slice(1)) : !landmark(words) && somebody(words)) && (article || landmark(words) || words.every((word, i) => !capital(word) || PLACE.test(word)
  || (/(?:ese|ish|ian|ean|ican|tch)$/.test(word) && i < words.length - 1 && !capital(words[i + 1]))))
// "a small dog", "a new moon": how big a thing is, before the thing. "small dogs" may be about the pictures themselves.
const SIZE = /^(?:small|tiny|big|large|huge|new)$/i

// The subject as it is searched for, or null when it is more than a plain one.
function wordsOf(text) {
  const said = String(text ?? '').trim().replace(/^["']|["']$/g, '').split(/\s+/)
  const the = /^the$/i.test(said[0])
  const article = ARTICLE.test(said[0])
  let words = the || article || /^some$/i.test(said[0]) ? said.slice(1) : said
  if (the && KNOWN.test(words.join(' '))) return words.join(' ')
  if (article && words.length > 1 && SIZE.test(words[0])) words = words.slice(1)
  const at = words.findIndex((word) => LINK.test(word))
  const subject = at < 0 ? words : words.slice(0, at)
  const rest = at < 0 ? [] : words.slice(at + 1)
  const link = at < 0 ? '' : words[at].toLowerCase()
  if (the) {
    // "the Eiffel Tower", "the Great Wall of China"; "the Tower" alone may be anybody's
    const named = landmark(subject) && (at < 0 ? subject.length > 1 : link === 'of' && nouns(rest) && rest.every(capital))
    return named ? words.join(' ') : null
  }
  if (!plain(subject, article)) return null
  if (at >= 0) {
    // "on a river", "in the snow", "of old Paris", "in New York", "and dogs"
    const last = ARTICLE.test(rest[0] ?? '') ? rest.slice(1) : rest
    const known = /^the$/i.test(rest[0] ?? '') && KNOWN.test(rest.slice(1).join(' '))
    const fits = known ? link !== 'and'
      : link === 'and' ? plain(last) && last.length === 1
        : link === 'of' ? plain(last)
          : last !== rest ? plain(last, true) : /^(?:in|at|on)$/.test(link) && plain(last) && last.some(capital)
    if (!fits || last.some((word) => DRESSING.test(word))) return null
  }
  return words.join(' ')
}

/** "find a picture of a lighthouse" → { query: 'lighthouse' }; "find pictures" → { query: '' }; anything else null. */
export function matchPictures(text) {
  const said = String(text ?? '').trim().replace(/\s*[.?!]+$/, '')
  if (ANY.test(said)) return { query: '' }
  const as = (query, kind) => (query ? { query: /^painting/i.test(kind) && !/\bpaintings?\b/i.test(query) ? `${query} painting` : query } : null)
  const of = OF.exec(said)
  if (of) return as(wordsOf(of[2]), of[1])
  const named = NAMED.exec(said)
  return named ? as(wordsOf(named[1]), named[2]) : null
}

export const PICTURE_ROWS = Object.freeze([
  {
    intent: 'pictures.find',
    // a slate is open: the picture goes on it. Where this page has no picture search (student) the request goes to the agent.
    match: (text, ctx) => {
      const args = ctx?.shareId === null || ctx?.student === true || !museumPicturesHere() ? null : matchPictures(text)
      return args ? { args } : null
    },
    actionId: 'pictures.search',
    card: 'pictures',
    mcpTool: null,
    personOnly: true,
    personOnlyReason: 'Choosing a picture is by eye, so the person presses the one they want. An agent on the API calls pictures.search and slates.addPicture.',
    // (read when a guest asks: what the server says of its plans comes with the slate)
    get guestReason() { return guestPicturesHere() },
    // said before the search has an answer; the card puts what came of it in its place (PicturesCard.jsx onReply)
    reply: ({ query }) => (query ? `Looking for public domain and CC0 pictures of ${query}.` : 'Find a public domain or CC0 picture, and press it to add it.'),
  },
])
