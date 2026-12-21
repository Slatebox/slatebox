// Ask Slatebox's import rows (conversational parity unit 2): "import from Canva", "bring in my Canva
// design", "import a Miro board", "turn my last Zoom meeting into a slate", "import from Google Drive",
// "import this file" (with an attachment, or a file chooser). Sources are data: the import.from place's
// pick entries (enterprise/common/gallery.mjs card.places, handed to the chat by the enterprise client as
// ctx.importSources: [{ entryId, cardId, name, label, pick, run, shape }]); nothing here names a vendor
// except Google's browser Picker, which is a person's own click and has no pick action an agent can call.
//
// "draw an import pipeline" is a drawing: a row matches only when the message starts with an import verb
// (or asks for one) and names a source, Google, or a file.

const LEAD = '^(?:(?:please|ok|okay|hey|now|and|so|also)[, ]+)*(?:(?:can|could|would|will) you (?:please )?|i (?:want|would like|need) to |let\'?s |help me )?'
// import, bring in and pull in say it alone; a weaker verb (add, get, turn...) also needs "from", "into a
// slate" or what is picked ("add a note about Zoom" is a drawing; "add my Zoom meeting" is an import).
const STRONG = new RegExp(`${LEAD}(?:import|bring(?: in| over)?|pull(?: in)?)\\b`, 'i')
const WEAK = new RegExp(`${LEAD}(?:get|grab|load|add|open|turn|convert|copy|put)\\b`, 'i')
const PICKED = /\b(?:from|into (?:a|this|the) slate|designs?|boards?|meetings?|recordings?|transcripts?|calls?|docs?|sheets?|slides?|files?)\b/i
const STARTS = { test: (words) => STRONG.test(words) || (WEAK.test(words) && PICKED.test(words)) }
// A file: import / bring in / pull in, or a weaker verb straight onto the file ("open this drawio").
const FILE_VERB = new RegExp(`${LEAD}(?:(?:import|bring(?: in| over)?|pull(?: in)?)\\b|(?:add|open|load|turn|convert|put)\\s+(?:this|that|these|the attached|my)\\b)`, 'i')
// "turn this into a PowerPoint", "convert it to a Visio": the file named is what comes out, not what came in. Only the
// words before into, to or as can name the file such a message brings ("turn this PowerPoint into a slate").
const REMAKE = new RegExp(`${LEAD}(?:turn|convert|put)\\b`, 'i')
const broughtIn = (words) => (REMAKE.test(words) ? words.split(/\s(?:into|to|as)\s/i)[0] : words)
const LISTS = new RegExp(`${LEAD}(?:show|list|find|see|browse)(?: me)?\\b.*\\b(?:my|our)\\b`, 'i')
const ESCAPE = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const text = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 120) : '')

// A file named in words: "this file", "a drawio", "the attached diagram", "my visio".
const FILE_WORDS = /\b(?:files?|attach(?:ed|ment)|upload(?:ed)?|draw\.?io|diagrams?\.net|visio|vsdx|lucid(?:chart)?|excalidraw|tldraw|graphviz|plantuml|puml|mermaid|xmind|freemind|opml|pptx|powerpoint)\b/i
const THIS_FILE = /\b(?:this|that|the|my|a|an|these)\s+(?:attached\s+|uploaded\s+)?(?:files?|attach(?:ment|ed)|upload|draw\.?io|visio|vsdx|lucid(?:chart)?|excalidraw|tldraw|graphviz|plantuml|mermaid|xmind|freemind|opml|pptx|powerpoint)\b/i
const GOOGLE = /\bgoogle\s*(?:drive|docs?|sheets?|slides?|files?)\b|\bfrom (?:my )?drive\b|\bgdrive\b/i

// The words a source answers to: its card's name, then its own say words ("SharePoint", "OneDrive").
const namesOf = (source) => [source?.name, ...(Array.isArray(source?.say) ? source.say : [])]
  .filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim())

/** Which of the source's names the words say (whole words), or null. */
export function saidName(words, source) {
  return namesOf(source).find((name) => new RegExp(`\\b${ESCAPE(name)}\\b`, 'i').test(words)) || null
}

/** The source the words name (by its card's name or its say words, whole words), or null. */
export function namedSource(words, sources = []) {
  return (Array.isArray(sources) ? sources : []).find((source) => Boolean(source?.pick && source.run && saidName(words, source))) || null
}

/**
 * A tool that cannot be picked from here (its switch is off on this server: SharePoint and OneDrive ship dark),
 * as the enterprise client hands it over (ctx.importUnavailable: [{ name, say, reply, actionId }]): named by the words.
 */
export function namedUnavailable(words, unavailable = []) {
  return (Array.isArray(unavailable) ? unavailable : []).find((tool) => typeof tool?.reply === 'string' && tool.reply && saidName(words, tool)) || null
}

