// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Whether a text, taken whole, is a statement that does something, for a call to a server outside our gallery
// (money.mjs). Such a text makes the call wait; no text ever lets one go. Three kinds:
//   - SQL with a writing statement in it, first or after a ";": "delete from orders". SQL Server needs no ";", so its scripts
//     ("set nocount on", "use shop", "go") are read at each line that begins a statement too (scriptActs);
//     What stands in "if", "case", "loop" and other blocks is read on its own (blockActs);
//   - SQL that calls a function sql-read.mjs does not list: "select place_order(42)", "set x = place_order(42)";
//   - GraphQL with a mutation in it: "mutation { placeOrder(id: 1) { id } }".
// Ordinary words begin the same way ("create button broken", "update from Sam"), so a statement counts only when its
// own grammar follows its first word. Words that happen to be a whole statement ("truncate text") count too.
// Read this way in both spellings databases have of a quote and a comment. Not read: a statement inside a longer text, on
// a line of its own or not, one in single quotes or backticks, one cut in half or encoded, what only one database writes
// ("insert all into", "insert into orders format"), statements that begin with other words ("bulk insert", "kill 52"), a "begin"
// with a label, a function called anywhere but in a "select", "set", "declare" and the like ("print settle(1)", "if settle(1) = 1"), the languages
// of other databases, and what looks like plain words either way: "delete orders", "exec settle", "create database shop",
// "delete from orders old", "create table notes(a)", "set size = large (12)", and "use shop drop table orders" on one line.
// Time grows with a text's length and no faster: whatever looks ahead keeps what it found (Statement, ahead).
import { unknownCalls } from './sql-read.mjs'

const set = (words) => new Set(words.trim().split(/\s+/))

// ---------- SQL, a piece at a time ----------

const SPACE = /\s+/y
const WORD = /[\p{L}_][\p{L}\p{N}_$]*/uy
const NUMBER = /\d[\d_]*(?:\.\d+)?/y
const DOLLAR = /\$(?:[A-Za-z_]\w*)?\$/y
const BRACKET = /\[[^[\]]{0,200}\]/y
const VARIABLE = /(?:@@?|:|\$)\w+/y
const at = (pattern, text, i) => {
  pattern.lastIndex = i
  return pattern.test(text) ? text.slice(i, pattern.lastIndex) : null
}
// Where a quoted text ends, or -1. slashes: a backslash keeps the next letter in it.
function closes(text, quote, from, slashes) {
  for (let j = from; j < text.length; j++) {
    if (slashes && text[j] === '\\') j++
    else if (text[j] === quote) {
      if (text[j + 1] !== quote) return j
      j++
    }
  }
  return -1
}
// Where the line after this one begins.
function lineEnd(text, i) {
  const end = text.indexOf('\n', i)
  return end < 0 ? text.length : end + 1
}
/**
 * The tokens of a text, in the shape sql-read.mjs has them, with the word as written (raw) and whether something stands
 * before it (gap), or whether it is the first of its line (line). A sign is one character. What does not close, or is not
 * SQL, is a sign too: it is never an error.
 * mysql: its backslashes, its "#" comments and its comments that run.
 */
