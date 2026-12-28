// Facilitation and slate controls said in Ask Slatebox (conversational parity, unit 5): votes and the
// timer, private ideas, comments, versions, copy and delete, trash, move to a project, Linear cards,
// sign-off and compliance evidence, slate settings, undo and redo, recipes, the library and the brand kit.
//
// Each row is data: the words it answers (match), the registry action it runs (actionId, the same one
// MCP, exec and /api/v1 run), the card the chat shows (card), and the MCP tool an outside agent uses for
// the same thing (mcpTool). confirm: nothing runs until the person presses Confirm on the card.
// personOnly: the action runs only on the person's own click (an agent prepares the card; it never
// signs off or sends for them). A drawing request ("draw a voting flow") matches no row: every pattern
// is anchored at both ends, so only a command said as a command is taken here.
import { INFOGRAPHIC_FACT_ROWS } from './infographic-facts.mjs'
import { mergeQuestion } from '../pr-ready-words.mjs'

// "5 minutes", "10-minute", "90 seconds", "an hour" -> seconds, or null.
export function secondsIn(text) {
  const words = String(text ?? '').toLowerCase()
  const min = words.match(/(\d{1,3})\s*-?\s*(?:minutes?|mins?)\b/)
  if (min) return Number(min[1]) * 60
  const sec = words.match(/(\d{1,4})\s*-?\s*(?:seconds?|secs?)\b/)
  if (sec) return Number(sec[1])
  if (/\bhalf\s+an?\s+hour\b/.test(words)) return 1800
  if (/\b(?:an|one)\s+hour\b/.test(words)) return 3600
  return null
}

const TIME = String.raw`(?:\d{1,4}\s*-?\s*(?:minutes?|mins?|seconds?|secs?)|an?\s+hour|half\s+an\s+hour)`
// what may follow a vote or a round: only how long it runs ("(5 minutes)", "for 10 minutes", "with a 3 minute timer")
const TIMING_TAIL = String.raw`(?:\s*[(,]?\s*(?:for|with|and|of)?\s*(?:a\s+)?${TIME}(?:\s+timer)?\s*\)?)?`

const re = (source) => new RegExp(`^(?:${source})$`, 'i')

/** The words as a command: polite openers and closing punctuation left off, spaces made single. */
export function commandWords(message) {
  let words = String(message ?? '').replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 3; i++) {
    const next = words
      .replace(/^(?:hey|ok|okay|so|now)[,]?\s+/i, '')
      .replace(/^@?slatebox[,:]?\s+/i, '')
      .replace(/^(?:please|pls|can you|could you|would you|will you|let'?s|lets|i want to|i'?d like to|go ahead and|now)\s+/i, '')
      .replace(/[.!?]+$/, '')
      .replace(/,?\s+(?:please|thanks|thank you)$/i, '')
      .trim()
    if (next === words) break
    words = next
  }
  return words
}

// "sign off this slate", "sign it off", "mark the board as reviewed", "approve this slate": what is on screen, nothing else named
const ON_SCREEN = String.raw`(?:this|it|(?:this|the|my|our)\s+(?:slate|board|version))`
const SIGN_OFF = re(String.raw`sign[\s-]off(?:\s+(?:on\s+)?${ON_SCREEN})?|sign\s+${ON_SCREEN}\s+off|mark\s+(?:${ON_SCREEN}\s+)?(?:as\s+)?reviewed|approve\s+this(?:\s+slate|\s+version)?|attest(?:\s+this)?`)

