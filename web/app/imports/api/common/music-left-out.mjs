// What somebody wants of the music, and what they want left out: two lists, never one. "Calm, but no drums" is calm, and drums
// are what stays away; read as one list of moods it would order the drums. People say no in many ways ("without", "anything
// but", "I can't stand", "drums? no thanks", "sin", "kein"), so a word that says no is looked for first, and then how far it
// reaches: "no drums, bass or piano" is all three, "no drums, soft piano" is one of each. Where that can't be told, nothing is
// guessed: `ask` holds what has to be asked, and nobody buys anything before it is answered.
//
//   sortOut(text) → { want, out: [{ word, how }], only, gaps, missed, ask: null | [words], when }
//     want      the words that are wanted, in phrases, still to be read by music-wish.mjs
//     how       'no' (without drums), 'not' (not sad), 'too' (not too fast), 'less' (less bass)
//     only      nothing but what is named ("just piano")
//     gaps      why something they did ask for was taken out before (GAPS)
//     missed    a word nobody here knows stood among those that say no
//     when      they said when something should play ("drums only at the end"): that can't be ordered, so it is asked about
// Only words of music-words.mjs come out of it, so what is left out is as safe to send as what is wanted.
import { oneWord, wordOf } from './music-words.mjs'

// signs that no text has: each stands for one way of saying it
const NO = '\uE001', TOO = '\uE002', LESS = '\uE003', ASK = '\uE004', WANT = '\uE005', POST = '\uE006', ONLY = '\uE007', INSTEAD = '\uE008', MUCH = '\uE00A', TOOW = '\uE00B', ONE = '\uE00C', BAD = '\uE00D', FEW = '\uE01A', WHEN = '\uE01B', END = '\uE00E'
/** Something music-wish.mjs has taken out already (a voice, a name, a big drop), by why. Behind a no it is what they wanted; anywhere else it has to be told. */
export const GAPS = Object.freeze(Object.fromEntries(['voices', 'drops', 'loud', 'genre', 'artist', 'private', 'orders', 'name'].map((why, k) => [why, String.fromCharCode(0xE010 + k)])))
const WHY = Object.fromEntries(Object.entries(GAPS).map(([why, sign]) => [sign, why]))
const re = (text, flags = 'gi') => new RegExp(text.replace(/\s*\n\s*/g, ''), flags)
const NOT = String.raw`(?:(?:do|does|did|would|should|could|can|must|need|might|is|are|was|were|has|have|ai|wo|ca|sha)n'?t|cannot|(?:do|does|did|would|should|could|can|will|must|need|may|might|is|are|was|were|has|have|to) not|never|not)`
/** Verbs that say of a sound whether it is wanted. After "don't", any other verb is not understood. */
const VERB = String.raw`(?:want(?:ed|s)?|need(?:ed)?|like|love|enjoy|us(?:e|ing)|add(?:ing)?|put|includ(?:e|ing)|play(?:ing)?|hav(?:e|ing)|mak(?:e|ing)|giv(?:e|ing)|hear(?:ing)?|be|being|get|bring|prefer|care for|stand|tolerate|bear|take|choose|pick|contain|feature|feel|sound|go|appreciate|wish|think|see|let|do|try|fancy|dig)`
const FILL = String.raw`(?:\s+(?:to|me|us|it|this|that|any|the|music|be|have|hear|use|add|put|sound|feel|play|include|get|see|make|in|for|really|even|there|of|too much use of)\b)*`
const LEAVE = String.raw`(?:leav(?:e|ing) out|remov(?:e|ing)|skip(?:ping)?|omit(?:ting)?|drop(?:ping)?|cut(?:ting)?|los(?:e|ing)|avoid(?:ing)?|exclud(?:e|ing)|mut(?:e|ing)|kill(?:ing)?|get(?:ting)? rid of|tak(?:e|ing) (?:out|away)|turn(?:ing)? (?:off|down)|hat(?:e|ing)|dislik(?:e|ing)|limit(?:ing)?|reduc(?:e|ing)|leav(?:e|ing))`
const AWFUL = String.raw`(?:annoying|awful|terrible|horrible|boring|ugly|irritating|distracting|disturbing|cheesy|tacky|corny|overused|unwanted|unnecessary|unpleasant|obnoxious|grating|lame|cringe|cringy|cringey|ridiculous|the worst|nasty|dreadful|tedious|too much(?=\s*(?:[,.;!?]|$))|not (?:wanted|needed|necessary|required|allowed|welcome|ok|okay|good|nice|great|my thing|for me|for us|appropriate|suitable|fitting|an option|desired)|a no(?:[- ]go)?|forbidden|banned|prohibited|out of the question|no good)`

/** What spoils something: "drums would ruin it". */
const RUIN = String.raw`(?:ruin|spoil|wreck|destroy|overpower|overwhelm|clash with|distract from|get in the way(?: of)?)`, RUINS = String.raw`(?:ruins?|spoils?|wrecks?|destroys?|overpowers?|overwhelms?|clash(?:es)? with|distracts? from)`
const THING = String.raw`(?:it|this|that|them|me|us|everything|everyone|things|all of it|(?:the|my|our|your) (?:whole )?\p{L}+)`
/** Verbs and words of praise: "piano would fit" is no complaint. */
const GOOD = /^(?:fits?|works?|suits?|helps?|brings?|makes?|gives?|soothes?|calms|lifts?|carr(?:y|ies)|great|perfect|ideal|wonderful|good|awesome|amazing|fantastic|excellent|fine|best|better|superb|welcome|cool|right|important|essential|musts?|must-have|needed|favorites?)$/i
/** A time in the piece, with what leads to it: "only at the end", "come in later". A part of a day is a mood: "at the end of a long day". */
const PART = String.raw`(?:the )?(?:very )?(?:(?:last|first|second|third|final|opening|closing) (?:part|half|bit|minutes?|seconds|section|slide|step|quarter|third)|end|ending|start|beginning|middle|intro|introduction|outro|finale)`
const AT = String.raw`(?:,?\s*\b(?:but|and|then|only|just|not|comes?|coming|kicks?|enters?|starts?|starting|fades?|joins?|sets?)\b)*(?:\s+(?:in|out|up))?\s*\b(?:(?:only |just )?(?:at|in|near|towards?|until|till|before|after|from|by)\s+${PART}\b(?!\s+of\s+(?:(?:the|an?|my|our|this|one)\s+)?(?:\p{L}+\s+)?(?:day|week|month|year|night|evening|shift|road|trip|journey|tunnel|world|season|spring|summer|autumn|fall|winter)\b)|later(?: on)?(?=\s*(?:[,.;!?]|$))|at first\b(?!\s+(?:light|glance|sight|snow))|half ?way(?: through| in)?\b|to (?:start|begin) with\b)`
const LITTLE = String.raw`a (?:few|little(?: bit of)?|bit of|(?:hint|touch|dash|pinch|whisper|trace|tad) of)`

