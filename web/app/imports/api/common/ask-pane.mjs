// Ask Slatebox as one conversation, the parts with no page in them: when the Tools tray under the message box is open, what a
// typed yes or no presses while a preview waits, and what is another thing to make. How much of a talk is kept and sent: talk-sent.mjs.
import { clausesIn, fineSo, onlyAnswers, oneOfSome, plainlyIn, pressedIn, putsBack } from './design/held-question.mjs'
import { TALK_KEPT } from './talk-sent.mjs'
import { MESSAGE_MAX, fitsWords } from './words-limit.mjs'

/** The person's own choice for the tray, on this device: 'open' | 'closed' (browser-storage.mjs). */
export const TRAY_KEY = 'slatebox:ask-tray'

const whole = (text) => String(text ?? '').trim().toLowerCase().replace(/[’]/g, "'").replace(/[\s.!?]+$/, '').replace(/,/g, '').replace(/\s+/g, ' ')

/** Whether the whole message asks what can be done here ("help", "what can you do?"). "What can I add?" is the library's. */
export const askedWhatYouDo = (text) => /^(help|(?:show me )?what (?:can you|you can|can i|can slatebox) do(?: here)?(?: for me)?|what do you do|how does this work)$/.test(whole(text))

/**
 * Whether the tray is open. own: the person's own press ('open' | 'closed'), which wins. Else it opens by itself on an empty slate
 * with no talk yet, and after the person asked what they can do. last: their newest message; busy: something is being made;
 * waits: a preview or a question waits for them.
 */
export function trayOpen({ own = null, empty = false, talk = false, last = '', busy = false, waits = false } = {}) {
  if (own) return own === 'open'
  if (busy || waits) return false
  return talk ? askedWhatYouDo(last) : Boolean(empty)
}
const browserStorage = () => { try { return globalThis.localStorage ?? null } catch { return null } }
export function ownTray(storage = browserStorage()) {
  try { const own = storage?.getItem(TRAY_KEY); return own === 'open' || own === 'closed' ? own : null } catch { return null }
}
/** → the choice as kept; a browser that keeps nothing has it as long as the page lives (the caller's state). */
export function rememberTray(open, storage = browserStorage()) {
  const own = open ? 'open' : 'closed'
  try { storage?.setItem(TRAY_KEY, own) } catch { /* storage is blocked */ }
  return own
}