function tokensOf(text, mysql) {
  const out = []
  const add = (kind, value, raw, length) => {
    out.push({ kind, value, raw, gap: i > 0 && end !== i, line, go: false, opens: false, begins: false })
    i += length
    end = i
    line = false
  }
  let i = 0
  let end = 0
  let line = true
  let ran = false
  const open = {} // what never closes, once met
  let tags = null // where each "$tag$" stands last
  while (i < text.length) {
    const c = text[i]
    // The commonest signs first: they need no more looking at.
    if (c === '(' || c === ')' || c === ';' || c === ',') {
      add('sign', c, c, 1)
      continue
    }
    if (c === ' ' && text[i + 1] > ' ' && text[i + 1] < '\x7f') {
      i++
      continue
    }
    const space = at(SPACE, text, i)
    if (space) {
      i += space.length
      line ||= /[\r\n]/.test(space)
      continue
    }
    if (c === '-' && text[i + 1] === '-' && (!mysql || /^\s?$/.test(text[i + 2] || ''))) {
      i = lineEnd(text, i)
      line = true
      continue
    }
    if (ran && c === '*' && text[i + 1] === '/') {
      i += 2
      continue
    }
    if (c === '#' && mysql) {
      i = lineEnd(text, i)
      line = true
      continue
    }
    if (c === '/' && text[i + 1] === '*') {
      const runs = mysql && /^M?!\d*/.exec(text.slice(i + 2, i + 12))
      const close = runs || open['/*'] ? -1 : text.indexOf('*/', i + 2)
      if (runs) {
        i += 2 + runs[0].length
        ran = true
      }
      else if (close >= 0) i = close + 2
      else {
        open['/*'] = true
        add('sign', '/', '/', 1)
      }
      continue
    }
    if ((c === "'" || c === '"' || c === '`') && !open[c]) {
      const close = closes(text, c, i + 1, mysql && c !== '`')
      if (close > 0) add(c === "'" ? 'text' : 'name', text.slice(i + 1, Math.min(close, i + 200)), null, close + 1 - i)
      else {
        open[c] = true
        add('sign', c, c, 1)
      }
      continue
    }
    const tag = c === '$' && at(DOLLAR, text, i)
    if (tag) {
      tags ??= new Map(Array.from(text.matchAll(/(?=(\$(?:[A-Za-z_]\w*)?\$))/g), (found) => [found[1], found.index]))
      if (tags.get(tag) >= i + tag.length) {
        add('text', '', null, text.indexOf(tag, i + tag.length) + tag.length - i)
        continue
      }
    }
    const bracket = c === '[' && at(BRACKET, text, i)
    if (bracket) {
      add(/^\[[\p{L}_]/u.test(bracket) ? 'name' : 'value', bracket.slice(1, -1), null, bracket.length)
      continue
    }
    const word = at(WORD, text, i)
    // N'...', E'...': the letter is part of the text.
    if (word?.length === 1 && text[i + 1] === "'" && /[nebx]/i.test(word)) {
      i++
      continue
    }
    if (word) {
      add('word', word.toLowerCase(), word, word.length)
      continue
    }
    const number = at(NUMBER, text, i)
    const value = number || (/[@:$]/.test(c) && text[i - 1] !== ':' && at(VARIABLE, text, i))
    if (value) add('value', number ? '0' : '@', value, value.length)
    else add('sign', c, c, 1)
  }
  return out
}

// ---------- the grammar of a statement that writes ----------

// Words of the language: never a thing's own name.
const RESERVED = set(`
  select from where table set values into insert delete update create drop alter on in and or not as join using order group by union with for to
  is null like between having limit case when then else end exists distinct all any truncate grant revoke call merge
`)
// More of them: between two of these, or beside one, words are SQL and not a sentence.
const SPOKEN = set(`
  some array row recursive materialized offset ilike sets rollup cube within partition asc desc nulls first last true false interval date time timestamp
  at zone collate escape return returning inner left right full outer cross natural top fetch next rows only unique div mod xor rlike regexp similar
  double precision varying over filter lateral intersect except distinct begin explain binary against current unknown isnull notnull overlaps cascade
`)
const KINDS = set(`
  table view index database schema function procedure trigger user role login sequence extension type policy rule event server publication subscription
  tablespace synonym aggregate stage stream pipe task warehouse queue macro secret package partition statistics
`)
const BEFORE_KIND = set(`
  or replace alter global local temp temporary unique unlogged external materialized recursive virtual transient foreign volatile dynamic clustered
  nonclustered fulltext spatial bitmap constraint secure force public private
`)
const CALLED = set('function procedure aggregate')
const SHOWN = set('table view index database schema')
const PRIVILEGES = set('select insert update delete truncate references trigger usage execute create connect temporary all alter drop index control')
const USER_OPTIONS = set('password login nologin superuser nosuperuser createdb createrole encrypted inherit replication valid connection identified')
const spoken = (token) => RESERVED.has(token.value) || SPOKEN.has(token.value)
// A word that is a name by its looks: place_order, orders2, placeOrder.
const NAMED = /[_\d$]|[a-z][A-Z]/

class Statement {
  // One statement of a text: its tokens from start to end; closed: a ";" ends it, and SQL or nothing follows; lines: a line
  // that begins another ends it too. ahead: what looking ahead in this text found, for all of its statements (ahead below).
  constructor({ tokens, pairs, ahead }, start, end, closed, lines = false) {
    this.t = tokens
    this.pairs = pairs
    this.ahead = ahead
    this.start = start
    this.end = end
    this.closed = closed
    this.lines = lines
    this.asked = false
    this.looks = 60
    this.sql = false
  }

  word(i, ...words) {
    return i < this.end && this.t[i].kind === 'word' && (!words.length || words.includes(this.t[i].value))
  }

  sign(i, value) {
    return i >= 0 && i < this.end && this.t[i].kind === 'sign' && this.t[i].value === value
  }

  text(i) {
    return i < this.end && (this.t[i].kind === 'text' || this.t[i].kind === 'value')
  }

  // Past all of these words that stand here. Once passed, none of them is looked at again for the same words.
  skip(i, ...words) {
    return this.word(i, ...words) ? this.past(i, new Set(words), words.join(' ')) : i
  }

  past(i, words, key) {
    const past = found(this.ahead.skips, key)
    if (!(past.from <= i && i < past.to)) {
      past.from = i
      for (past.to = i + 1; this.t[past.to]?.kind === 'word' && words.has(this.t[past.to].value);) past.to++
    }
    return Math.min(past.to, this.end)
  }

  // Past "( ... )", or i where there is none.
  group(i) {
    return this.sign(i, '(') && this.pairs[i] < this.end ? this.pairs[i] + 1 : i
  }

  // Past a name ("shop.orders", "[Order lines]", "#new"), or -1. named: it can only be one.
  name(i) {
    if (this.sign(i, '#')) i++
    let named = this.sign(i - 1, '#')
    for (;;) {
      const token = this.t[i]
      if (i >= this.end || !(token.kind === 'name' || (token.kind === 'word' && !RESERVED.has(token.value)))) return -1
      named ||= token.kind === 'name' || NAMED.test(token.raw)
      i++
      if (!this.sign(i, '.') || this.t[i].gap) break
      named = true
      i++
      if (this.sign(i, '.')) i++
    }
    this.named = named
    return i
  }

  // Past names with commas between them, or -1.
  names(i) {
    let named = false
    for (;;) {
      i = this.name(i)
      if (i < 0) return -1
      named ||= this.named
      if (!this.sign(i, ',')) break
      i++
    }
    this.named = named
    return i
  }

  // Whether the statement ends here: "end" closes the block it is in.
  ends(i) {
    return i >= this.end || this.word(i, 'end', 'commit') || (this.lines && this.t[i].begins)
  }

  // Or another part follows: "else", "select @@rowcount", or a line "select * ...".
  stops(i) {
    if (this.ends(i)) return true
    if (this.word(i, 'else')) return this.asked || this.lines
    return this.word(i, 'select') && i + 1 < this.end && (this.t[i + 1].kind === 'value' ? this.t[i + 1].raw?.startsWith('@@') : this.t[i].line && this.sign(i + 1, '*'))
  }

  // Whether the "if" this begins with asks what no sentence does, up to here: "if n > 0", "if exists (select ...)".
  asks(to) {
    return this.t.slice(this.start + 1, Math.min(to, this.start + 60)).some((token) => (token.kind === 'sign' ? /[=<>]/.test(token.value) : token.kind === 'word' && token.value === 'select')) && this.works(this.start + 1, to)
  }

  // Something SQL could work out, and no sentence: in one, words with nothing between them stand side by side.
  works(i, end = this.end) {
    if (i >= end) return false
    let said = false
    for (let left = 60; i < end && left && !(this.lines && this.t[i].begins); left--) {
      const plain = this.t[i].kind === 'name' || (this.t[i].kind === 'word' && !spoken(this.t[i]))
      if (said && plain) return false
      said = plain
      i = Math.max(this.group(i), i + 1)
    }
    return true
  }

  // "a = 1", "(a, b) = (1, 2)", "a += 1"
  assigns(i) {
    let next = this.sign(i, '(') ? this.group(i) : this.name(i)
    if (next < 0 || next === i) return false
    if (next < this.end && this.t[next].kind === 'value') next++
    if (next < this.end && this.t[next].kind === 'sign' && !this.sign(next, '=')) next++
    return this.sign(next, '=')
  }

  // Whether "name (" calls something that is not a listed function. "worker (urgent)" is words of a sentence, where nothing
  // says what "urgent" is; and "file(s)" is one or more files.
  calls(open) {
    const name = this.t[open - 1]
    const close = this.pairs[open]
    if (close >= this.end) return false
    const named = name.kind !== 'word' || NAMED.test(name.raw) || this.sign(open - 2, '.')
    if (named) return !this.t[open].gap || close === open + 1 || this.works(open + 1, close)
    const inside = this.t.slice(open + 1, Math.min(close, open + 40))
    if (!this.t[open].gap) return !(inside.length === 1 && inside[0].kind === 'word' && inside[0].value === 's' && this.plural())
    if (open - 2 > this.start && this.t[open - 2].kind === 'word' && !spoken(this.t[open - 2])) return false
    const words = inside.length > 0 && inside.every((token) => token.kind === 'word' && !NAMED.test(token.raw) && !/^(null|true|false|default)$/.test(token.value))
    return words ? Boolean(this.from) : !inside.length || this.works(open + 1, close)
  }

  // Whether what a name is given, from here on, calls a function that is not a listed one: "set x = settle(1)". sure: only SQL
  // begins so. If not, nor in a block or with a ";" and nothing after it (sql), "set size = large (12)" is words, with the space.
  gives(from, sure) {
    let to = from
    let inner = from // past the brackets it is in
    let brackets = false
    let selects = false
    let reads = false
    // As far as the next line that goes on with something else.
    const over = () => {
      const [token, prev] = [this.t[to], this.t[to - 1]]
      if (this.word(to, 'set') || (this.lines && token.begins)) return true
      if (!token.line || to <= inner) return false
      if (token.kind !== 'word') return this.sign(to, '-') && this.t[this.start - 1]?.value === '-'
      return (leads(token) || !spoken(token)) && (prev.kind === 'sign' ? prev.value === ')' : prev.kind !== 'word' || !spoken(prev))
    }
    for (; to < this.end && !over(); to++) {
      brackets ||= this.sign(to, '(')
      if (to >= inner) inner = Math.max(this.group(to) - 1, inner)
      selects ||= this.word(to, 'select') && (to === from || this.sign(to - 1, '('))
      reads ||= selects && this.word(to, 'from')
    }
    if (!brackets) return false
    sure ||= this.sql && to === this.end
    const before = this.from
    this.from = reads
    const calls = unknownCalls(this.t, from, to).some((open) => {
      const name = this.t[open - 1]
      const dotted = this.sign(open - 2, '.')
      const prev = this.t[open - 2]
      // A quoted text, a color, and a kind of value ("@b nvarchar(50)", "as nvarchar(50)", "id nvarchar(50)") are no calls.
      if (name.kind === 'text' || STYLES.has(name.value)) return false
      if (open - 2 >= from && !dotted && (prev.kind === 'word' ? prev.value === 'as' || (!selects && !spoken(prev)) : prev.kind !== 'sign')) return false
      const inside = this.t[open + 1]
      if (this.t[open].gap && !sure && !selects && !(dotted && (this.pairs[open] === open + 1 || inside?.kind === 'value' || inside?.kind === 'text'))) return false
      return this.calls(open)
    })
    this.from = before
    return calls
  }

  // "set x = settle(1)", "set (a, b) = (select settle(1), 2)", "set @x = settle(1)".
  sets(i) {
    i = this.skip(i, 'session', 'local', 'global', 'persist')
    const sure = this.t[i]?.kind === 'value' && this.t[i].value === '@'
    // Among other words, only one that gives a variable its value.
    if (!sure && !this.lines && !this.word(this.start, 'set')) return false
    let j = i
    if (sure) j = this.sign(i + 1, '.') ? this.name(i + 2) : i + 1
    else if (!this.sign(i, '=')) j = this.sign(i, '(') ? this.group(i) : this.name(i)
    if (j < 0) return false
    if (j < this.end && this.t[j].kind === 'value') j++
    if (j < this.end && this.t[j].kind === 'sign' && !this.sign(j, '=')) j++
    return this.sign(j, '=') && this.gives(j + 1, sure)
  }

  // "declare @x int = settle(1)", "declare x default settle(1)", "declare c cursor for select settle(1)".
  declares(i) {
    const sure = this.t[i]?.kind === 'value' && this.t[i].value === '@'
    i = sure ? i + 1 : this.names(i)
    if (i < 0) return false
    let cursor = false
    for (let left = sure ? Infinity : 8; i < this.end && left && !(this.lines && this.t[i].begins); left--) {
      if (this.sign(i, '=') || this.word(i, 'default') || (cursor && this.word(i, 'for') && this.word(i + 1, 'select', 'with'))) return this.gives(i + 1, sure)
      cursor ||= this.word(i, 'cursor')
      i = Math.max(this.group(i), i + 1)
    }
    return false
  }

  // Whether "s" stands nowhere but in "(s)", and nowhere after this statement.
  plural() {
    // Where it stands last, or never when one stands in another way.
    this.ahead.plural ??= this.t.reduce((last, { value }, k) => (value !== 's' ? last : this.pairs[k - 1] === k + 1 ? Math.max(last, k) : Infinity), 0)
    return this.ahead.plural <= this.end
  }

  insert(i, replaces = false) {
    let j = this.skip(i, 'or', 'replace', 'ignore', 'abort', 'fail', 'rollback', 'low_priority', 'high_priority', 'delayed', 'overwrite', 'first')
    const into = this.word(j, 'into') || this.word(j - 1, 'overwrite')
    j = this.skip(j, 'into', 'table', 'only', 'function')
    j = this.name(j)
    if (j < 0) return false
    const named = this.named
    if (this.word(j, 'partition')) j = this.group(j + 1)
    if (this.word(j, 'as')) j++
    const columns = this.group(j) > j
    if (this.word(j) && !RESERVED.has(this.t[j].value) && !this.word(j, 'default', 'overriding', 'output', 'value', 'format', 'exec', 'execute')) j++
    j = this.group(j)
    if (this.word(j, 'overriding', 'output')) return true
    if (this.word(j, 'values', 'value')) return this.sign(j + 1, '(') || this.word(j + 1, 'row') || (into && this.text(j + 1))
    if (!(into || columns || named) || (replaces && !into)) return false
    if (this.word(j, 'default')) return this.word(j + 1, 'values')
    if (this.word(j, 'set')) return this.assigns(j + 1)
    if (this.sign(j, '(')) return this.word(j + 1, 'select', 'with', 'values')
    return this.word(j, 'select', 'with', 'table', 'exec', 'execute') && !this.ends(j + 1)
  }

  // What may follow the table a statement deletes from: its end, a condition, or its short name.
  deletes(i) {
    const named = this.named
    if (this.stops(i)) return true
    const goes = (j) => (this.word(j, 'where') && (this.word(j + 1, 'current') || this.works(j + 1))) || (this.word(j, 'using') && this.works(j + 1)) || (this.word(j, 'inner', 'left', 'join', 'cross') && this.later(j, 'on')) || this.word(j, 'returning', 'output', 'option') || (this.word(j, 'limit') && this.text(j + 1)) || (this.word(j, 'order') && this.word(j + 1, 'by')) || (this.word(j, 'with', 'partition') && this.sign(j + 1, '(')) || (this.word(j, 'not') && this.word(j + 1, 'indexed') && this.word(j + 2, 'where') && this.works(j + 3)) || this.sign(j, ',')
    if (goes(i) || (this.sign(i, '*') && this.stops(i + 1))) return true
    const as = this.word(i, 'as')
    const next = this.name(as ? i + 1 : i)
    if (next < 0) return false
    if (goes(next)) return true
    // "delete from orders o", not "delete from old list".
    const short = this.t[next - 1].value.length < 3 && this.t[next - 1].value[0] === this.t[i - 1].value[0]
    return this.stops(next) && (as || named || this.named || short || this.closed)
  }

  delete(i) {
    let j = this.skip(i, 'low_priority', 'quick', 'ignore')
    if (this.word(j, 'top')) j = this.group(j + 1)
    if (this.word(j, 'from')) {
      j = this.name(this.skip(j + 1, 'only'))
      return j > 0 && this.deletes(j)
    }
    j = this.names(j)
    if (j < 0) return false
    // "delete orders where paid = 1", "delete o from orders o join ...", never "delete page from site".
    if (this.word(j, 'where')) return this.works(j + 1) && this.t.slice(j + 1, Math.min(this.end, j + 40)).some((token) => token.kind !== 'word')
    if (!this.word(j, 'from')) return false
    const from = this.name(j + 1)
    return from > 0 && !this.stops(from) && this.deletes(from)
  }

  update(i) {
    let j = this.skip(i, 'or', 'replace', 'ignore', 'abort', 'fail', 'rollback', 'low_priority', 'only')
    if (this.word(j, 'top')) j = this.group(j + 1)
    j = this.name(j)
    if (j < 0) return false
    if (this.word(j, 'with')) j = this.group(j + 1)
    if (this.word(j, 'as')) j++
    if (!this.word(j, 'set')) {
      const alias = this.name(j)
      if (alias > 0) j = alias
    }
    if (this.word(j, 'set')) return this.assigns(j + 1)
    if (!this.sign(j, ',') && !this.word(j, 'join', 'inner', 'left', 'right', 'cross')) return false
    for (; j < this.end; j = Math.max(this.group(j), j + 1)) if (--this.ahead.left < 0 || (this.word(j, 'set') && this.assigns(j + 1))) return true
    return false
  }

  merge(i) {
    let j = this.name(this.skip(i, 'into'))
    if (j < 0) return false
    if (this.word(j, 'as')) j++
    if (!this.word(j, 'using')) j = this.name(j)
    return j > 0 && this.word(j, 'using') && this.later(j, 'when', 'matched', 'not')
  }

  // Whether this word comes later, with one of these after it.
  later(i, word, ...after) {
    const next = found(this.ahead.laters, [word, ...after].join(' '))
    if (!(next.from <= i && i <= next.to)) {
      const is = (k, words) => this.t[k]?.kind === 'word' && words.includes(this.t[k].value)
      let k = i
      // What was looked through from further on needs no second look.
      while (k < this.t.length && !(is(k, [word]) && (!after.length || is(k + 1, after)))) k = k === next.from ? Math.min(next.to, this.t.length) : k + 1
      Object.assign(next, { from: i, to: k < this.t.length ? k : Infinity })
    }
    return next.to + (after.length ? 1 : 0) < this.end
  }

  // A thing's kind, past the words before it: "or replace temporary table". -1 where there is none.
  kind(i) {
    if (this.word(i) && BEFORE_KIND.has(this.t[i].value)) i = this.past(i, BEFORE_KIND, 'kind')
    return this.word(i) && KINDS.has(this.t[i].value) ? i : -1
  }

  create(i) {
    const at = this.kind(i)
    if (at < 0) return false
    const kind = this.t[at].value
    let j = this.skip(at + 1, 'concurrently')
    if (kind === 'index' && this.word(j, 'on')) return this.name(j + 1) > 0 && this.sign(this.name(j + 1), '(')
    const sure = this.word(j, 'if')
    j = this.name(this.skip(j, 'if', 'not', 'exists'))
    if (j < 0) return false
    const named = this.named
    if (sure || (this.ends(j) && (this.closed || named))) return true
    const next = (...words) => this.word(j, ...words)
    if (kind === 'table') return (this.sign(j, '(') && this.pairs[j] - j > 2) || (next('as') && (this.word(j + 1, 'select', 'with') || this.sign(j + 1, '('))) || next('like', 'clone', 'using', 'partition')
    if (kind === 'view') {
      const as = this.group(j)
      return this.word(as, 'as') && (this.word(as + 1, 'select', 'with', 'values') || this.sign(as + 1, '(')) || (this.word(as, 'with') && this.later(as, 'select'))
    }
    if (kind === 'index') return next('on') && this.name(j + 1) > 0 && (this.sign(this.name(j + 1), '(') || this.word(this.name(j + 1), 'using'))
    if (CALLED.has(kind)) return this.word(this.group(j), 'returns', 'return', 'as', 'is', 'begin', 'language')
    if (kind === 'trigger') return (next('before', 'after', 'instead') && this.word(j + 1, 'insert', 'update', 'delete', 'of')) || (next('on') && this.name(j + 1) > 0 && !this.ends(this.name(j + 1)))
    if (kind === 'user' || kind === 'role' || kind === 'login') return this.word(j, ...USER_OPTIONS) || (next('with', 'in') && this.word(j + 1, 'role', 'default', ...USER_OPTIONS))
    if (kind === 'policy') return next('on') && this.name(j + 1) > 0 && this.word(this.name(j + 1), 'for', 'to', 'using', 'with', 'as')
    if (kind === 'type') return next('as') && (this.word(j + 1, 'enum', 'object', 'table', 'range') || this.sign(j + 1, '('))
    if (kind === 'sequence') return next('start', 'increment', 'minvalue', 'maxvalue', 'cache', 'owned')
    if (kind === 'synonym') return next('for') && this.name(j + 1) > 0
    if (kind === 'event' || kind === 'rule') return next('on', 'as') && this.word(j + 1, 'schedule', 'on')
    return next('authorization', 'character', 'collate', 'template', 'encoding', 'options') || (next('with') && (this.sign(j + 1, '(') || this.word(j + 1, 'owner', 'encoding', 'template', 'schema', 'version'))) || (this.word(j) && this.sign(j + 1, '='))
  }

  alter(i) {
    if (this.word(i, 'system', 'session')) return this.word(i + 1, 'set', 'reset') && this.name(i + 2) > 0
    const at = this.kind(i)
    if (at < 0) return false
    const j = this.name(this.skip(at + 1, 'if', 'exists', 'only', 'concurrently'))
    if (j < 0) return false
    const then = this.word(this.group(j)) ? this.group(j) : j
    if (['user', 'role', 'login'].includes(this.t[at].value) && (this.word(then, ...USER_OPTIONS) || (this.word(then, 'with') && this.word(then + 1, ...USER_OPTIONS)))) return true
    return this.word(then, 'add', 'drop', 'alter', 'modify', 'rename', 'change', 'set', 'reset', 'owner', 'enable', 'disable', 'attach', 'detach', 'delete', 'update', 'validate', 'engine', 'convert', 'replace', 'switch', 'refresh', 'suspend', 'resume', 'restart', 'increment', 'as') && !this.ends(then + 1)
  }

  drop(i) {
    const at = this.kind(i)
    if (at < 0) return false
    const j = this.names(this.skip(at + 1, 'if', 'exists', 'concurrently'))
    if (j < 0) return false
    const kind = this.t[at].value
    const sure = this.word(at + 1, 'if') || this.named || this.closed || SHOWN.has(kind)
    const past = CALLED.has(kind) ? this.group(j) : j
    if (this.stops(past)) return past > j || sure
    return this.word(past, 'cascade', 'restrict', 'purge', 'force') ? this.stops(past + 1) : ['index', 'trigger', 'policy', 'rule'].includes(kind) && this.word(past, 'on') && this.name(past + 1) > 0 && this.ends(this.name(past + 1))
  }

  truncate(i) {
    const j = this.names(this.skip(i, 'table', 'only', 'if', 'exists'))
    return j > 0 && (this.stops(j) || this.word(j, 'cascade', 'restrict', 'restart', 'continue', 'partition'))
  }

  call(i) {
    const j = this.name(i)
    if (j < 0) return false
    if (this.sign(j, '(')) return this.calls(j)
    return this.stops(j) && (this.named || this.closed)
  }

  execute(i) {
    if (this.sign(i, '(')) return this.t.slice(i, i + 8).some((token) => token.kind === 'text' || token.kind === 'value')
    if (this.word(i, 'immediate')) return !this.ends(i + 1)
    let j = this.skip(i, 'procedure', 'function')
    if (this.text(j) && this.sign(j + 1, '=')) j += 2
    j = this.name(j)
    if (j < 0) return false
    if (this.sign(j, '(')) return this.calls(j)
    if (this.stops(j)) return this.named || this.closed
    return this.text(j) && (this.stops(j + 1) || this.sign(j + 1, ',') || this.sign(j + 1, '='))
  }

  do(i) {
    if (this.word(i, 'language')) i += 2
    if (i < this.end && this.t[i].kind === 'text') return this.ends(i + 1) || this.word(i + 1, 'language')
    const j = this.name(i)
    return j > 0 && this.sign(j, '(') && this.calls(j)
  }

  grant(i, to = 'to') {
    let j = this.skip(i, 'grant', 'admin', 'option', 'for')
    if (!this.word(j) || !PRIVILEGES.has(this.t[j].value)) {
      j = this.names(j)
      const named = this.named
      if (!(j > 0 && this.word(j, to) && (named || this.closed))) return false
      // To whom: a name, or one in quotes.
      const whom = this.name(j + 1)
      return whom < 0 || this.ends(whom)
    }
    return this.later(j, to)
  }

  copy(i) {
    if (this.sign(i, '(')) return this.word(i + 1, 'select', 'with') || (this.word(i + 1, 'insert', 'update', 'delete', 'merge') && this.writes(i + 1))
    // A place outside: a quoted address, "@stage".
    const place = (j) => this.text(j) || this.sign(j, '@') || this.sign(j, '(')
    if (this.word(i, 'into') && place(i + 1)) return this.later(i, 'from')
    const j = this.group(Math.max(this.name(this.skip(i, 'into')), i))
    return j > i && this.word(j, 'from', 'to') && (place(j + 1) || this.word(j + 1, 'stdin', 'stdout', 'program'))
  }

  // The rarer ones, each by what only it has.
  other(verb, i) {
    if (verb === 'load') return this.word(i, 'data') && ((this.later(i, 'infile') || this.later(i, 'inpath')) || (this.word(i + 1, 'into', 'overwrite') && this.later(i, 'files')))
    if (verb === 'unload') return this.sign(i, '(')
    if (verb === 'rename') return this.word(i, 'table') && this.name(i + 1) > 0 && this.word(this.name(i + 1), 'to') && this.name(this.name(i + 1) + 1) > 0
    if (verb === 'comment') return this.word(i, 'on') && this.later(i, 'is') && KINDS.has(this.t[i + 1]?.value)
    if (verb === 'refresh') return this.word(i, 'materialized') && this.word(i + 1, 'view') && this.name(this.skip(i + 2, 'concurrently')) > 0
    if (verb === 'pragma') return this.name(i) > 0 && (this.sign(this.name(i), '=') || this.sign(this.name(i), '('))
    if (verb === 'set') return (this.word(i, 'global', 'persist', 'password') && !this.ends(i + 1) && this.t.slice(i, i + 12).some((token) => token.kind === 'sign' && token.value === '=')) || this.sets(i)
    if (verb === 'backup' || verb === 'restore') return this.word(i, 'database', 'log', 'table') && this.name(i + 1) > 0 && this.word(this.name(i + 1), 'to', 'from') && this.t.slice(i, Math.min(this.end, i + 12)).some((token) => token.kind === 'text')
    return false
  }

  // Whether a statement that writes begins at this token.
  writes(i) {
    if (!this.word(i)) return false
    const verb = this.t[i].value
    if (verb === 'replace') return this.insert(i + 1, true)
    if (verb === 'exec') return this.execute(i + 1)
    if (verb === 'upsert') return this.insert(i + 1)
    if (verb === 'revoke') return this.grant(i + 1, 'from')
    if (OWN_RULE.has(verb)) return this[verb](i + 1)
    return this.other(verb, i + 1)
  }

  // Whether one that writes begins here, among others: some databases need nothing between two. "select all and delete from
  // the list" is a sentence.
  another(i) {
    if (this.t[i].kind !== 'word' || !VERBS.has(this.t[i].value) || this.word(i - 1, 'and', 'or', 'to') || this.sign(i - 1, ',') || this.sign(i - 1, '.')) return false
    const then = this.word(i - 1, 'then')
    // What it asks stands near its start: past so many of these, the answer stays.
    if (this.word(this.start, 'if') && this.looks-- > 0) this.asked = this.asks(then ? i - 1 : i)
    return (!then || this.asked) && this.writes(i)
  }

  // One that only reads by its first word: whether it writes further in, or calls what is not listed.
  acts() {
    const lead = this.t[this.start].value
    if (lead === 'with') {
      const j = this.group(Math.max(this.name(this.skip(this.start + 1, 'recursive')), this.start))
      if (!this.word(j, 'as') || !this.sign(this.skip(j + 1, 'not', 'materialized'), '(')) return false
    }
    if (lead === 'values' && !this.sign(this.start + 1, '(')) return false
    if (lead === 'explain' && !this.t.slice(this.start + 1, this.start + 12).some(leads)) return false
    // "if exists (...) delete from orders", never "if you delete from orders": what it asks is more than words.
    let asks = lead !== 'if' && lead !== 'while'
    let counts = false
    for (let i = this.start + 1; i < this.end; i++) {
      if (this.t[i].kind !== 'word') asks = true
      if (this.t[i].kind !== 'word' || !asks) continue
      const { value } = this.t[i]
      if (value === 'from') this.from = true
      if (this.another(i)) return true
      if (lead === 'select' && value === 'into') {
        const into = this.name(this.skip(i + 1, 'table', 'temp', 'temporary', 'unlogged'))
        if (into > 0 && (this.word(into, 'from') || (this.word(i + 1, 'outfile', 'dumpfile') && this.text(into)))) return true
      }
      if ((value === 'nextval' && this.sign(i - 1, '.')) || (value === 'next' && this.word(i + 1, 'value') && this.word(i + 2, 'for'))) counts = true
    }
    if (lead === 'declare' && this.declares(this.start + 1)) return true
    if (counts || !['select', 'with', 'values', 'explain'].includes(lead)) return counts
    return unknownCalls(this.t, this.start, this.end).some((open) => this.calls(open))
  }
}
// Those Statement has a rule for by their own name.
const OWN_RULE = set('insert delete update merge create alter drop truncate call execute do grant copy')
const VERBS = set('insert upsert replace delete update merge create alter drop truncate call exec execute do grant revoke copy load unload rename comment refresh pragma set backup restore')
const READS = set('select with values explain begin declare prepare if while')

// What a note gives a color or a size, and no function of a database's: "set color = rgb(0, 0, 0)".
const STYLES = set('rgb rgba hsl hsla var calc clamp')
// Where a block of statements ends ("end if"), and what a statement in one stands after.
const BLOCKS = set('if while for loop repeat case')
const INSIDE = set('then else do loop repeat begin')

const leads = (token) => token.kind === 'word' && (VERBS.has(token.value) || READS.has(token.value))
// What Statement keeps of looking ahead, for one list of words: from where it looked, and to where.
function found(kept, key) {
  if (!kept.has(key)) kept.set(key, { from: Infinity, to: -1 })
  return kept.get(key)
}

// A quick look first: whether anything at the start, or after a ";", begins like a statement, or like a comment before one;
// or a line like one of a SQL Server script. Every ";" is a start, one right after another too.
function maybeSql(text) {
  for (const [, signs, word] of text.matchAll(/(?<![^;])([^\p{L};]*)(\p{L}*)/gu)) {
    const first = word.toLowerCase()
    if (VERBS.has(first) || READS.has(first) || OPENS.has(first) || first === 'end' || first === 'until' || /--|#|\/\*/.test(signs)) return true
  }
  return /^[ \t]*(?:go|set)\b/im.test(text)
}

function sqlActs(tokens) {
  const pairs = [] // each "(" and where its ")" is
  const opens = [] // each ")" and where its "(" is
  const open = []
  const starts = []
  let fresh = true
  tokens.forEach((token, i) => {
    if (token.kind !== 'sign') {
      // The first word of a statement, whatever signs stand before it: "(select", "{ call".
      if (fresh && token.kind === 'word') starts.push(i)
      fresh = false
    } else if (token.value === ';') fresh = true
    else if (token.value === '(') {
      pairs[i] = Infinity
      open.push(i)
    } else if (token.value === ')' && open.length) {
      opens[i] = open.pop()
      pairs[opens[i]] = i
    }
  })
  // The next token from each on that is no ";".
  const after = new Array(tokens.length)
  for (let i = tokens.length - 1; i >= 0; i--) after[i] = tokens[i].kind === 'sign' && tokens[i].value === ';' ? after[i + 1] : tokens[i]
  // left: how far "update a, b ..." looks for its "set", all in all. A text that needs more is not said to do nothing.
  const text = { tokens, pairs, ahead: { skips: new Map(), laters: new Map(), plural: null, left: 50000 + tokens.length } }
  const past = (i) => {
    while (i < tokens.length && !(tokens[i].kind === 'sign' && tokens[i].value === ';')) i++
    return i
  }
  const blocks = blocksEnd(tokens, starts, past)
  if (blocks > 0 && blockActs(text, blocks, past)) return true
  let block = false
  let asked = false // after "if n > 0 select 1;": "else" may follow
  for (let start of starts) {
    if (asked && tokens[start].value === 'else' && tokens[start + 1]?.kind === 'word') start++
    const { value } = tokens[start]
    if (!leads(tokens[start])) continue
    const stop = past(start)
    // Brackets around a whole statement are not its own.
    let end = stop
    while (tokens[end - 1].kind === 'sign' && /[)}]/.test(tokens[end - 1].value) && !(opens[end - 1] >= start)) end--
    const next = after[stop + 1]
    const statement = new Statement(text, start, end, stop < tokens.length && (!next || leads(next) || next.value === 'commit' || start < blocks))
    statement.sql = stop < tokens.length && (!next || start < blocks)
    if (value === 'if') asked = branches(statement)
    if (VERBS.has(value) ? statement.writes(start) : statement.acts()) return true
    // "begin ...; end": a block of them, whatever is in it.
    if ((value === 'begin' || value === 'declare') && stop < tokens.length) block = true
    if (block && value === 'end') return true
  }
  return (block && tokens.some((token) => token.kind === 'word' && token.value === 'end')) || scriptActs(text, starts)
}