const quoted = (value) => String(value ?? '').trim().replace(/^["“'‘]|["”'’]$/g, '').trim()

// the words a colour is said in, as a hex the engine takes
const COLOR_WORDS = {
  dark: '#1f2430', black: '#111111', night: '#1f2430', light: '#ffffff', white: '#ffffff', paper: '#fffef8',
  red: '#d64545', orange: '#e8833a', yellow: '#f2c94c', green: '#3a9d5d', blue: '#3b6fd8', purple: '#7b5cd6',
  pink: '#e46aa8', gray: '#8a8f98', grey: '#8a8f98', navy: '#1d2b53', teal: '#2a9d8f', cream: '#fff8e7',
  'navy blue': '#1d2b53', 'dark blue': '#1d2b53', 'light blue': '#a8c8f0', 'dark green': '#1f5e3a', 'light green': '#bfe3c8',
  'dark gray': '#3a3f47', 'dark grey': '#3a3f47', 'light gray': '#e4e6ea', 'light grey': '#e4e6ea',
}
export function colorFrom(words) {
  const said = String(words ?? '').trim().toLowerCase().replace(/^(?:a|an)\s+/, '').replace(/\s+(?:colou?r|one|mode)$/, '')
  if (/^#[0-9a-f]{6}$/.test(said)) return said
  if (/^#[0-9a-f]{3}$/.test(said)) return '#' + said.slice(1).split('').map((c) => c + c).join('')
  return COLOR_WORDS[said] ?? null
}

const onOff = (said, fallback = true) => {
  const w = String(said ?? '').toLowerCase()
  if (/\b(?:off|disable|hide|stop|leave|exit|no more|turn off|switch off)\b/.test(w)) return false
  if (/\b(?:on|enable|show|start|switch to|use|turn on|switch on)\b/.test(w)) return true
  return fallback
}

// The slate settings said in words (slates.updateSettings keys).
const SETTING_ROWS = [
  { key: 'showGrid', label: 'the grid', patterns: [
    String.raw`(?:turn|switch)\s+(?:on|off)\s+(?:the\s+)?grid`, String.raw`(?:turn|switch)\s+(?:the\s+)?grid\s+(?:on|off)`,
    String.raw`(?:show|hide|enable|disable)\s+(?:the\s+)?grid`, String.raw`grid\s+(?:on|off)`] },
  { key: 'snapToObjects', label: 'snap to objects', patterns: [
    String.raw`(?:(?:turn|switch)\s+(?:on|off)\s+|enable\s+|disable\s+|stop\s+)?snap(?:ping)?\s+to\s+(?:objects|notes)(?:\s+(?:on|off))?`,
    String.raw`(?:turn|switch)\s+snap(?:ping)?\s+(?:on|off)`, String.raw`(?:turn|switch)\s+(?:on|off)\s+snap(?:ping)?`, String.raw`snap(?:ping)?\s+(?:on|off)`] },
  { key: 'mindMapMode', label: 'mind map mode', patterns: [
    String.raw`(?:(?:turn|switch)\s+(?:on|off)\s+|enable\s+|disable\s+|switch\s+to\s+|use\s+|leave\s+|exit\s+)?mind\s*-?\s*map\s+mode(?:\s+(?:on|off))?`] },
  { key: 'autoResize', label: 'auto-size notes', patterns: [
    String.raw`(?:(?:turn|switch)\s+(?:on|off)\s+|enable\s+|disable\s+)?auto\s*-?\s*(?:size|resize|sizing|resizing)(?:\s+notes)?(?:\s+(?:on|off))?`] },
  { key: 'followMe', label: 'follow me', patterns: [
    String.raw`(?:(?:turn|switch)\s+(?:on|off)\s+|enable\s+|disable\s+|start\s+|stop\s+)?follow\s+me(?:\s+mode)?(?:\s+(?:on|off))?`,
    String.raw`(?:have\s+|make\s+)?everyone\s+follow\s+me`] },
]

/** The settings a message changes ({ showGrid: true }), with how it is said back, or null. */
export function settingsFrom(words) {
  for (const row of SETTING_ROWS) {
    if (row.patterns.some((p) => re(p).test(words))) return { changes: { [row.key]: onOff(words) }, label: row.label }
  }
  const bg = words.match(re(String.raw`(?:make|set|change|turn|switch)\s+(?:the\s+)?(?:slate\s+)?background(?:\s+colou?r)?\s+(?:to\s+)?(.+)|(?:use\s+)?(?:a\s+)?(dark|light)\s+background`))
  if (bg) {
    const color = colorFrom(bg[1] ?? bg[2])
    if (color) return { changes: { background: { color } }, label: 'the background' }
  }
  const line = words.match(re(String.raw`(?:make|set|change)\s+(?:the\s+)?(?:default\s+)?(?:line|connector|arrow)s?\s+colou?r\s+(?:to\s+)?(.+)|(?:make|set|change)\s+(?:the\s+)?(?:lines|connectors|arrows)\s+(.+)`))
  if (line) {
    const color = colorFrom(line[1] ?? line[2])
    if (color) return { changes: { defaultLineColor: color }, label: 'the line color' }
  }
  return null
}

// Compliance tools an evidence file can go to (evidence.destinations has the list this server offers).
const EVIDENCE_TOOLS = String.raw`vanta|drata|sprinto|secureframe|thoropass|hyperproof|scrut(?:\s+automation)?|vgs|tugboat(?:\s+logic)?|a-?lign|strikegraph|strike\s+graph|anecdotes|oneleet|laika|scytale|compliance(?:\s+tool)?`

/**
 * The rows. match(words) returns the request's params, or null. words are commandWords(message);
 * raw is the message as typed (for what the person wrote, kept as written).
 */
// ── Sync to GitHub: which recipe, and the repository and folder when they are said ──────────────
/** The recipe named in some words ("the roadmap recipe", "the infrastructure diagrams"), or null for "this recipe", "it", "this slate". */
/** Whether the words name the slate open now ("this slate", "this board", "it"), not a recipe. */
export const meansThisSlate = (words) => /^(?:this|it)(?:\s+(?:slate|board|map|plan|diagram|document|doc|page))?(?:\s+in\s+sync)?$/i.test(String(words ?? '').trim())

export function recipeNameIn(words) {
  let name = quoted(words).replace(/^(?:the|our|my|its)\s+/i, '').trim()
  if (/^(?:this|it|this\s+recipe(?:'s|’s)?(?:\s+(?:slates?|diagrams?|boards?|files?))?|this\s+slate|these\s+slates|this\s+diagram|the\s+recipe(?:'s|’s)?(?:\s+(?:slates?|diagrams?))?)$/i.test(name)) return null
  name = name.replace(/\s+recipe(?:'s|’s)?(?:\s+(?:slates?|diagrams?|boards?|files?))?$/i, '').replace(/\s+(?:slates?|diagrams?|boards?|files?)$/i, '').trim()
  name = name.replace(/^recipe\s+/i, '').replace(/\s+in\s+sync$/i, '').trim()
  // "this board", "this slate in sync": the slate open now, not a recipe's name
  if (/^(?:this|it|these|that)(?:\s+(?:slate|board|map|plan|diagram|document|doc|page))?$/i.test(name)) return null
  return name ? quoted(name) : null
}

const OWNER_REPO = String.raw`[A-Za-z0-9][\w.-]{0,38}\/[\w.-]{1,100}`
const REPO_WORD = String.raw`(?:(?:the|our|my|a|its)\s+)?(?:github\s+)?(?:repo|repository|github)`
// the folder said after the repository: "docs/roadmap", "docs folder", "the docs/roadmap folder"
const FOLDER = String.raw`(?:(?:in\s+|under\s+)?(?:the\s+)?([\w.\/-]{1,200}?)(?:\s+folder)?)`

/** A folder as said ("docs/roadmap", "docs"), ending in '/', or null for none (or just "docs": the default is under docs/ already). */
function folderOf(said) {
  const folder = String(said ?? '').trim().replace(/^\/+/, '')
  if (!folder || /^docs\/?$/i.test(folder) || folder.includes('..') || /(^|\/)\./.test(folder)) return null
  return folder.endsWith('/') ? folder : `${folder}/`
}

/**
 * "sync the roadmap recipe to acme/web docs/roadmap", "keep the infrastructure diagrams in our repo" (on),
 * "stop syncing the roadmap recipe to GitHub" (off) -> { name, repo, folder, on } or null.
 */
export function repoSyncWords(typed, on) {
  const words = String(typed ?? '').trim()
  if (!words || /^(?:make|create|build|set\s+up|add|draw|redraw|diagram|map|chart|sketch|show\s+me\s+how)\b/i.test(words)) return null
  if (on) {
    // "turn on GitHub sync for the roadmap recipe", "turn on repo sync for it"
    const toggle = words.match(re(String.raw`(?:turn\s+on|switch\s+on|enable|start)\s+(?:github|repo|repository)\s+sync(?:ing)?\s+(?:for|on|of)\s+(.+?)`))
    if (toggle) return { name: recipeNameIn(toggle[1]), repo: null, folder: null, on: true, ...(meansThisSlate(toggle[1]) && { here: true }) }
    const m = words.match(re(String.raw`(?:sync|mirror|keep|store|copy)\s+(.+?)\s+(?:to|in|into|with)\s+(?:(${OWNER_REPO})|${REPO_WORD})(?:\s+${FOLDER})?`))
    if (!m || /\blinear\b/i.test(m[1])) return null
    return { name: recipeNameIn(m[1]), repo: m[2] || null, folder: folderOf(m[3]), on: true, ...(meansThisSlate(m[1]) && { here: true }) }
  }
  const toggle = words.match(re(String.raw`(?:turn\s+off|switch\s+off|disable|stop)\s+(?:github|repo|repository)\s+sync(?:ing)?\s+(?:for|on|of)\s+(.+?)`))
  if (toggle) return { name: recipeNameIn(toggle[1]), repo: null, folder: null, on: false }
  const m = words.match(re(String.raw`(?:stop|quit|don'?t\s+keep|do\s+not\s+keep)\s+(?:syncing|keeping|mirroring)\s+(.+?)(?:\s+(?:to|in|with)\s+(?:(${OWNER_REPO})|${REPO_WORD}))?(?:\s+any\s*more)?`))
    || words.match(re(String.raw`(?:don'?t|do\s+not)\s+sync\s+(.+?)\s+(?:to|in|with)\s+(?:(${OWNER_REPO})|${REPO_WORD})(?:\s+any\s*more)?`))
  if (!m || /\blinear\b/i.test(m[1])) return null
  // "stop syncing X" alone names a recipe ("... recipe") or says where (to GitHub, to the repo)
  const said = m[0].length > 0 && (m[2] || new RegExp(`\\s(?:to|in|with)\\s+${REPO_WORD}(?:\\s+any\\s*more)?$`, 'i').test(words) || /\brecipe\b/i.test(m[1]))
  if (!said) return null
  return { name: recipeNameIn(m[1]), repo: m[2] || null, folder: null, on: false, ...(meansThisSlate(m[1]) && { here: true }) }
}

export const FACILITATION_ROWS = [
  // ── votes and the timer ────────────────────────────────────────────────────────────────────────
  { intent: 'vote.start', actionId: 'votes.start', card: 'vote-timer', mcpTool: 'start_vote',
    match: (w) => {
      const m = w.match(re(String.raw`(?:start|run|begin|kick\s+off|open|do|hold|have|launch)\s+(?:a\s+|the\s+|an?\s+new\s+)?(?:quick\s+)?(?:dot\s+)?vot(?:e|ing)(?:\s+round|\s+session)?${TIMING_TAIL}|time\s+(?:for|to)\s+(?:a\s+)?(?:quick\s+)?(?:dot\s+)?vote|(?:can|could|shall)\s+we\s+(?:start\s+|have\s+|do\s+|run\s+)?(?:a\s+)?(?:quick\s+)?(?:dot\s+)?vote(?:\s+now)?|(?:a\s+)?(\d{1,3})\s*-?\s*minutes?\s+(?:dot\s+)?vote`))
      return m ? { seconds: secondsIn(w) } : null
    } },
  { intent: 'timer.set', actionId: 'timer.set', card: 'vote-timer', mcpTool: 'set_timer',
    match: (w) => {
      if (re(String.raw`(?:set|start|run|put\s+on|give\s+(?:us|me))\s+(?:a\s+|an\s+|the\s+)?${TIME}\s+timer|(?:set|start)\s+(?:a\s+|the\s+)?timer\s+(?:for\s+|of\s+|to\s+)?${TIME}|timer\s+(?:for\s+)?${TIME}`).test(w))
        return { action: 'start', seconds: secondsIn(w) }
      const verb = w.match(re(String.raw`(pause|resume|reset|stop|restart)\s+(?:the\s+)?timer`))
      if (verb) return { action: { stop: 'reset', restart: 'start' }[verb[1].toLowerCase()] ?? verb[1].toLowerCase() }
      return null
    } },
  { intent: 'vote.reveal', actionId: 'votes.reveal', card: 'vote-timer', mcpTool: 'reveal_votes',
    match: (w) => re(String.raw`(?:reveal|show|open)(?:\s+(?:me|us))?\s+(?:the\s+)?(?:votes?|dots|tallies|vote\s+results|results\s+of\s+the\s+vote)|(?:end|close|stop)\s+(?:the\s+)?vot(?:e|ing)(?:\s+and\s+reveal(?:\s+(?:it|them|the\s+votes))?)?`).test(w) ? {} : null },
  { intent: 'vote.summarize', actionId: 'votes.summarize', card: 'vote-timer', mcpTool: 'summarize_votes',
    match: (w) => re(String.raw`(?:summari[sz]e|sum\s+up|recap|wrap\s+up)\s+(?:the\s+)?(?:votes?|vote\s+results|voting|results)`).test(w) ? {} : null },

  // ── private ideas ──────────────────────────────────────────────────────────────────────────────
  { intent: 'ideas.start', actionId: 'ideas.start', card: 'private-round', mcpTool: 'start_private_round',
    match: (w) => {
      const m = w.match(re(String.raw`(?:start|run|begin|open|kick\s+off|do)\s+(?:an?\s+|the\s+)?(?:private|silent|secret|anonymous)\s+(?:round|brainstorm(?:ing)?|ideas?(?:\s+round)?)(?:\s*(?:on|about|for|:)\s*(.+))?`))
      return m ? { prompt: m[1] ? quoted(m[1]) : null } : null
    } },
  { intent: 'ideas.reveal', actionId: 'ideas.reveal', card: 'private-round', mcpTool: 'reveal_private_round',
    match: (w) => re(String.raw`(?:reveal|show)\s+(?:the\s+|everyone'?s\s+|all\s+(?:the\s+)?)?(?:private\s+)?(?:ideas|round|private\s+round)`).test(w) ? {} : null },
  { intent: 'ideas.cluster', actionId: 'ideas.cluster', card: 'private-round', mcpTool: 'cluster_ideas',
    match: (w) => re(String.raw`(?:cluster|group|theme|sort)\s+(?:the\s+|these\s+|our\s+|all\s+(?:the\s+)?)?ideas(?:\s+(?:into|by)\s+(?:themes|groups|topic))?`).test(w) ? {} : null },

  // ── comments ───────────────────────────────────────────────────────────────────────────────────
  { intent: 'comments.add', actionId: 'comments.add', card: 'comment', mcpTool: 'add_comment',
    // a guest: Save your work in place of a card whose words would be refused (index.mjs guestIntentRefusal)
    guestReason: 'Commenting needs a free account. Your comment is kept while you make one.',
    match: (w, raw) => {
      const typed = commandWords(raw)
      const m = typed.match(/^(?:add\s+a\s+|leave\s+a\s+|post\s+a\s+)?comment\s+on\s+(?:the\s+)?(?:note\s+)?(["“'‘][^"”'’]+["”'’]|[^:—–]+?)\s*[:—–]\s*(.+)$/i)
      if (m) return { noteWords: quoted(m[1]), text: m[2].trim() }
      const bare = typed.match(/^(?:add\s+a\s+|leave\s+a\s+)?comment\s*:\s*(.+)$/i)
      return bare ? { noteWords: null, text: bare[1].trim() } : null
    } },
  { intent: 'comments.list', actionId: 'comments.list', card: 'comments', mcpTool: 'list_comments',
    match: (w) => re(String.raw`(?:show|list|see|open|read)(?:\s+(?:me|us))?\s+(?:all\s+|the\s+|open\s+)*comments|what\s+are\s+the\s+comments|any\s+comments`).test(w) ? {} : null },
  // one comment: "remove Ben's comment", "delete my comment on Pricing page". Always asked first (facilitation-run.mjs).
  { intent: 'comments.remove', actionId: 'comments.remove', card: 'comments', mcpTool: 'remove_comment', confirm: true,
    match: (w) => {
      const m = w.match(re(String.raw`(?:remove|delete)\s+(?:(my|the|that|this|a)|(.{1,60}?)['’]s?)\s+comment(?:\s+on\s+(?:the\s+)?(?:note\s+)?(.+))?`))
      return m ? { whose: m[1] ? (m[1].toLowerCase() === 'my' ? 'me' : null) : m[2].trim().replace(/^the\s+/i, ''), noteWords: m[3] ? quoted(m[3]) : null } : null
    } },
  { intent: 'comments.resolve', actionId: 'comments.resolve', card: 'comments', mcpTool: 'resolve_comments',
    match: (w) => {
      const m = w.match(re(String.raw`(?:resolve|close)\s+(?:all\s+(?:the\s+)?|the\s+|every\s+|open\s+)*comments?(?:\s+on\s+(?:the\s+)?(?:note\s+)?(.+))?`))
      return m ? { noteWords: m[1] ? quoted(m[1]) : null } : null
    } },

  // ── versions ───────────────────────────────────────────────────────────────────────────────────
  { intent: 'versions.list', actionId: 'versions.list', card: 'versions', mcpTool: 'list_slate_versions',
    match: (w) => re(String.raw`(?:show|list|see|open)(?:\s+(?:me|us))?\s+(?:the\s+)?(?:slate'?s\s+)?(?:versions|version\s+history|history|earlier\s+versions|older\s+versions|previous\s+versions)`).test(w) ? {}
      : re(String.raw`(?:show|list|see|open)(?:\s+(?:me|us))?\s+(?:the\s+)?(?:board'?s\s+)?(?:latest\s+|recent\s+|last\s+)?changes(?:\s+(?:on|to)\s+(?:this|the|my)\s+board)?|who\s+(?:moved|changed)\s+what(?:\s+(?:on|in)\s+(?:this|the|my)\s+board)?`).test(w) ? { changes: true } : null },
  { intent: 'versions.restore', actionId: 'versions.restore', card: 'versions', confirm: true, mcpTool: 'restore_slate_version',
    match: (w) => {
      const m = w.match(re(String.raw`(?:restore|go\s+back\s+to|roll\s+back\s+to|revert\s+to|bring\s+back|put\s+back)\s+(?:the\s+|an\s+|my\s+)?(yesterday'?s|last|previous|earlier|older|this\s+morning'?s)\s+version`))
      if (!m) return null
      const which = m[1].toLowerCase().replace(/'/g, '')
      return { which: which.startsWith('yesterday') ? 'yesterday' : which.startsWith('this morning') ? 'today' : 'previous' }
    } },

  // ── copy, delete, trash ────────────────────────────────────────────────────────────────────────
  { intent: 'slate.copy', actionId: 'slates.copy', card: null, mcpTool: 'copy_slate',
    match: (w) => {
      const m = w.match(re(String.raw`(?:make|create)\s+(?:me\s+)?a\s+copy(?:\s+of\s+(?:this|the|my)\s+slate)?(?:\s+called\s+(.+))?|(?:copy|duplicate|clone)\s+(?:this|the|my)\s+slate(?:\s+(?:as|called)\s+(.+))?|duplicate\s+(?:this|it)`))
      return m ? { name: m[1] || m[2] ? quoted(m[1] || m[2]) : null } : null
    } },
  { intent: 'slate.delete', actionId: 'slates.delete', card: 'confirm', confirm: true, mcpTool: 'delete_slate',
    match: (w) => re(String.raw`(?:delete|remove|trash|bin|throw\s+away|get\s+rid\s+of)\s+(?:this|the|my|the\s+current)\s+slate`).test(w) ? {} : null },
  { intent: 'trash.restore', actionId: 'trash.restore', card: 'trash', mcpTool: 'restore_slate',
    match: (w) => {
      if (re(String.raw`(?:restore|recover|undelete|bring\s+back|get\s+back)\s+(?:a\s+|my\s+|the\s+)?(?:deleted\s+)?(?:slate\s+)?from\s+(?:the\s+)?trash|(?:open|show)\s+(?:me\s+)?(?:the\s+|my\s+)?trash`).test(w)) return { name: null }
      const m = w.match(re(String.raw`(?:restore|undelete|recover)\s+(?:the\s+|my\s+)?deleted\s+slate\s+(.+)|undelete\s+(.+)`))
      return m ? { name: quoted(m[1] || m[2]) } : null
    } },

  // ── projects ───────────────────────────────────────────────────────────────────────────────────
  { intent: 'project.move', actionId: 'projects.moveSlate', card: 'project-picker', mcpTool: 'move_slate_to_project',
    match: (w, raw) => {
      if (/\b(?:note|notes|card|cards|line|lines|connector|box|shape)\b/i.test(w)) return null
      const typed = commandWords(raw)
      const m = typed.match(/^(?:move|put|file)\s+(?:this|it|this\s+slate|the\s+slate)\s+(?:in|into|to|under)\s+(?:an?\s+|another\s+)?(project|folder)$/i)
        || typed.match(/^(?:move|put|file)\s+(?:this|it|this\s+slate|the\s+slate)\s+(?:in|into|to|under)\s+(?:the\s+|my\s+|our\s+)?(?:project|folder)\s+(.+)$/i)
        || typed.match(/^(?:move|put|file)\s+(?:this|it|this\s+slate|the\s+slate)\s+(?:in|into|to|under)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:project|folder)$/i)
      if (!m) return null
      const name = /^(?:project|folder)$/i.test(m[1]) ? null : quoted(m[1])
      return { projectWords: name }
    } },

  // ── Linear cards (hosted, enterprise) ──────────────────────────────────────────────────────────
  { intent: 'cards.sync', actionId: 'cards.sync', card: null, mcpTool: 'sync_cards',
    match: (w) => re(String.raw`(?:sync|synchroni[sz]e|update)(?:\s+(?:the\s+)?(?:cards|board|this\s+board))?\s+(?:with|to|from)\s+linear|sync\s+linear(?:\s+cards)?|linear\s+sync`).test(w) ? {} : null },
  { intent: 'cards.bind', actionId: 'cards.bind', card: 'linear-bind', mcpTool: 'bind_card',
    match: (w, raw) => {
      const typed = commandWords(raw)
      const one = typed.match(/^(?:bind|link|connect)\s+(?:the\s+)?card\s+(.+?)\s+to\s+([A-Z][A-Z0-9]{0,9}-\d{1,7}|https?:\/\/\S+)$/i)
      if (one) return { card: quoted(one[1]), issue: one[2] }
      return re(String.raw`(?:bind|link|connect)\s+(?:the\s+|these\s+|my\s+|this\s+)?(?:board'?s\s+)?(?:cards?|board)\s+(?:to|with)\s+linear(?:\s+issues?)?|bind\s+linear\s+cards|make\s+(?:these|the)\s+cards\s+linear\s+issues`).test(w) ? { card: null, issue: null } : null
    } },

  // ── sign-off and compliance evidence ───────────────────────────────────────────────────────────
  { intent: 'signoff', actionId: 'slates.attest', card: 'sign-off', personOnly: true, mcpTool: 'request_sign_off',
    personOnlyReason: 'A sign-off is the person\'s own word that they reviewed this version, so only their click signs it. An agent asks for one with request_sign_off.',
    match: (w) => SIGN_OFF.test(w) ? {} : null },
  // training and exercise evidence (a team's course completions, a tabletop's after-action report): before the slate's
  // own evidence row, so "send our security training evidence to Sprinto" is never read as this slate's sign-off
  { intent: 'evidence.training', actionId: 'learn.evidence.send', card: 'evidence', personOnly: true, mcpTool: 'make_training_evidence',
    personOnlyReason: 'Sending evidence to a compliance tool is an outward write, so only the person\'s click sends it. An agent makes the report with make_training_evidence; the person sends it.',
    match: (w) => {
      const m = w.match(re(String.raw`(?:send|upload|push|attach|file|share)\s+(?:the\s+|our\s+|my\s+|this\s+(?:year'?s\s+)?|last\s+)?(?:team'?s?\s+)?(?:(security|security\s+awareness|annual(?:\s+security)?|compliance)\s+)?(training|course|courses|tabletop|ransomware\s+tabletop|incident\s+response\s+exercise|exercise|after-?action)(?:\s+(?:after-?action|completion|completions|evidence|report|records?|certificates?|results))*\s+(?:to|into|in)\s+(?:the\s+|our\s+|my\s+)?(${EVIDENCE_TOOLS})`))
      if (!m) return null
      const tool = m[3].toLowerCase().replace(/\s+/g, '')
      return { kind: /tabletop|exercise|after-?action/.test(m[2]) ? 'exercise' : 'training', destination: /^compliance/.test(tool) ? null : tool.replace(/automation$/, '').replace(/logic$/, '').replace(/^a-?lign$/, 'align') }
    } },
  { intent: 'evidence.send', actionId: 'evidence.send', card: 'evidence', personOnly: true, mcpTool: 'request_evidence_send',
    personOnlyReason: 'Sending evidence to a compliance tool is an outward write, so only the person\'s click sends it. An agent prepares it with request_evidence_send.',
    match: (w) => {
      const m = w.match(re(String.raw`(?:send|upload|push|attach|file)(?:\s+(?:this|it|the\s+evidence|evidence|the\s+sign-?off|the\s+signed[-\s]off\s+version|the\s+report))?\s+(?:to|into|in)\s+(?:the\s+|our\s+|my\s+)?(${EVIDENCE_TOOLS})`))
      if (!m) return null
      const tool = m[1].toLowerCase().replace(/\s+/g, '')
      return { destination: /^compliance/.test(tool) ? null : tool.replace(/automation$/, '').replace(/logic$/, '').replace(/^a-?lign$/, 'align') }
    } },

  // ── slate settings and style ───────────────────────────────────────────────────────────────────
  { intent: 'settings', actionId: 'slates.updateSettings', card: 'settings-changed', mcpTool: 'update_slate_settings',
    match: (w) => settingsFrom(w) },

  // ── undo and redo (the person's own canvas history, as the corner Undo does) ───────────────────
  { intent: 'undo', actionId: 'canvas.undo', card: null, mcpTool: 'undo_my_edit',
    match: (w) => re(String.raw`undo(?:\s+(?:that|it|this|the\s+last\s+(?:change|edit|step)|my\s+last\s+(?:change|edit)))?|take\s+(?:that|it)\s+back`).test(w) ? {} : null },
  { intent: 'redo', actionId: 'canvas.redo', card: null, mcpTool: 'redo_my_edit',
    match: (w) => re(String.raw`redo(?:\s+(?:that|it|this))?|do\s+(?:that|it)\s+again`).test(w) ? {} : null },

  // ── recipes (enterprise). "Make a recipe" stays with the recipe card and its install wizard. ───
  { intent: 'recipes.pauseMine', actionId: 'recipes.pauseMine', card: 'recipe-status', mcpTool: 'recipes_pause_mine',
    match: (w) => {
      const m = w.match(re(String.raw`(pause|stop|turn\s+off|resume|restart|turn\s+on|unpause)\s+(?:all\s+(?:of\s+)?)?(?:my|the|our)\s+recipes`))
      return m ? { paused: /^(?:pause|stop|turn\s+off)/i.test(m[1]) } : null
    } },
  { intent: 'recipes.run', actionId: 'recipes.run', card: 'recipe-status', mcpTool: 'recipes_run',
    match: (w) => {
      const m = w.match(re(String.raw`run\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+recipe(?:\s+now)?|run\s+recipe\s+(.+?)(?:\s+now)?`))
      return m ? { name: quoted(m[1] || m[2]) } : null
    } },
  { intent: 'recipes.list', actionId: 'recipes.mine', card: 'recipe-status', mcpTool: 'recipes_mine',
    match: (w) => re(String.raw`(?:list|show|see)(?:\s+(?:me|us))?\s+(?:all\s+)?(?:my|the|our)\s+recipes|what\s+(?:are\s+)?(?:my|our)\s+recipes(?:\s+doing)?|which\s+recipes\s+(?:are\s+)?running`).test(w) ? {} : null },

  // ── a recipe's slates synced to a GitHub repository (Sync to GitHub, every recipe) ──────────────
  // "Make a recipe that keeps our roadmap in acme/web docs" is a new recipe (recipes.draft), never one of these:
  // nothing here starts with make, create, build or set up, and each pattern is anchored at both ends.
  // "do I need to merge anything?", "is there a pull request waiting?": the Sync to GitHub pull requests waiting for a
  // review and merge in this slate's project (recipes.list's pullRequest), with the same call to action as the recipe card
  { intent: 'recipes.pullRequestsWaiting', actionId: 'recipes.list', card: 'repo-sync', mcpTool: 'recipes_list',
    match: (w, raw) => mergeQuestion(commandWords(raw ?? w)) },
  { intent: 'recipes.repoSync', actionId: 'recipes.setRepoSync', card: 'repo-sync', mcpTool: 'recipes_set_repo_sync',
    match: (w, raw) => repoSyncWords(commandWords(raw ?? w), true) },
  { intent: 'recipes.repoSyncOff', actionId: 'recipes.setRepoSync', card: 'repo-sync', mcpTool: 'recipes_set_repo_sync',
    match: (w, raw) => repoSyncWords(commandWords(raw ?? w), false) },
  { intent: 'recipes.saveToRepo', actionId: 'recipes.saveNow', card: 'recipe-status', mcpTool: 'recipes_save_now',
    match: (w, raw) => {
      const m = commandWords(raw ?? w).match(re(String.raw`(?:save|push|send|commit)\s+(.+?)\s+to\s+(?:the\s+|our\s+|my\s+|its\s+)?(?:github\s+)?(?:repo|repository|github)(?:\s+now)?`))
      if (!m || /\b(?:a|an)\s+recipe\b/i.test(m[1])) return null
      return { name: recipeNameIn(m[1]) }
    } },
  { intent: 'recipes.repoSyncStatus', actionId: 'recipes.repoSyncStatus', card: 'repo-sync', mcpTool: 'recipes_repo_sync_status',
    match: (w, raw) => {
      const typed = commandWords(raw ?? w)
      const m = typed.match(re(String.raw`where\s+(?:does|do|is|are)\s+(.+?)\s+(?:sync(?:ing|ed)?|saved?|kept|going)(?:\s+to)?`))
        || typed.match(re(String.raw`(?:is|are)\s+(.+?)\s+(?:synced|syncing|kept\s+in\s+sync)(?:\s+(?:to|with|in)\s+(?:the\s+|our\s+|a\s+)?(?:github\s+)?(?:repo|repository|github))?`))
        || typed.match(re(String.raw`(?:show|what\s+is)\s+(?:the\s+)?(?:github|repo)\s+sync(?:\s+status)?\s+(?:of|for)\s+(.+?)`))
      if (!m || /\b(?:board|cards?|linear|notes?|vote|changes?|work|edits?)\b/i.test(m[1])) return null
      // about a recipe or a repository, never any question with "saved" or "synced" in it
      // ("is diagrams as code synced": a Diagrams as code recipe, named without the word recipe)
      if (!/\b(?:github|repo|repository|recipe)\b/i.test(typed) && !/\bas\s+code\b/i.test(m[1]) && !/^(?:this|it)(?:\s+(?:slate|diagram))?$/i.test(m[1].trim())) return null
      return { name: recipeNameIn(m[1]), ...(meansThisSlate(m[1]) && { here: true }) }
    } },

  // ── the library ────────────────────────────────────────────────────────────────────────────────
  { intent: 'library.submit', actionId: 'library.submit', card: 'publish', mcpTool: 'submit_to_library',
    match: (w) => re(String.raw`(?:submit|publish|share|send)(?:\s+(?:this|this\s+slate|it|the\s+slate))?\s+to\s+the\s+(?:shared\s+|public\s+)?library|(?:submit|publish)\s+to\s+library|publish\s+(?:this|it)\s+in\s+the\s+library`).test(w) ? {} : null },

  // ── the brand kit ──────────────────────────────────────────────────────────────────────────────
  { intent: 'brand.apply', actionId: 'brand.apply', card: 'brand-preview', mcpTool: 'apply_brand_kit',
    match: (w) => re(String.raw`(?:apply|use|put\s+on|add)\s+(?:our\s+|the\s+|my\s+|the\s+team'?s\s+|our\s+team'?s\s+)?brand(?:\s+kit|\s+colou?rs|\s+style|ing)?(?:\s+(?:to\s+this(?:\s+slate)?|here|on\s+this(?:\s+slate)?))?|(?:brand|style)\s+this(?:\s+slate)?(?:\s+with\s+(?:our\s+)?brand(?:\s+kit)?)?|make\s+(?:this|it)\s+on[-\s]brand`).test(w) ? {} : null },

  // ── the facts on an infographic slate (the Facts and sources panel's Edit and Re-lay out from facts) ───
  ...INFOGRAPHIC_FACT_ROWS,
]