const KEEP = /^(?:(?:ok|okay|yes|yeah|yep|sure|great|perfect|good|nice|love it|i like it) )*(?:please )?(?:keep|keep it|keep this|keep that|keep them|keep this one|keep that one|keep changes|keep the changes|use it|use this|use that|use this one|use that one|go with (?:it|this|that|this one|that one)|(?:accept|apply|save|approve)(?: it| this| that| them| (?:the|these|those|my) changes?)?|keep (?:these|those|my) changes|keep the change)(?: please| thanks| thank you)?$|^(?:yes|yep|yeah|yes please|looks good|looks great|looks perfect|that looks good|that looks great|that(?:'s| is) (?:it|perfect|great|good|the one)|perfect|do it|go ahead|(?:yes|yep|yeah) (?:that(?:'s| is) (?:it|perfect|great|good|the one)|go ahead|do it|looks good|looks great))$/
const DISCARD = /^(?:no )?(?:please )?(?:discard|discard it|discard this|discard that|discard preview|discard the preview|drop it|drop this|throw it away|get rid of it|(?:decline|reject|scrap|cancel)(?: it| this| that| them)?|(?:discard|decline|reject|drop|cancel|scrap) (?:the |these |those |my )?changes?|never ?mind(?: that| it)?|forget (?:it|that)|do not keep it|don't keep it|leave it as it was)(?: please)?$|^no thanks?(?: you)?$/
const UNDO = /^(?:(?:no|hmm|actually|ok|okay|sorry) )*(?:please )?(?:undo(?: that| it| this| this change| that change| the change| the last change)?|go back(?: one| a step| one step| one version| to (?:the )?(?:one|version|last one|last version|previous one|previous version)(?: before(?: that| this)?)?| to (?:how|the way|what) it was(?: before)?| to before(?: that)?)?|(?:take|put) (?:it|that) back(?: (?:how|the way) it was(?: before)?)?|(?:show me |give me |use )?the (?:previous|last|earlier|other) (?:one|version)|(?:the )?(?:one|version) before(?: that| this)?|(?:the )?(?:one|version) before was better|i liked the (?:one before|last one|previous one|other one)(?: better| more)?|it was better before|revert(?: it| that| this)?)(?: please)?$/
const BACK = /^(?:(?:no|oh|wait|sorry|actually|hmm) )*(?:please )?(?:bring|get|put) (?:it|that|this|that one|the last one) back(?: please| again)?$|^(?:(?:no|oh|wait|sorry|actually|hmm) )*i want (?:it|that|that one) back(?: please| again)?$/
/** Said after something that waited was discarded: they want it again. justNow: nothing was said since, so a bare "undo" means that too. */
export const bringsBack = (text, justNow = false) => BACK.test(whole(text)) || (justNow && UNDO.test(whole(text)))
const PLAY = /^(?:please |yes |ok )?(?:play|play it|play that|play this|play them|play the (?:presentation|slides|steps)|let me (?:see|watch) it play|show me how it plays|play it for me)(?: please)?$/
const YES = /^(?:(?:ok|okay|oh|great) )?(?:yes|yep|yeah|yup|sure|ok|okay|please|please do|do it|do that|go ahead|go for it|sounds good|(?:yes|yep|yeah|sure|ok|okay) (?:please|please do|do it|do that|go ahead|go for it|sounds good|you can))(?: thanks| thank you)?$/
const NOT_THAT = /^(?:no|nope|nah|no thanks?(?: you)?|not now|no need|(?:no )?leave it|(?:no )?never ?mind(?: that| it)?|(?:no )?forget (?:it|that)|(?:no )?cancel(?: it| that)?)$/
/** Said while something is being made or changed: that is stopped, and what waited before it still waits. */
export const stopsIt = (text) => /^(?:(?:no|oh|wait|actually) )*(?:please )?(?:stop(?: it| that| this)?|cancel(?: it| that| this)?|never ?mind(?: that| it)?|forget (?:it|that))(?: please)?$/.test(whole(text))
const OF_KEEPING = /\b(?:keep|like (?:it|this|that)|looks? (?:good|right|ok|okay|better)|works? (?:for|better)|happy with|what you (?:want|had in mind|meant))/i
/** What Slatebox asked last, its question with the sentence before it ("I can make the title bigger too. Shall I?"), or '' when it asked nothing, or only whether to keep what waits. */
export function askedLast(said) {
  const text = String(said ?? '').replace(/\s+/g, ' ').trim()
  if (!/[?？]["”’)]*$/.test(text)) return ''
  // (the dot of "ann@oak.example" or "12 Oak St." in what it quotes ends no sentence)
  const MARKS = '.!?', kept = text.replace(/“[^“”]*”/g, (quote) => quote.replace(/[.!?]/g, (mark) => String.fromCharCode(0xe000 + MARKS.indexOf(mark)))), back = (words) => words.replace(/[\ue000-\ue002]/g, (mark) => MARKS[mark.charCodeAt(0) - 0xe000])
  const asked = back((kept.match(/[^.!?。！？]+[.!?。！？]+["”’)]*(?=\s|$)|[^.!?。！？]+$/g) ?? [kept]).slice(-2).join('').trim().slice(-400))
  return OF_KEEPING.test(asked.match(/[^.!。！]*$/)?.[0] ?? asked) ? '' : asked
}
// ("Take it off or leave it on?" is about one value on the page: "no", "get rid of it" and "yes" answer that, and throw nothing away)
const WHOLE = /\b(?:discard|preview|changes?)\b/
const PLAIN_NO = /^(?:no|nope|nah|not that|not like that|not quite|i don't like (?:it|this|that)|no not (?:that|like that))$/
/**
 * What a whole message presses while a preview waits: 'keep' | 'discard' | 'undo' | 'no' (they say it is not right and not what
 * would be: they are asked, and it stays) | 'first' (back, where there is no step back) | null (it is a change to the preview, or a question about it).
 * changed: the preview was changed, so there is a step to undo; removes: the question is whether to remove something; plays: it can be
 * played ('play', presentations/previewPlay.mjs canPlay); asked: what Slatebox asked last (askedLast): a bare yes or no answers that
 * ('offer': do it, 'declined': don't), and presses nothing. open: what of a page is asked about, or was just taken off (design/held-question.mjs openIn): 'back': put it back. After that a plain "good so" is 'keep'.
 */
export function typedAnswer(text, { waits = false, changed = false, removes = false, plays = false, asked = '', open = null } = {}) {
  if (!waits) return null
  const said = whole(text)
  if (open?.took && !/^(?:(?:no|oh|please|ok) )*undo\b/.test(said) && (pressedIn(text)?.may === 'back' || open.values.every((value) => putsBack(text, value) && !oneOfSome(text, value, open.values)))) return 'back'
  // ("leave it off", and a yes to "Put it back or leave it off?": nothing changes)
  if (open?.took && (pressedIn(text)?.may === 'yes' || (open.offered && YES.test(said)) || (onlyAnswers(text, open.values) && clausesIn(text).some((part) => open.values.every((value) => plainlyIn(part, value) === 'yes'))))) return 'declined'
  if (open?.took && fineSo(text, open.values)) return open.offered && !KEEP.test(said) ? 'declined' : 'keep'
  // ("no thanks", after "Say put it back if you want it": it stays as it is)
  if (open?.took && NOT_THAT.test(said)) return 'declined'
  if (open?.fresh && !open.took && !WHOLE.test(said) && [YES, NOT_THAT, DISCARD, PLAIN_NO].some((form) => form.test(said))) return null
  if (asked && !removes && YES.test(said)) return 'offer'
  if (asked && !removes && NOT_THAT.test(said)) return 'declined'
  if (KEEP.test(said) || (removes && /^(?:remove|yes remove)(?: them| it)?$/.test(said))) return 'keep'
  if (DISCARD.test(said) || (removes && /^(?:no|nope|keep them|no keep them|no keep it)$/.test(said))) return 'discard'
  if (plays && PLAY.test(said)) return 'play'
  if (UNDO.test(said)) return changed ? 'undo' : 'first'
  return PLAIN_NO.test(said) ? 'no' : null
}

const BARE_NO = /^(?:no|nope|nah|no drop it|do not keep it|don't keep it|don't)$/
const STAY = /^(?:never ?mind(?: that)?|neither|stay with (?:this|it)(?: one)?|forget it|not now|cancel(?: that)?)$/
/** What a whole message answers to "Keep the newsletter first?": 'keep' | 'discard', then the other thing is made; 'stay': it is not made after all; null: no answer. */
export const eitherAnswer = (text) => {
  const answer = typedAnswer(text, { waits: true }), press = ['no', 'first'].includes(answer) ? null : answer, said = whole(text)
  return STAY.test(said) ? 'stay' : press ?? (BARE_NO.test(said) ? 'discard' : null)
}

const THINGS = 'newsletter|flyer|flier|poster|invitation|invite|menu|sign|card|postcard|logo|banner|brochure|certificate|resume|badge|label|ticket|program|announcement|presentation|deck|infographic|mind map|flowchart|flow chart|timeline|org chart|board|retro|kanban|roadmap|launch plan|budget|calendar|course'
const ANOTHER = new RegExp(`^(?:please |now |ok |okay |and |also |then |actually |instead |no |wait |sorry |hmm |oh |yes |great |thanks |thank you )*(?:(?:can you |could you |can we |i want to |i want you to |i want |i need to |i need you to |i need |i'd like to |i'd like you to |i would like to |let's )?(?:make|create|design|draw|build|start|do)(?: me| us)?|i want|i need|i'd like|i would like|give me) (?:a|an|another|a new)(?: [\\w'-]+){0,3}? (${THINGS})\\b`)
/** The kind of another thing a message asks for while a preview of `kind` waits ("make a flyer for the bake sale"), else null: it is about the preview. */
export function otherThing(text, kind = '') {
  const found = ANOTHER.exec(whole(text).replace(/[!.?:;]+ /g, ' '))?.[1] ?? null
  return found && !whole(kind).includes(found) ? found : null
}

const NOUN = '(?:file|document|doc|sheet|spreadsheet|table|pdf|slides|picture|photo|image|attachment)s?'
const FROM_IT = new RegExp(`\\b(?:from|in|on|of|see|read|use|using) (?:the|that|this|those|these|my|both) (?:same |attached |other |first |second |last )?(?:file|document|doc|sheet|spreadsheet|pdf|attachment)s?\\b|\\b${NOUN}\\b.{0,40}\\bagain\\b|\\bagain\\b.{0,40}\\b${NOUN}\\b|\\b(?:attached|i sent|i attached)\\b`, 'i')
const bare = (name) => String(name ?? '').toLowerCase().replace(/\.[a-z0-9]{1,10}$/, '')
/** The files a talk has sent, each once, the newest `most` of them: [{ id, name, kind }]. rows: its turns, oldest first. */
export function filesSent(rows, most = 10) {
  const seen = new Map()
  for (const { files } of rows) for (const file of files ?? []) if (typeof file?.id === 'string') { seen.delete(file.id); seen.set(file.id, file) }
  return [...seen.values()].slice(-most)
}
/**
 * The files that go along with words that bring none: those of the turn whose question they answer ("Which evening?" "The first"), or
 * those the words speak of ("the second date in the file", "use the table again", "January events"). The server remembers no file
 * from one message to the next. rows: [{ files, reply, failed }]. → { files, named: the words speak of them } or null.
 */
export function filesAlong(rows, message) {
  const sent = filesSent(rows), last = rows.at(-1), words = String(message ?? '').toLowerCase()
  if (!sent.length) return null
  const named = sent.filter(({ name }) => bare(name).length > 3 && words.includes(bare(name)))
  if (named.length) return { files: named, named: true }
  const newest = rows.findLast(({ files }) => files?.some(({ id }) => id))
  if (FROM_IT.test(words)) return { files: filesSent([newest]), named: true }
  return last === newest && !last.failed && /\?\s*$/.test(last.reply ?? '') ? { files: filesSent([last]), named: false } : null
}
/** An answer in words, with what was not read of the files: said after it, or before a question, which stays last. files: the server's own answer ({ say }). */
export const withLeftOut = (reply, files) => {
  const left = (files ?? []).map(({ say }) => say), lines = /\?\s*$/.test(reply ?? '') ? [...left.filter((say) => say !== reply), reply] : [reply, ...left]
  return lines.filter((line, i, all) => line && all.indexOf(line) === i).join('\n')
}

/** A talk kept in this browser: its newest rows (`most`); when the browser is full, the oldest half goes, and again. */
export function keepRows(storage, key, rows, most = TALK_KEPT) {
  let left = rows.slice(-most)
  for (;;) {
    try { storage?.setItem(key, JSON.stringify(left)); return left } catch { if (left.length < 2) return [] }
    left = left.slice(Math.ceil(left.length / 2))
  }
}

/** What Ask Slatebox says and offers in the states of the pane (one place, so both conversations say the same). */
export const PANE_WORDS = Object.freeze({
  first: 'What are you working on? Say it, or pick one.',
  build: 'What should this board do? Pick a shape, or describe it. Every change shows first, and you keep what you like.',
  slate: 'What should happen on this slate?',
  brief: (words) => `You asked for: ${words}`,
  can: 'I can draw it, plan it, make a page or a presentation of it, or change what is here. Pick something under Tools, or say it in your own words.',
  next: 'Next',
  takeBack: 'Take it back',
  stopped: 'Stopped. Nothing was added.',
  // (a pasted diagram is saved by its importer in one go: Stop keeps back what would have come after it)
  stoppedPaste: 'Stopped. The diagram was already on its way, so it may still land on the slate.',
  pasteLanded: (words, board) => `The diagram was on the slate before you stopped. ${board ? 'It is a board: delete it from its own menu.' : 'Undo takes it off.'}${words ? ' What you asked about it was not sent: Try again sends it.' : ''}`,
  stoppedChange: 'Stopped. It is still the one you saw.',
  discarded: 'Discarded. Nothing was added.',
  bringBack: 'Bring it back',
  broughtBack: 'Here it is again.',
  gone: 'The preview is gone, nothing was added. Send it again to make it once more.',
  notChanged: (why) => `I couldn’t change it, so it is still the one you saw. ${why}`,
  changing: 'Changing it…',
  changesLeft: (count) => `All you asked for together is long, so ${count === 1 ? 'your oldest change was' : `your ${count} oldest changes were`} not sent along this time. Check that ${count === 1 ? 'it is' : 'they are'} still there.`,
  tooMuch: 'What you first asked for and this change are more than one message holds. Say the change in fewer words, or ask again with the change in it.',
  undone: 'This is the one from before',
  undo: 'Undo',
  hereIs: (names) => `Here is ${names}.`,
  agentTries: 'I’ll try it another way.',
  drawDiagram: 'Draw this diagram',
  adding: 'Add something, or wait for my answer',
  waitsFor: (names) => `Waiting for ${names}…`,
  // why: what a file that can never be taken is refused for (chat-files.mjs cannotTake)
  notUploaded: (names, why = '') => (why ? `${why} I haven’t begun.` : `${names} didn’t upload, so I haven’t begun. Try again, or remove it.`),
  // in the box: a message is never sent without a file that belongs to it
  fileFirst: (names) => `${names} didn’t upload. Try again, or remove it.`,
  agentFiles: (name) => `${name} can’t take files here. Ask Slatebox about them instead.`,
  // while a preview waits and another thing is asked for
  either: (now) => `Keep ${now} first?`,
  keepAnd: (next) => `Keep it and ${next}`,
  dropAnd: (next) => `Drop it and ${next}`,
  stay: 'Stay with this one',
  stays: 'Still this one, then. Keep it, or tell me what to change.',
  playing: 'Playing it as it would be. Nothing is kept yet.',
  // "no" and nothing more, while a preview waits
  // a yes to what Slatebox asked goes with the question: "yes" alone says nothing a day later, or to who makes it again
  yesTo: (asked) => `Yes. You asked: “${asked}”`,
  whatInstead: 'What should be different? Tell me, or say discard and it goes.',
  nothingBefore: 'There is no earlier one to go back to. Keep this one, or tell me what to change.',
  // the box's faint words
  answer: 'Answer in your own words',
  change: 'Say what to change',
  instead: 'Say what to do instead',
  another: 'Say what to make instead',
  after: 'Ask for the next thing',
  any: 'Ask for anything',
})

export const CHANGE = '\nChange it: '
/** What a preview was made of: its first words and every change said since, for when it has to be made again from the start. */
export const wholeOf = (preview, words) => (preview ? `${preview.whole || preview.message}${CHANGE}${words}` : words)
/**
 * That as one message. No words are ever cut: the first ones and the newest change go whole, with as many of the changes between as
 * fit, the oldest left out first. → { text, left: how many were left out }, or null when even those two are more than a message holds.
 */
export function fitWhole(whole, most = MESSAGE_MAX) {
  const [first, ...changes] = String(whole).split(CHANGE)
  for (let left = 0; ; left += 1) {
    const text = [first, ...changes].join(CHANGE)
    if (fitsWords(text, most)) return { text, left }
    if (changes.length < 2) return null
    changes.shift()
  }
}
/** The changes left out of a request, said with the files' own lines (withLeftOut): the answer's warning `said_left`, by its count. */
export const saidLeft = (answer) => (answer?.warnings ?? []).filter(({ rule }) => rule === 'said_left').map(({ count }) => ({ say: PANE_WORDS.changesLeft(count) }))