// Whether an "if" of SQL Server's has its first branch here, with no "then": "if n > 0 select 1".
function branches(statement) {
  const { t, start, end } = statement
  for (let i = start + 1; i < Math.min(end, start + 60); i = Math.max(statement.group(i), i + 1)) if (statement.word(i, 'select', 'print', 'set', 'return', 'exec', 'raiserror')) return t[i - 1].value !== ',' && statement.asks(i)
  return false
}

// Where the last block of statements ends ("...; end if", "until n > 5 end repeat"), or -1. No sentence ends one so: "; end for
// today" goes on.
function blocksEnd(tokens, starts, past) {
  let labels = null
  const over = (i) => !tokens[i] || (tokens[i].kind === 'sign' && tokens[i].value === ';')
  const label = (i) => {
    labels ??= new Set(tokens.filter((token, k) => token.kind === 'word' && tokens[k + 1]?.kind === 'sign' && /[:>]/.test(tokens[k + 1].value)).map((token) => token.value))
    return tokens[i].kind === 'word' && labels.has(tokens[i].value)
  }
  for (let k = starts.length - 1; k >= 0; k--) {
    let i = starts[k]
    if (tokens[i].value === 'until') i = past(i) - 2
    else if (tokens[i].value !== 'end') continue
    if (tokens[i]?.value === 'end' && tokens[i + 1]?.kind === 'word' && BLOCKS.has(tokens[i + 1].value) && (over(i + 2) || (label(i + 2) && over(i + 3)))) return i
  }
  return -1
}