const asksImport = (words) => STARTS.test(words) || LISTS.test(words)
// "make a slate from my last Zoom call", "start a slate from a Canva design": a slate made from a source.
const SLATE_FROM = new RegExp(`${LEAD}(?:make|create|build|start|turn)\\b.*\\bslate\\b.*\\bfrom\\b`, 'i')
const OWNER = '(?:(?:my|our|the|a|an|new)\\s+)*'
/**
 * The words send something to the named tool, not from it ("bring this slate over to Canva", "copy this
 * board to Miro", "open this file in Miro"): an export or a drawing, never the import picker.
 */
export function towardSource(words, name) {
  const at = ESCAPE(name)
  return new RegExp(`\\b(?:to|into|onto|(?<!\\b(?:bring|pull|brought|pulled|bringing|pulling)\\s)in)\\s+${OWNER}${at}\\b`, 'i').test(words) && !new RegExp(`\\bfrom\\s+${OWNER}${at}\\b`, 'i').test(words)
}
// "Canva import", "miro import please": the tool's name, then import.
const sourceImport = (words, name) => new RegExp(`^${OWNER}${ESCAPE(name)}\\s+imports?\\b`, 'i').test(words)

export const IMPORT_ROWS = Object.freeze([
  // A file came with the message ("import this", "import this drawio"), or the words name one: the file
  // card (with the attachment it runs at once; without, a Choose a file button).
  // A tool this server has not turned on (SharePoint and OneDrive while their switch is off): plain words that
  // say so, no card and no call. Before the file row, so "import my Visio from SharePoint" never offers a file.
  Object.freeze({
    intent: 'import.unavailable',
    match(words, ctx) {
      if (ctx.attachment || namedSource(words, ctx.importSources)) return null
      const tool = namedUnavailable(words, ctx.importUnavailable)
      if (!tool || towardSource(words, saidName(words, tool))) return null
      return asksImport(words) || SLATE_FROM.test(words) || sourceImport(words, saidName(words, tool)) ? { tool } : null
    },
    // the tool's own status read (what says it is off here), named by its data
    actionId: ({ tool }) => tool.actionId || null,
    card: null,
    say: ({ tool }) => tool.reply,
    mcpTool: 'list_place_actions',
  }),
  Object.freeze({
    intent: 'import.file',
    match(words, ctx) {
      if (ctx.attachment && (!words || /\b(?:import|bring|add|open|load|turn|convert|draw this)\b/i.test(words))) return { attachment: ctx.attachment }
      if (FILE_VERB.test(words) && THIS_FILE.test(broughtIn(words)) && FILE_WORDS.test(words) && !GOOGLE.test(words) && !namedSource(words, ctx.importSources)) return { attachment: null }
      return null
    },
    actionId: 'slates.importDiagram',
    card: 'file',
    mcpTool: 'import_diagram',
  }),
  // A connected tool with a pick list (Canva, Miro, a past Zoom meeting): the picker card.
  Object.freeze({
    intent: 'import.pick',
    match(words, ctx) {
      const source = namedSource(words, ctx.importSources)
      const name = source && saidName(words, source)
      if (!source || towardSource(words, name)) return null
      return asksImport(words) || SLATE_FROM.test(words) || sourceImport(words, name) ? { source } : null
    },
    actionId: ({ source }) => source.pick,
    card: 'picker',
    // A source only the person picks from (SharePoint and OneDrive: read only in their own session).
    personOnly: ({ source }) => source.personOnly === true,
    personOnlyReason: ({ source }) => (source.personOnly === true ? text(source.personOnlyReason) || 'your own files' : null),
    mcpTool: 'list_place_actions',
  }),
  // Google Drive: Google's Picker runs in the browser, from the person's own click; then google.importFile.
  Object.freeze({
    intent: 'import.google',
    match: (words) => ((asksImport(words) || SLATE_FROM.test(words)) && GOOGLE.test(words) && !towardSource(words, 'google') ? {} : null),
    actionId: 'google.importFile',
    card: 'google',
    personOnly: true,
    personOnlyReason: 'browser picker',
    mcpTool: 'import_google_file',
  }),
])

/** What Slatebox says above an import card, from the matched intent (matchChatIntent). */
export function importReply(intent) {
  if (intent?.intent === 'import.pick') {
    const source = intent.params?.source
    const noun = source?.shape?.noun || 'item'
    // one item comes from one place: a source named for two ("SharePoint and OneDrive") gives its pickName ("SharePoint or OneDrive")
    const name = text(source?.pickName) || source?.name || ''
    return source?.shape?.slate ? `Pick a ${name} ${noun}: the Slatebox agent builds this slate from it.` : `Pick a ${name} ${noun} to bring in.`.replace(/\s+/g, ' ')
  }
  if (intent?.intent === 'import.unavailable') return intent.say || ''
  if (intent?.intent === 'import.google') return 'Choose a file in Google Picker to bring in. It comes in as notes to keep or discard.'
  if (intent?.intent === 'import.file') return intent.params?.attachment?.name ? `Bringing in ${intent.params.attachment.name}.` : 'Choose a diagram file to bring in.'
  return ''
}