const many = (word) => (/^(?:drum|beat|string|synth)$/i.test(word) ? `${word}s` : word)
/** In this order: what is found first is no longer there for the next. */
const CUES = [
  [/(\p{L})'s (?=not\b)/giu, '$1 is '], [/[👎❌✗✘✖🚫]/gu, ` ${ASK} `], [/[👍✅✓✔]|\byes\b/giu, ' , '],
  // when it should play, and "why not", which is a yes after a question
  [/\bfrom (?:the )?(?:very )?(?:start|beginning) (?:to|till|until) (?:the )?(?:very )?(?:end|finish)\b|\b(?:until|till|to) the (?:very )?end\b/gi, ' '], [re(AT, 'giu'), ` ${WHEN} `], [/(?:\b(?:sure|ok|okay|yeah),?\s+)?\bwhy not\b(?=\s*(?:[,.;!?]|$))/gi, ' '],
  // few of it, or as little as can be
  [/\b(?:not )?too few\b/gi, 'more'], [/\b(?:with )?as (?:few|little)\s+((?:[\p{L}'-]+\s+){1,3}?)as (?:possible|(?:you|we) can|can be)\b/giu, `${LESS} $1`], [re(String.raw`\b(?:with )?(?:only|just) ${LITTLE}\b`), LESS],
  [re(String.raw`\b(?:with )?${LITTLE}\s+(?=(?:(?!more\b|less\b)\p{L}+\s+)?(?:drums?|percussion|beats?|bass)\b)`, 'giu'), `${LESS} `], [/(?<!\b(?:a|the|these|those|every|next|last|not|so|very)\s)\bfew(?=\s+\p{L})(?!\s+(?:\p{L}+\s+)?(?:notes?|chords?|tones?|sounds?|layers?|melod(?:y|ies))\b)/giu, LESS],
  // the ones that look like a no and are none, or are two of them
  [re(String.raw`\b(?:don'?t|do not|never) forget(?: about| to (?:add|use|include|put in|have))?\b`), WANT],
  [re(String.raw`\bnot (?:only|just|merely|simply)\b(?=[^.;!?]*\bbut\b)`), WANT], [re(String.raw`\bbut also\b`), ' and '],
  [re(String.raw`\b(?:nothing|no (?:other )?(?:instruments?|sounds?)) (?:but|except(?: for)?|other than|else (?:but|than)|besides|apart from)\b`), ONLY],
  [re(String.raw`\bno matter (?:what|how)\b|\bno (?:worries|rush|hurry|pressure|offen[cs]e|big deal)\b|\bless is more\b|\bif (?:possible|you (?:can|could|like|want|please|don'?t mind))\b|\bnever ?mind\b(?=\s*(?:[,.;!?]|$))|\blast but not least\b|\bno[ -](?:frills|nonsense|fuss|strings attached)\b|\bnothing (?:fancy|special|crazy|complicated)\b`), ' '],
  [re(String.raw`\bwith (?:or|and) without\b|\bwith\/without\b|\bnot without\b|\bnever without\b|\b(?:no|not|nothing) (?:less|fewer) than\b|\bno more than\b|\bno less\b|\bno (?:problems?|issues?|objections?) (?:with|to)\b|\bnothing (?:wrong|bad) with\b|\bnothing against\b|${NOT} mind\b|\bca(?:n'?t|nnot) (?:get enough|go wrong|live without|do without|have enough|beat|resist|wait)\b|\bwhy (?:not|no)\b|\bno doubt\b|\bnot (?:sure|certain|necessarily|always|yet|all|every\w*|opposed|against|bad|afraid|enough)\b|\bor not\b|\bif not\b|\bwhether\b|\bunless\b|\bif there\b|\b(?:don'?t|can'?t|won'?t|aren'?t|isn'?t|couldn'?t|wouldn'?t|shouldn'?t|didn'?t) (?:you|we|they|it|there|i)\b|\bnot only\b|\bnot just\b|\bbesides\b|\bdo (?:i|we) (?:need|want)\b|\bmaybe not\b|\bperhaps not\b|\benough\b(?! (?:of|with|the)\b)`), ASK],
  [re(String.raw`\b(?:${NOT}|without|no)\s+(?:ever |to |completely |totally |fully |just )?${LEAVE}\b`), ASK],
  // "drums? rather not", "drums would ruin it"
  [re(String.raw`(?:\?\s*|,\s*|\s-+\s*|\s)(?:(?:(?:i|we)(?:'d| would)? )?(?:rather|better|preferably|ideally|hopefully|definitely|absolutely|certainly|please|really|actually)\s+not|(?<=[?,-]\s*)not (?:really|today|this time|at all))\b(?=\s*(?:[,.;!?]|$))`), POST], [/\b(?:rather|better|preferably|ideally) (?=(?:no|not|without)\b)/gi, ' '],
  [re(String.raw`(?:\b(?:would|will|could|might|may|can)|'(?:d|ll))\s+(?:(?:just|only|totally|completely|really|probably|also|always)\s+)*${RUIN}\b(?:\s+${THING}(?![\p{L}'-]))?|\b${RUINS}\s+${THING}(?![\p{L}'-])|\btakes? over\b|\bgets? in the way\b(?:\s+of\s+${THING}(?![\p{L}'-]))?`, 'giu'), BAD],
  [/\b(?:hell|heck|god|oh|absolutely|definitely|certainly|please),? (?=(?:no|nope|not|never)\b)/gi, ' '], [/^\s*(\p{L}+) over (\p{L}+)\s*$/giu, `$1 ${ASK} $2`],
  // one for the other: "replace the piano with strings", "rather guitar than piano"
  ...[['replac(?:e|ing)', 'with|by'], ['swap(?:ping)?|exchang(?:e|ing)|trad(?:e|ing)', 'for|with'], ['chang(?:e|ing)|switch(?:ing)?|turn(?:ing)?', 'to|into']].map(([verb, for_]) => [re(String.raw`\b(?:${verb})\s+(?!to\b|into\b|up\b|down\b|off\b|on\b)(?:out\s+|from\s+)?((?:[\p{L}'-]+\s+){1,4}?)(?:${for_})\b`, 'giu'), (_, one) => (/\b(?:it|this|that|music|sound|song|mood|vibes?|feel|feeling|tempo|tone|atmosphere|style|key|energy|speed)\s*$/i.test(one) ? ' ' : `${NO} ${one} ${WANT}`)]), [/\bsubstitut(?:e|ing)\b/gi, ASK],
  [/\brather\s+((?:[\p{L}'-]+\s+){1,4}?)than\b/giu, `$1 ${INSTEAD}`], [/\bprefer\s+((?:[\p{L}'-]+\s+){1,3}?)to\b(?!\s+(?:have|hear|use|be|not|keep|go|get|avoid|skip|leave|sound|feel)\b)/giu, `$1 ${INSTEAD}`], [/\bmore\s+((?:[\p{L}'-]+\s+){1,3}?)than\b/giu, `more $1 ${LESS}`],
  // "drums? No thanks."
  [re(String.raw`(?:\?\s*|,\s*|\s-+\s*|\s)(?:no|nope|nah),?\s+(?:thanks?|thank you|way)\b(?!\s+to\b)|(?:\?|\s-+)\s*(?:no|nope|nah|never|not)\b(?=\s*(?:[,.;!?]|$))`), `${POST}`],
  [re(String.raw`(^\s*)(?:no|nope|nah),?(?: (?:thanks?|thank you|way|problem))?\s*[,.;!]\s*`), '$1'],
  [re(String.raw`,?\s*\b(?:and |with )?(?:nothing else|no other (?:instruments?|sounds?)|no others|nothing more)\b`), ` ${END}`],
  [re(String.raw`\b(?:all|everything|anything|whatever|any\w* \w+|every \w+)\s*,?\s+(?:but|except(?: for)?|other than|besides|apart from|aside from|save for|bar|minus|without)\b`), NO],
  // the other way about: "leave the drums out", "drums must go", "the piano is annoying", "drum-free"
  [re(String.raw`\b(?:leav(?:e|ing)|tak(?:e|ing)|cut(?:ting)?|keep(?:ing)?|turn(?:ing)?|switch|strip|kick|throw|filter|fade|put)\s+((?:[\p{L}'-]+\s+){1,5}?)(?:out|off|away|aside)\b(?:\s+of\b)?`, 'giu'), `${NO} $1${END}`],
  [re(String.raw`\b(?:is|are|was|were|sounds?|feels?|gets?|seems?)\s+(?:(?:way|far|a bit|a little|much)\s+)?(?:too (?:much|many|heavy|strong|prominent|dominant|present|busy|noisy|${GAPS.loud})|overpowering|overwhelming)(?=\s*(?:[,.;!?]|$))`), FEW],
  [re(String.raw`\b(?:(?:is|are|was|were|sounds?|feels?|gets?|seems?)\s+)?(?:(?:so|too|really|very|just|a bit|quite|rather|always|simply|totally)\s+)*(?:${AWFUL}|sucks?|stinks?)(?![\p{L}'-])`, 'giu'), BAD],
  [re(String.raw`\b(?:(?:has|have|need|needs|ought) to|must|should|can|could) (?:go(?: away)?|leave|disappear|stay (?:out|away)|be (?:left out|removed|gone|cut|dropped|avoided))\b|\b(?:annoys?|bothers?|bores?|irritates?|distracts?|hurts?|disturbs?|kills?) (?:me|us|my|our|people|everyone|the audience)\b|\b(?:drives?|makes?|gives?|gets?|puts?) (?:me|us|my|our|people|everyone|him|her|them)\s+(?:${'crazy|mad|nuts|nervous|sick|angry|sleepy|tired|a headache|headaches|off|down|cringe|uncomfortable|anxious'})\b`), BAD],
  [re(String.raw`(?<!-)\b(?:(?:is|are)\s+)?(?:out|off)\b(?=\s*(?:[,.;!?]|$))`), BAD],
  [/(?<![\p{L}-])(\p{L}+)-free\b/giu, (_, one) => `${many(one)} ${ONE}`], [/\b(drum|beat|bass|percussion|rhythm|piano|guitar|synth|string)s?(?:less| free)\b/gi, (_, one) => `${many(one)} ${ONE}`], [/\b(?:non|anti)[- ](\p{L}+)/giu, (all, one) => (oneWord(one) ? `${one} ${ONE}` : all)], [/\bno-(?=\p{L})/giu, `${NO} `],
  // less of it
  [re(String.raw`\b(?:too|so|that|all that|very) (?:much|many)(?: of)?\b|\ba lot of\b(?<=\bnot a lot of)`), MUCH],
  [re(String.raw`\bnot (?:much|many)\b|\b(?:hardly|barely|scarcely)(?: any)?\b|\bvery (?:little|few)\b|\bfewer\b|\bless(?: of)?\b|\breduc(?:e|ing)\b|\b(?:tone|dial|cut|bring|take) (?:it )?(?:down|back)(?: on)?\b|\bturn(?:ing)? down\b|\bgo easy on\b|\beasy on\b|\blight on\b|\bdecreas(?:e|ing)\b`), LESS],
  // plain no
  [re(String.raw`\b${NOT}(?: (?:really|just|ever|even|particularly|actually|want|to|please|personally|absolutely))*\s+${VERB}\b${FILL}`), NO],
  [re(String.raw`\bnot\s+(?:(?:so|too|overly|as|that|all that|very|super|extremely|particularly|really|terribly|quite|especially)\s+)+(?!${MUCH})`), `${NO} ${TOOW} `],
  [re(String.raw`\b(?:do|does|did|would|could|should|must|wo|ca|sha|might|need)n'?t\b|\bcannot\b|\b(?:do|does|did|would|could|should|will|must|can|might|may) not\b`), ASK],
  [re(String.raw`\b(?:i |we )?(?:ca(?:n'?t|nnot) stand|hat(?:e|es|ed|ing)|dislik(?:e|es|ing)|detest|loathe|despise)\b|\b(?:no|not an?|not (?:really )?(?:a )?(?:big |huge )?)\s*fan of\b|\bnot (?:into|keen on|in the mood for|interested in|about)\b|\ballergic to\b|\b(?:sick|tired|bored|weary) (?:of|with|by)\b|\bfed up with\b|\b(?:i'?m|i am|we'?re|we are) (?:so )?over\b|\benough (?:of|with|the)\b|\b(?:something|anything|music) other than\b|\bother than\b|\b(?:the )?(?:opposite|reverse|contrary) of\b|\bfar from\b|\bunlike\b|\bno need (?:for|of|to have)\b|\bno longer\b|\bno more\b|\bnothing(?: too)?(?: like| with| about)?\b|\bnobody\b|\bno[ -]?one\b|\bneither\b|\bnone(?: of)?(?: that| the| this)?\b|\bfree (?:of|from)\b|\bdevoid of\b|\blacking\b|\bwith no\b|\bwith zero\b|\bwithout(?: any| the)?\b|\bw\/(?:o|out)\b|\bsans\b|\bminus\b|\bzero\b|\bavoid(?:s|ing)?\b|\bskip(?:ping)?\b|\bomit(?:ting)?\b|\bexclud(?:e|ing)\b|\bexcept(?: for)?(?: (?:no|not|without|any))?\b|\bapart from\b|\baside from\b|\bleav(?:e|ing) (?:out|off|away|aside)\b|\bcut(?:ting)?(?: out)?\b|\bremov(?:e|ing)\b|\bdrop(?:ping)?\b|\bditch(?:ing)?\b|\blos(?:e|ing)\b|\bnix\b|\bban\b|\bkill\b|\bmute\b|\bkick out\b|\bscrap\b|\bscratch the\b|\bstrike the\b|\bget(?:ting)? rid of\b|\bdo(?:ing)? (?:away with|without)\b|\b(?:stay|steer|keep) (?:away|clear) (?:from|of)\b|\bhold the\b|\b(?:hold(?:ing)?|lay(?:ing)?|stay(?:ing)?|back(?:ing)?) (?:off|back)(?: (?:on|of|from))?\b|\brefrain(?:ing)? from(?: using| adding| playing)?\b|\bpass on\b|\bkeep(?:ing)? out\b|\bgo without\b|\bspare (?:me|us)(?: the)?\b|\btak(?:e|ing) (?:out|away)\b|\bturn(?:ing)? off\b|\bstop(?: with| using| playing| the)?\b|\bforbid\b|\breject\b|\bnever ?mind(?: the)?\b|\bunder no circumstances\b|\bby no means\b|\bin no way\b|\bon no account\b|\b(?:is|are|was|were|has|have|ai)n'?t\b|\bnope\b|\bnah\b|\bno\b|\bnot\b|\bnever\b`), NO],
  [re(String.raw`\b(prefer|like|want|choose|take|have)\s+((?:[\p{L}'-]+\s+){1,4}?)over\b`, 'giu'), `$1 $2 ${INSTEAD}`], [re(String.raw`\b(?:instead of|rather than|in place of|as opposed to)\b`), INSTEAD],
  // a complaint: "too dark", "a bit too fast"; "piano too" is "piano as well"
  [/\btoo\b(?=\s*(?:[,.;!?]|$))/gi, ' '], [/\btoo\b/gi, TOOW],
  // what comes after these is wanted
  [re(String.raw`\bjust\b(?=\s+(?:an?\s+|the\s+|some\s+)?(?:\p{L}+\s+)?(?:piano|guitar|strings?|synths?|harp|marimba|vibraphone|cello|violin|flute|rhodes|celesta|kalimba|organ|bells|drums|bass)\b)|\bsolo\b(?=\s+\p{L})|\bonly\b(?=\s+(?:an?\s+|the\s+|some\s+)?(?:\p{L}+\s+)?(?:piano|guitar|strings?|synths?|harp|marimba|vibraphone|cello|violin|flute|rhodes|celesta|kalimba|organ|bells|drums|bass)\b)`, 'giu'), ONLY],
  [re(String.raw`\bonly\b(?=\s*(?:[,.;!?]|$))`), END],
  [re(String.raw`\binstead\b(?=\s*(?:[,.;!?]|$))`), '\uE00F'],
  [re(String.raw`\b(?:but|just|only|instead|however|though|please (?:use|add|make|give|play)|keep(?:ing)?|(?:and |then )?(?:i|we)(?:'d| would)? (?:really |rather )?(?:want|like|love|prefer|need)|give (?:me|us)|make it|keep it|use|add|go for|go with|rather)\b`), WANT],
  // that leaves these: "at all", "whatsoever"
  [re(String.raw`\b(?:at all|whatsoever|any ?more|anywhere|ever|either|please|thanks|thank you)\b`), ' '],
]
const words = (text) => new Set(text.trim().split(/\s+/))
const strip = (word) => word.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const all = (text) => new Set([...words(text)].map(strip))
/** The same in other languages, word by word. */
const NO_ELSEWHERE = all(`sin sans ohne senza sem zonder utan uten uden bez без ilman tanpa walang bina nelkul brez fara χωρίς بدون بلا בלי ללא बिना
  kein keine keinen keinem keiner keinerlei nicht nichts nix nie niemals weder rien nulla niks nic ничего ingenting nada ningun ninguna ninguno nunca jamas tampoco evita evitar excepto pas aucun aucune jamais sauf eviter evite non niente nessun nessuno nessuna mai tranne eccetto
  nenhum nenhuma nao exceto geen niet nooit behalve inte ingen inga inget aldrig ikke intet nie zadnych zadnej не нет никаких никакой никакого кроме yok olmadan istemiyorum istemiyoruz istemem nahi nahin नहीं tidak jangan bukan huwag không khong fără ausser auch-nicht`)
const LESS_ELSEWHERE = all('menos moins weniger meno minder mindre mniej меньше'), TOO_ELSEWHERE = all('demasiado demasiada trop zu troppo demais te för zbyt слишком'), NOR = all('ni nor noch né nem ani ni')
const ELSEWHERE = [
  [/(?<![\p{L}])rien de plus(?![\p{L}])/giu, ' '],
  // "nichts außer Klavier" is only piano, and "lieber nicht" says no more than "nicht"
  [/(?<![\p{L}])(?:nichts\s+(?:anderes\s+)?(?:außer|ausser|als)|rien\s+(?:d'autre\s+)?(?:que|sauf)|nada\s+(?:m[aá]s\s+que|excepto|salvo)|nada\s+(?:al[eé]m\s+de|exceto)|nient'?e?\s*(?:altro\s+che|tranne)|niks\s+(?:anders\s+dan|behalve))(?![\p{L}])/giu, ONLY],
  [/(?<![\p{L}])(?:lieber|besser|bitte|mejor|plut[oô]t|liever|meglio)\s+(?=(?:nicht|nichts|kein\p{L}*|ohne|no|sin|pas|sans|niet|geen|zonder|non|senza)(?![\p{L}]))/giu, ' '],
  // "que no sea triste": that is no sea. And a minus or a "!" right before a word takes it away, as in a search
  [/(?<![\p{L}])(que(?:\s+no)?)\s+sean?(?![\p{L}])/giu, '$1'], [/(?<![\p{L}])no\s+sean?(?=\s+\p{L})(?!\s+(?:sounds?|waves?|noises?|or|and)\b)/giu, 'no'], [/(^|[\s,;(])(?:[-−]|!|≠\s?)(?=\p{L})/gu, `$1 ${NO} `], [/\s\/\s/g, ' , '],
  [/(?<![\p{L}])(?:todo|cualquier cosa|tudo|qualquer coisa)\s+menos(?![\p{L}])|(?<![\p{L}])tout\s+sauf(?![\p{L}])|(?<![\p{L}])alles\s+(?:außer|ausser|bis auf|nur nicht|bloß nicht|bloss nicht|behalve)(?![\p{L}])|(?<![\p{L}])tutto\s+tranne(?![\p{L}])/giu, NO],
  [/(?<![\p{L}])(?:ne|n')\s*(?:\p{L}+\s+){1,2}(?:pas|plus|jamais)(?![\p{L}])/giu, NO],
  [/(?:不要|不想要|没有|沒有|別用|别用|无|無(?!し)|不)/gu, ` ${NO} `], [/(?:なし(?:の|で)?|無し(?:の|で)?|抜き(?:の|で)?|はいらない|いらない|なく|嫌い|없이|없는|말고|빼고|싫어요?|싫다)/gu, ` ${POST} , `], [/[、，]|的(?!是)/gu, ' , '], [/[。！]/gu, '. '],
]

/** Moods that go one way: a list after "not sad" goes on with more of the same ("not sad, gloomy"), and ends at the other ("not sad, happy"). */
const WAYS = Object.entries({
  low: 'calm peaceful quiet soft gentle warm cozy mellow relaxed relaxing chill chilled easy dreamy sleepy soothing serene tranquil slow light airy smooth restful laid-back low-key unhurried comforting understated subtle',
  high: 'fast quick upbeat uptempo energetic energizing lively driving bouncy busy hurried brisk punchy exciting excited dynamic rapid swift speedy intense dramatic powerful vigorous peppy jumpy',
  gloom: 'sad dark gloomy moody melancholic melancholy somber spooky eerie creepy scary ominous sinister bleak tense suspenseful lonely tragic haunting mysterious sorrowful solemn brooding depressing heartbroken gothic anxious nervous uneasy',
  joy: 'happy cheerful bright joyful joyous playful fun funny sunny hopeful uplifting optimistic jolly merry silly goofy cute romantic sweet cheery positive',
}).map(([way, list]) => [way, words(list)])
const wayOf = (word) => WAYS.find(([, list]) => list.has(word.toLowerCase()) || list.has(word.toLowerCase().replace(/ier$/, 'y').replace(/er$/, '')))?.[0] ?? null

const TOKEN = /[\uE000-\uE01F]|r&b|[\p{L}\p{M}\d]+(?:['-][\p{L}\p{M}\d]+)*|[,:()/+&]|\s[-–—]+(?=\s)/giu
/** What music has anyway: "no sad vibes" is not sad. */
const META = /^(?:vibes?|moods?|feel(?:ings?|s)?|atmosphere|ambiance|ambience|tones?|tempos?|keys?|energy|tunes?|melod(?:y|ies))$/i
const SMALL = /^(?:it|them|this|that|those|these|one)$/i, SOME = /^(?:a|an|some|something|more|extra|plenty|lots)$/i, PLACE = /^(?:for|during|while|in|on|at|as|because|since|so|when|from|by|under)$/i
/** Of something that is not wanted these say nothing more: "no heavy bass" is no bass. */
const STRONG = /^(?:heavy|hard|harsh|big|huge|strong|noisy|busy|booming|thumping|pounding|banging|crazy|weird|cheap|fake|any|anything|everything|kinds?|sorts?|types?|elements?|instruments?|parts?|sections?|sample|samples)$/i
/** What a word does in a sentence that says no. */
function token(raw) {
  const sign = { [NO]: 'no', [INSTEAD]: 'no', [TOO]: 'too', [LESS]: 'less', [MUCH]: 'much', [TOOW]: 'toow', [ASK]: 'ask', [WANT]: 'want', [POST]: 'post', [ONE]: 'one', [BAD]: 'bad', [FEW]: 'few', [WHEN]: 'when', [ONLY]: 'only', [END]: 'end', '\uE00F': 'instead' }[raw] ?? (WHY[raw] && 'gap')
  if (sign) return { t: sign, raw, late: raw === INSTEAD }
  const mark = raw.trim()
  if (/^[,():]$/.test(mark)) return { t: mark === ':' ? 'colon' : 'comma', raw: mark }
  if (/^[-–—]+$/.test(mark)) return { t: 'comma', raw: ',' }
  if (/^[/+&]$/.test(mark)) return { t: 'and', raw: 'and', tight: mark === '/' }
  const plain = strip(mark)
  if (NO_ELSEWHERE.has(plain)) return { t: 'no', raw }
  if (LESS_ELSEWHERE.has(plain)) return { t: 'less', raw }
  if (NOR.has(plain)) return { t: 'or', raw: 'or', nor: true }
  if (TOO_ELSEWHERE.has(plain)) return { t: 'zu', raw }
  const { is, of, word, name } = wordOf(mark)
  if (is === 'mood') return { t: 'mood', raw, word, name, of: of === 'how' || of === 'speed' ? of : /^lo-?fi$/.test(plain) ? 'how' : 'thing' }
  const small = is === 'glue' || is === 'asking' ? word.toLowerCase() : ''
  if (small === 'and' || small === 'or' || small === 'with') return { t: small, raw: small }
  if (small === 'but') return { t: 'want', raw }
  if (small) return { t: 'small', raw: is === 'glue' ? word : raw, some: SOME.test(small), place: PLACE.test(small), it: SMALL.test(small) }
  if (STRONG.test(mark)) return { t: 'strong', raw }
  return { t: mark.length === 1 && /\p{Script=Latin}/u.test(mark) ? 'letter' : 'unknown', raw }
}

const MODAL = /^(?:would|will|could|might|may|can|should|must|they'd|they'll)$/i, JUDGES = /^(?:is|are|was|were|be|been|sounds?|feels?|makes?)$/i, OBJECT = /^(?:it|this|that|them|me|us|everything|everyone|things|the|my|our|your)$/i
/** One sentence. → { roles, out, ask, missed, when }: for each token whether it is wanted ('in'), left out ('out') or neither (''); ask: those it is not clear of */
function read(tokens) {
  const roles = tokens.map(() => 'in'), out = []
  const ask = new Set()
  let missed = false, when = false, cue = null // the no that reaches this far: { how, at, objects, odd, late, some }
  const put = (i, how) => { roles[i] = 'out'; out.push({ i, how }) }
  /** Not clear: which words from here on, or all of them when there is none. */
  const unsure = (from, to = tokens.length) => { let some = false; for (let k = from; k < to; k += 1) if (tokens[k].t === 'mood') { ask.add(k); some = true } if (!some) tokens.forEach(({ t }, k) => { if (t === 'mood') ask.add(k) }) }
  /** From where the phrase began that this stands in. */
  const phrase = (i) => { let k = i; while (k > 0 && tokens[k - 1].t !== 'comma' && tokens[k - 1].t !== 'want' && tokens[k - 1].t !== 'post') k -= 1; return k }
  /** "drums, no", "the piano is annoying": what stands before it is meant, when that is only things. */
  function before(i, how = 'no') {
    const mine = []
    for (let k = phrase(i); k < i; k += 1) if (tokens[k].t === 'mood' && roles[k] === 'in') mine.push(k)
    if (!mine.length || mine.some((k) => tokens[k].of !== 'thing')) { if (mine.length || tokens.slice(0, i).some(({ t }) => t === 'mood')) unsure(phrase(i), i); return }
    mine.forEach((k) => put(k, how))
  }
  /** The things, and nothing but things, from where the phrase began up to here: what the verb after them is said of. */
  function subject(i) { const mine = []; for (let k = phrase(i); k < i; k += 1) if (tokens[k].t === 'mood') mine.push(k); return mine.every((k) => tokens[k].of === 'thing' && roles[k] === 'in') ? mine.filter((k) => !META.test(tokens[k].raw)) : [] }
  /** "Drums would zorb it", "drums are zorb": a word nobody here knows, said of a thing. It may be praise or the opposite. */
  function verdict(i) {
    if (GOOD.test(tokens[i].raw)) return
    let k = i - 1, modal = false
    while (k >= 0 && tokens[k].t === 'small') { modal ||= MODAL.test(tokens[k].raw) || JUDGES.test(tokens[k].raw); k -= 1 }
    if (modal || (k === i - 1 && OBJECT.test(tokens[i + 1]?.raw ?? ''))) subject(i).forEach((one) => ask.add(one))
  }
  /** The no has nothing after it. */
  function ends(i) {
    if (!cue || cue.objects) return
    const said = tokens.slice(cue.at + 1, i), had = tokens.slice(0, cue.at).some(({ t }, k) => t === 'mood' && roles[k] === 'in')
    if (cue.odd) { if (had && (phrase(cue.at) < cue.at && tokens.slice(phrase(cue.at), cue.at).some(({ t }) => t === 'mood') || said.some(({ it }) => it))) unsure(phrase(cue.at), cue.at); return }
    if (cue.how !== 'no' || said.some(({ it }) => it)) { if (had) unsure(phrase(cue.at), cue.at); return }
    if (had) before(cue.at)
  }
  /** What comes after a comma, up to the next one. */
  function ahead(i) {
    const list = []
    let k = i
    for (; k < tokens.length && !['comma', 'want', 'no', 'less', 'only'].includes(tokens[k].t); k += 1) list.push(tokens[k])
    // "no drums, bass, or guitar": an "or" further on makes all of it one list
    let or = list.some(({ t }) => t === 'or')
    for (let j = k; !or && j < tokens.length && tokens[j].t !== 'want' && tokens[j].t !== 'no'; j += 1) { if (tokens[j].t === 'or') or = true; if (tokens[j].t === 'small' && tokens[j].some) break }
    const moods = list.filter(({ t }) => t === 'mood'), first = moods[0]
    return { or, first, thingLater: first?.of !== 'thing' && moods.some(({ of }) => of === 'thing'), instead: list.some(({ t }) => t === 'instead'), some: list[0]?.some === true || list[0]?.t === 'with' }
  }
  const last = () => tokens[out.at(-1).i]
  const free = () => { cue = null }
  /** A mood after a no that has something already: is it one more? */
  function another(i) {
    const { sep } = cue, now = tokens[i], was = last(), sure = wayOf(was.word), way = wayOf(now.word), next = ahead(i)
    if (sep === 'or') return true
    if (sep === 'some') return cue.joined === 'or' || (cue.some && cue.joined === 'and')
    if (!sep) {
      if (was.of === 'how' && now.of === 'thing') { roles[out.at(-1).i] = ''; out.pop(); return true } // "no sad piano" is no piano
      if (was.of === 'how') return true
      return now.of === 'thing' && !/(?<!ss|christma|bra|ba|gla)s$/i.test(was.word) ? true : null
    }
    if (sep === 'odd' || sep === 'with') return null
    if (sep === 'and') {
      if (next.thingLater) return null
      if (was.of === 'thing') return now.of === 'thing' ? true : cue.tight ? null : false
      return now.of !== 'thing' && sure && sure === way ? true : null
    }
    // a comma
    if (next.instead || next.some) return false
    if (now.of === 'thing' && was.of !== 'thing' && cue.how === 'too') return false
    if (now.of === 'thing') return next.or && was.of === 'thing' ? true : cue.late && cue.at === 0 ? false : null
    if (next.thingLater) return next.or ? null : false
    if (was.of === 'thing') return next.or ? null : false
    if (now.of === 'speed') return false
    if (next.or || (sure && sure === way)) return true
    return (sure && way) || (cue.how === 'too' && now.of !== 'how') ? false : null
  }
  tokens.forEach((one, i) => {
    const { t } = one
    if (t === 'ask') { unsure(i); roles[i] = ''; return }
    if (t === 'when') {
      // the parts are the same in every piece: a thing can not wait for one, and a mood is there from the start
      let to = i + 1; while (to < tokens.length && tokens[to].t !== 'comma') to += 1
      const mine = []; for (let k = phrase(i); k < to; k += 1) if (tokens[k].t === 'mood' && tokens[k].of === 'thing') mine.push(k)
      roles[i] = ''; free(); if (mine.length) { when = true; mine.forEach((k) => ask.add(k)) } else missed = true
      return
    }
    if (t === 'no' || t === 'less' || t === 'much' || t === 'toow') {
      roles[i] = ''
      const fresh = cue && !cue.objects && !cue.sep && !cue.odd
      // "not too much": less; "not too": not too; two that say no: who knows
      if (fresh && cue.how === 'no' && t === 'much') { cue.how = 'less'; return }
      if (fresh && cue.how === 'no' && t === 'toow') { cue.how = 'too'; return }
      if (fresh) { unsure(i); return }
      if (cue && !cue.objects) ends(i)
      cue = { how: t === 'no' ? 'no' : t === 'toow' ? 'too' : 'less', at: i, objects: 0, odd: false, sep: null, late: one.late }
      return
    }
    if (t === 'zu') { roles[i] = ''; if (cue && !cue.objects) cue.how = 'too'; return }
    if (t === 'one') { roles[i] = ''; if (tokens[i - 1]?.t === 'mood') { if (roles[i - 1] !== 'out') put(i - 1, 'no') } else missed = true; free(); return }
    if (t === 'post') { roles[i] = ''; ends(i); before(i); free(); return }
    if (t === 'few' && !(cue && !cue.objects)) { roles[i] = ''; before(i, 'less'); free(); return }
    if (t === 'bad' || t === 'few') {
      roles[i] = ''
      if (cue && !cue.objects) { cue.odd = true; return }
      if (cue) { cue.sep = 'odd'; return }
      if (tokens.slice(phrase(i), i).some(({ t: is }) => is === 'mood')) { before(i); return }
      if (tokens.slice(i).some(({ t: is }) => is === 'mood')) unsure(i)
      return
    }
    if (t === 'end') { roles[i] = ''; ends(i); if (cue?.objects) cue.sep = 'comma'; free(); return }
    if (t === 'want' || t === 'only' || t === 'instead') {
      roles[i] = t === 'only' ? 'in' : ''
      if (cue && !cue.objects && !cue.odd && cue.at === i - 1) unsure(i)
      if (cue && t !== 'instead') { ends(i); free() }
      return
    }
    if (!cue && t === 'unknown') { verdict(i); return }
    if (!cue) { if (t === 'or') roles[i] = one.nor ? '' : 'in'; if (one.nor) cue = { how: 'no', at: i, objects: 0, odd: false, sep: null }; return }
    roles[i] = ''
    if (t === 'gap') { cue.objects += 1; out.push({ i, how: 'gone' }); cue.sep = null; return }
    // "no minor key", but "no keys" when that is all
    if (t === 'mood' && META.test(one.raw) && (cue.objects ? !cue.sep : /^(?:vibe|mood|feel|tempo|energy|tone)/i.test(one.raw))) return
    if (t === 'mood') {
      const yes = !cue.objects ? true : tokens[out.at(-1).i].t === 'gap' ? (cue.sep === 'comma' ? false : cue.sep === 'and' || cue.sep === 'or' || (!cue.sep && one.of === 'thing') ? true : null) : another(i)
      if (yes === null) { ask.add(i); put(i, cue.how); cue.objects += 1; cue.sep = null; cue.joined = null; return }
      if (!yes) { free(); roles[i] = 'in'; return }
      if (one.of === 'speed') ask.add(i)
      // a thing that a no with nothing known before it may not reach: "no kazoo, piano"
      if (!cue.objects && cue.sep === 'comma') { if (one.of === 'thing' && !ahead(i).thingLater && !ahead(i).some) ask.add(i); else { free(); roles[i] = 'in'; return } }
      put(i, cue.how); cue.objects += 1; cue.sep = null; cue.joined = null
      return
    }
    if (t === 'comma') {
      if (cue.objects || cue.odd) { cue.sep = 'comma'; return }
      ends(i); free(); return
    }
    if (t === 'colon') return
    if (t === 'or') { if (cue.objects) { cue.sep = 'or'; cue.joined = 'or' } return }
    if (t === 'and') { if (cue.objects) { if (cue.sep === 'comma') cue.commaAnd = true; cue.sep = 'and'; cue.joined = 'and'; cue.tight = one.tight } return }
    if (t === 'with') { if (cue.objects) { if (cue.sep) free(); else cue.sep = 'with' } return }
    if (t === 'small') {
      if (one.some && !cue.objects) cue.some = true
      if (cue.objects && one.some) cue.sep = 'some'
      else if (cue.objects && one.place && !cue.sep) free()
      return
    }
    if (t === 'strong') return
    if (t === 'unknown') { missed = true; if (cue.objects) { if (!cue.sep) cue.sep = 'odd' } else cue.odd = true }
  })
  ends(tokens.length)
  return { roles, out, ask, missed, when }
}

const SAYS_NO = new Set(['no', 'post', 'bad']), NOT_CLEAR = new Set(['ask', 'unknown', 'less', 'few', 'much', 'toow', 'when', 'letter'])
/** "Drums? Not for this one." An answer that names nothing is about the question before it. A plain no takes that out; anything that is no clear yes is asked about, and so is a no that follows no question ("Drums. No."). */
function answers(sentences) {
  sentences.forEach((one, k) => {
    const was = sentences[k - 1], { tokens } = one
    if (!was || !tokens.length || tokens.some(({ t }) => t === 'mood' || t === 'gap')) return
    const no = tokens.some(({ t }) => SAYS_NO.has(t)), odd = tokens.some(({ t, raw }) => NOT_CLEAR.has(t) && !GOOD.test(raw)), about = was.tokens.flatMap(({ t }, i) => (t === 'mood' && was.roles[i] === 'in' ? [i] : []))
    if (!about.length || !(no || odd)) return
    if (was.end.includes('?')) {
      if (no && !odd) about.forEach((i) => { was.roles[i] = 'out'; was.out.push({ i, how: 'no' }) })
      else if (no || (about.length <= 3 && !was.tokens.some(({ t }) => t === 'unknown') && !MODAL.test(was.tokens[0].raw))) about.forEach((i) => was.ask.add(i))
    } else if (no && tokens.every(({ t, it, raw }) => SAYS_NO.has(t) || it || t === 'comma' || /^(?:i|we|they|them)$/i.test(raw))) about.forEach((i) => was.ask.add(i))
  })
}

export function sortOut(text) {
  let said = text
  for (const [from, to] of ELSEWHERE) said = said.replace(from, ` ${to} `)
  for (const [from, to] of CUES) said = said.replace(from, typeof to === 'string' && /[\uE000-\uE01F]/.test(to) ? ` ${to} ` : to)
  const want = [], out = [], unsure = new Set(), gaps = new Set()
  let missed = false, only = false, when = false
  const sentences = [...said.matchAll(/([^.;!?\n]+)([.;!?\n]*)/g)].map(([, sentence, end]) => { const tokens = [...sentence.matchAll(TOKEN)].map(([raw]) => token(raw)); return { sentence, end, tokens, ...read(tokens) } }).filter(({ tokens }) => tokens.length)
  answers(sentences)
  for (const { sentence, tokens, roles, out: gone, ask, missed: odd, when: timed } of sentences) {
    if (tokens.some(({ t }) => t === 'end') && tokens.some(({ t }) => t === 'mood')) only ||= /\uE00E\s*$/.test(sentence) && !sentence.includes(NO)
    missed ||= odd; when ||= timed
    tokens.forEach(({ t, raw }, i) => { if (t === 'gap' && roles[i] === 'in') gaps.add(WHY[raw]) })
    for (const i of ask) unsure.add(tokens[i].name ?? tokens[i].word)
    for (const { i, how } of gone) if (how !== 'gone') { const { raw, word, name, of } = tokens[i]; if (/^(?:drum-and-bass|dnb|breakcore)$/i.test(raw)) out.push({ word: 'drums', how }, { word: 'bass', how }); else out.push({ word: name ?? word, how: how === 'no' ? (of === 'how' ? 'not' : 'no') : how, ...(name ? { name } : {}) }) }
    // what is wanted stays as it was written, with a comma where something was taken away
    let run = [], alone = false
    const flush = () => { if (run.some((one) => one !== ',')) want.push(run.join(' ')); run = [] }
    tokens.forEach(({ t, raw }, i) => {
      if (roles[i] !== 'in') { if (run.length && run.at(-1) !== ',') run.push(','); return }
      if (t === 'gap' || t === 'comma' || t === 'colon' || (t === 'and' && raw !== 'and')) run.push(',')
      else if (t === 'only') { alone = true; run.push('only') } else run.push(raw)
    })
    if (alone) only = true
    flush()
  }
  return { want: want.map((one) => one.replace(/ ,/g, ',')).join('. '), out, missed, only, gaps: [...gaps], ask: unsure.size ? [...unsure] : null, when }
}