// Whether a statement in such a block does something: "then delete from orders;", "loop call settle(1);", "do select settle(1);".
function blockActs(text, blocks, past) {
  const { tokens } = text
  let stop = -1
  let read = false // one that reads was read as far as the next ";"
  for (let i = 0; i < blocks; i++) {
    if (i > stop) {
      stop = past(i)
      read = false
    }
    if (tokens[i].kind !== 'word' || !INSIDE.has(tokens[i].value) || !leads(tokens[i + 1])) continue
    const { value } = tokens[i + 1]
    const reads = ['select', 'with', 'values', 'explain'].includes(value)
    if (reads ? read : !VERBS.has(value)) continue
    const statement = Object.assign(new Statement(text, i + 1, stop, true), { sql: true })
    if (reads ? statement.acts() : statement.writes(i + 1)) return true
    read ||= reads
  }
  return false
}

// ---------- SQL Server's scripts: statements with nothing between them ----------

// What else begins one of its statements, and does nothing by itself that counts here.
const OPENS = set('use go print waitfor raiserror throw return dbcc kill open fetch close deallocate save commit rollback checkpoint reconfigure deny disable enable bulk goto start show')
// Those that may begin a line no other database has.
const OWN = set('set print declare if while select commit return begin with fetch throw dbcc raiserror waitfor')
// What only it sets: "set nocount on".
const SETTINGS = set('nocount noexec parseonly fmtonly forceplan rowcount textsize lock_timeout datefirst dateformat arithabort arithignore')
// "Use cases", "use this": the start of a list or a sentence.
const NO_DATABASE = set('case cases it this these those that them')

/**
 * Whether a script of SQL Server's does something: its statements stand on lines of their own, with no ";". A text is one when a
 * line of it says so ("go", "set nocount on", "set @x = 1", "print 'x'" and what else opens() has, or "use shop" as its first), and then each line of it is
 * read as SQL. In any other text that begins like SQL, a line counts only when it can't be words: it has an "=", a name like
 * order_lines, "values (1" or "select *" in it. So "Update from Sam", and "Call Ada (555-1234)" on the next line, stay words.
 */
function scriptActs(text, starts) {
  const { tokens } = text
  // On one line, with nothing of a script's own in it: what sqlActs read is all there is.
  if (!tokens.some((token, i) => i > 0 && token.line) && !starts.some((i) => tokens[i].value === 'set' || OPENS.has(tokens[i].value))) return false
  const sign = (i, ...values) => tokens[i]?.kind === 'sign' && values.includes(tokens[i].value)
  const word = (i, ...values) => tokens[i]?.kind === 'word' && values.includes(tokens[i].value)
  const kind = (i, one) => tokens[i]?.kind === one
  const variable = (i) => kind(i, 'value') && tokens[i].value === '@'
  const over = (i) => !tokens[i] || tokens[i].line || sign(i, ';')
  // A line no other database has, and no sentence.
  const opens = (i) => {
    if (!OWN.has(tokens[i].value)) return false
    if (word(i, 'set')) return (variable(i + 1) && !over(i + 2)) || (kind(i + 1, 'word') && (SETTINGS.has(tokens[i + 1].value) || (tokens[i + 1].value.includes('_') && (word(i + 2, 'on', 'off') || word(i + 3, 'on', 'off'))) || (word(i + 1, 'transaction') && word(i + 2, 'isolation')) || (word(i + 1, 'statistics') && word(i + 2, 'io', 'time', 'xml', 'profile'))))
    if (word(i, 'print')) return kind(i + 1, 'text') || variable(i + 1)
    if (word(i, 'declare', 'if', 'while') && variable(i + 1)) return true
    if (word(i, 'select')) return variable(i + 1) && sign(i + 2, '=')
    if (word(i, 'commit', 'return')) return over(i + 1)
    if (word(i, 'begin')) return word(i + 1, 'tran', 'transaction', 'try') && over(i + 2)
    if (word(i, 'with')) return word(i + 2, 'as') && sign(i + 3, '(') && word(i + 4, 'select')
    if (word(i, 'fetch')) return word(i + 1, 'next') && word(i + 2, 'from')
    if (word(i, 'throw')) return kind(i + 1, 'value') && sign(i + 2, ',')
    if (word(i, 'dbcc')) return kind(i + 1, 'word') && sign(i + 2, '(') && !tokens[i + 2].gap
    return (word(i, 'raiserror') && sign(i + 1, '(')) || (word(i, 'waitfor') && word(i + 1, 'delay', 'time') && (kind(i + 2, 'text') || variable(i + 2)))
  }
  // Where a line begins another statement, and what stands before it has ended. "go": alone on its line, or with how many
  // times. "set" is a part of an update too.
  let sure = false
  const heads = new Set(starts)
  tokens.forEach((token, i) => {
    if (token.kind !== 'word' || !(token.line || heads.has(i)) || !(leads(token) || OPENS.has(token.value))) return
    token.opens = opens(i)
    if (!token.line) return
    token.go = token.value === 'go' && over(kind(i + 1, 'value') ? i + 2 : i + 1)
    token.begins = token.go || (token.value === 'set' ? token.opens : token.value !== 'go')
    sure ||= token.go || token.opens
  })
  const first = tokens[starts[0]]
  const sql = Boolean(first) && (leads(first) || OPENS.has(first.value))
  let used = false // after "use shop"
  let stop = -1
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token.kind !== 'word') continue
    const head = heads.has(i)
    if (!(head || token.begins || (token.line && token.value === 'set')) || token.go) continue
    const uses = head && word(i, 'use') && (kind(i + 1, 'name') || (kind(i + 1, 'word') && !NO_DATABASE.has(tokens[i + 1].value)))
    if (uses && (over(i + 2) || (word(i + 1, 'warehouse', 'role') && kind(i + 2, 'word') && over(i + 3)))) used = true
    if (!(token.opens || uses || (leads(token) && (sure || used || sql)))) continue
    if (stop < i) for (stop = i; stop < tokens.length && !(tokens[stop].kind === 'sign' && tokens[stop].value === ';');) stop++
    let end = i + 1
    // What an insert adds may stand on the next line.
    const adds = word(i, 'insert', 'replace', 'upsert')
    const sets = word(i, 'update', 'merge')
    while (end < stop && !(tokens[end].line && ((tokens[end].begins && !(adds && word(end, 'select', 'values'))) || (!sets && word(end, 'set'))))) end++
    const sayable = () => {
      // As far as the next item of a list.
      for (let k = i; k < end && !(tokens[k].line && sign(k, '-')); k++) {
        const one = tokens[k]
        if (one.kind === 'sign' ? /[=<>]/.test(one.value) : one.kind === 'word' && one.value.includes('_')) return false
        // "select settle(1)": a call with what no sentence has in brackets.
        if (word(i, 'select') && sign(k + 1, '(') && !tokens[k + 1].gap && one.kind === 'word' && (kind(k + 2, 'value') || kind(k + 2, 'text'))) return false
        if ((word(k, 'select') && sign(k + 1, '*')) || (word(k, 'values', 'value') && sign(k + 1, '(') && (kind(k + 2, 'value') || kind(k + 2, 'text')))) return false
      }
      return true
    }
    const line = token.opens || uses || !VERBS.has(token.value) ? new Statement(text, i, end, sure, true) : null
    const more = (from) => {
      for (let k = from; k < end; k++) if (line.another(k)) return true
      return false
    }
    if (token.opens) {
      sure = true
      if (more(i + 2)) return true
    }
    if (uses && !over(i + 2) && !sayable() && more(i + 2)) return true
    if (!leads(token) || !(sure || used || (sql && !sayable()))) continue
    if (VERBS.has(token.value) ? new Statement(text, i, stop, sure, true).writes(i) : line.acts()) return true
  }
  return false
}

// ---------- GraphQL ----------

const NAME = /[A-Za-z_]\w*/y
/** Whether a text is GraphQL with a mutation in it: one stands where a definition may, with what it asks for in brackets that close. */
function graphqlActs(text) {
  if (!text.includes('mutation')) return false
  // Past what is no part of the language's own signs: a comment, a string.
  const past = (i) => {
    if (text[i] === '#') {
      const line = text.indexOf('\n', i)
      return line < 0 ? text.length : line + 1
    }
    if (text.startsWith('"""', i)) {
      const close = text.indexOf('"""', i + 3)
      return close < 0 ? text.length : close + 3
    }
    if (text[i] !== '"') return i
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === '\\') j++
      else if (text[j] === '"' || text[j] === '\n') return j + 1
    }
    return text.length
  }
  // Past brackets and what is in them, or -1 where they do not close.
  const closed = (i, one, other) => {
    let depth = 0
    while (i < text.length) {
      const next = past(i)
      if (next > i) {
        i = next
        continue
      }
      if (text[i] === one) depth++
      else if (text[i] === other && !--depth) return i + 1
      i++
    }
    return -1
  }
  let fresh = true // where a definition may start
  for (let i = 0; i < text.length;) {
    const next = past(i)
    if (next > i) {
      if (text[i] === '"') fresh = false
      i = next
    } else if (/[\s,]/.test(text[i])) i++
    else if (text[i] === '{') {
      i = closed(i, '{', '}')
      if (i < 0) return false
      fresh = true
    } else if (fresh && at(NAME, text, i) === 'mutation') {
      let named = false
      for (i += 8; i < text.length;) {
        const after = past(i)
        if (after > i) i = after
        else if (/[\s,]/.test(text[i])) i++
        else if (text[i] === '(') {
          i = closed(i, '(', ')')
          if (i < 0) return false
        } else if (text[i] === '@') i += 1 + (at(NAME, text, i + 1)?.length || 0)
        else if (!named && at(NAME, text, i)) {
          named = true
          i += at(NAME, text, i).length
        } else break
      }
      if (text[i] === '{') return closed(i, '{', '}') > 0
      fresh = false
    } else {
      i += at(NAME, text, i)?.length || 1
      fresh = false
    }
  }
  return false
}

// What a text holds without what is only around it: a Markdown fence, or the quotes of a JSON text.
function bare(text) {
  const inside = text.trim()
  if (inside.length > 6 && inside.startsWith('```') && inside.endsWith('```')) return inside.slice(Math.max(3, inside.indexOf('\n')), -3)
  if (inside.length > 2 && inside[0] === '"' && inside.at(-1) === '"') {
    try {
      return JSON.parse(inside)
    } catch { /* quoted in another way */ }
  }
  return inside
}

/** Whether a text, taken whole, is a statement that does something (the top of this file). */
export function statementActs(value) {
  if (typeof value !== 'string' || value.length < 5) return false
  // Letters as they read: full-width ones as plain ones, invisible ones left out.
  const text = bare(/[^\x00-\x7f]/.test(value) ? value.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g, '') : value)
  if (graphqlActs(text)) return true
  if (!maybeSql(text)) return false
  if (sqlActs(tokensOf(text, false)) || (/\\|#|--\S|\/\*M?!/.test(text) && sqlActs(tokensOf(text, true)))) return true
  // Some databases end a line, and a comment with it, at a lone carriage return.
  return text.includes('--') && /\r(?!\n)/.test(text) && sqlActs(tokensOf(text.replace(/\r(?!\n)/g, '\n'), false))
}
