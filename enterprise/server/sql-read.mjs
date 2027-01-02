// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Whether a piece of SQL only reads: exactly one statement, which begins with select, with, show or explain
// (never explain analyze), with no writing keyword anywhere and only built-in functions from the list below.
// Text is read a character at a time, once, so quoted text, quoted names and comments are told apart in the order
// they stand. Databases disagree on some of that (a backslash in a string, "#", "--" with no space after it, a
// comment in a comment): what two of them would read differently is not said to read.
const set = (words) => new Set(words.trim().split(/\s+/))

const STARTS = set('select with show explain')
const WRITES = set(`
  insert update delete merge upsert into call exec execute perform create alter drop truncate grant revoke deny copy lock attach detach vacuum
  pragma refresh reindex notify listen unload outfile dumpfile kill shutdown dbcc backup restore bulk receive reconfigure declare begin commit
  rollback set prepare deallocate reset handler
`)
// Words that may stand right before "(" and are no function, wherever they stand: no database lets a function have the name.
const BEFORE_PAREN = set('select from where and or not in exists any all some as on using having union intersect except distinct case when then else array row values with')
// Those that a function may have as its name too: only where the grammar puts them ({ prev: the token before, grouped: after a
// "group by", from: after a "from", first: the statement's first word }).
const said = (prev, ...words) => prev?.kind === 'word' && words.includes(prev.value)
const operand = (prev) => Boolean(prev) && (prev.kind === 'sign' ? prev.value === ')' : prev.kind !== 'word' || !(BEFORE_PAREN.has(prev.value) || PLACED[prev.value]))
const PLACED = Object.freeze({
  __proto__: null,
  over: ({ prev }) => (prev?.kind === 'sign' && prev.value === ')') || said(prev, 'nulls'),
  filter: ({ prev }) => prev?.kind === 'sign' && prev.value === ')',
  group: ({ prev }) => said(prev, 'within'),
  sets: ({ prev }) => said(prev, 'grouping'),
  materialized: ({ prev }) => said(prev, 'as', 'not'),
  by: ({ prev }) => said(prev, 'group', 'order', 'partition'),
  rollup: ({ grouped }) => grouped,
  cube: ({ grouped }) => grouped,
  join: ({ from }) => from,
  lateral: ({ from }) => from,
  explain: ({ first }) => first,
  ...Object.fromEntries(['limit', 'offset', 'like', 'ilike', 'between', 'is', 'partition'].map((word) => [word, ({ prev }) => operand(prev) || said(prev, 'not')])),
})
const FUNCTIONS = set(`
  count sum avg min max stddev stddev_pop stddev_samp variance var_pop var_samp median mode corr string_agg array_agg group_concat json_agg jsonb_agg
  json_object_agg jsonb_object_agg bool_and bool_or every percentile_cont percentile_disc approx_count_distinct countif
  row_number rank dense_rank percent_rank cume_dist ntile lag lead first_value last_value nth_value
  coalesce nullif greatest least ifnull isnull nvl iff if cast try_cast safe_cast convert
  abs ceil ceiling floor round trunc mod power sqrt exp ln log log10 sign random div width_bucket
  lower upper initcap trim ltrim rtrim btrim length char_length octet_length substring substr left right replace concat concat_ws position strpos
  split_part regexp_replace regexp_match regexp_matches regexp_substr regexp_count reverse repeat lpad rpad ascii chr format to_char md5 starts_with
  now current_date current_time current_timestamp date time timestamp datetime date_trunc date_part extract date_add date_sub date_diff datediff
  dateadd timestampdiff age to_date to_timestamp to_number make_date make_interval date_format strftime julianday year month week day hour minute
  second quarter dayofweek last_day from_unixtime unix_timestamp interval epoch
  unnest generate_series array_length cardinality array_to_string string_to_array array_position
  json_extract json_extract_path_text jsonb_extract_path_text json_value json_query json_array_length jsonb_array_length json_array_elements
  jsonb_array_elements json_each jsonb_each json_object_keys jsonb_object_keys json_build_object jsonb_build_object to_json to_jsonb row_to_json
  jsonb_pretty json_typeof jsonb_typeof
  numeric decimal varchar char character varying bit float
  version current_database current_schema current_user pg_size_pretty pg_total_relation_size pg_relation_size pg_database_size pg_get_viewdef
  pg_get_indexdef pg_get_constraintdef obj_description col_description to_regclass format_type
`)

const WORD = /[\p{L}_][\p{L}\p{N}_$]*/uy
const NUMBER = /\d[\d_]*(\.\d+)?([eE][+-]?\d+)?/y
const SPACE = /[ \t\r\n]+/y
// What may stand in square brackets: numbers, names of nothing, plain strings (an array, a subscript).
const BRACKET = /\[(?:[\d\s,:.]|'[^'\]\\]*')*\]/y
const DOLLAR = /\$(?:[A-Za-z_]\w*)?\$/y
const at = (pattern, text, i) => {
  pattern.lastIndex = i
  return pattern.exec(text)?.[0] ?? null
}

/** The tokens of a text ({ kind: 'word' | 'name' | 'text' | 'value' | 'sign', value }), or null when it can be read two ways. */
function sqlTokens(text) {
  const out = []
  let i = 0
  while (i < text.length) {
    const c = text[i]
    const space = at(SPACE, text, i)
    if (space) {
      i += space.length
      continue
    }
    if (c === '-' && text[i + 1] === '-') {
      if (i + 2 < text.length && !/[ \t\r\n]/.test(text[i + 2])) return null
      const end = text.indexOf('\n', i)
      if (/\r(?!\n|$)/.test(text.slice(i, end < 0 ? text.length : end))) return null
      i = end < 0 ? text.length : end + 1
      continue
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      if (end < 0 || /^M?!/.test(text.slice(i + 2, i + 4)) || text.slice(i + 2, end).includes('/*')) return null
      i = end + 2
      continue
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1
      for (;;) {
        j = text.indexOf(c, j)
        if (j < 0) return null
        if (text[j + 1] !== c) break
        j += 2
      }
      const inside = text.slice(i + 1, j)
      // A backslash, or three quotes in a row, end a string sooner in one database than in another.
      if (inside.includes('\\') || (inside.startsWith(c) && inside.length > 1)) return null
      out.push({ kind: c === "'" ? 'text' : 'name', value: inside })
      i = j + 1
      continue
    }
    if (c === '$') {
      const tag = at(DOLLAR, text, i)
      if (tag) {
        const end = text.indexOf(tag, i + tag.length)
        // Only plain words in one: where "$$" quotes nothing, they stand for themselves.
        if (end < 0 || !/^[\p{L}\p{N}\s_.,-]*$/u.test(text.slice(i + tag.length, end))) return null
        out.push({ kind: 'text', value: '' })
        i = end + tag.length
        continue
      }
      if (!/\d/.test(text[i + 1] || '')) return null
      out.push({ kind: 'value', value: '$' })
      i++
      continue
    }
    if (c === '[') {
      const bracket = at(BRACKET, text, i)
      if (!bracket) return null
      out.push({ kind: 'value', value: '[]' })
      i += bracket.length
      continue
    }
    const word = at(WORD, text, i)
    if (word) {
      out.push({ kind: 'word', value: word.toLowerCase() })
      i += word.length
      continue
    }
    const number = at(NUMBER, text, i)
    if (number) {
      out.push({ kind: 'value', value: '0' })
      i += number.length
      continue
    }
    if (c === '@' && text[i + 1] === '>') {
      out.push({ kind: 'sign', value: '@>' })
      i += 2
      continue
    }
    if (!'+-*/%<>=!|&^~?:.,();'.includes(c) || (c === ':' && text[i + 1] === '=')) return null
    out.push({ kind: 'sign', value: c })
    i++
  }
  return out
}

/** Where, among these tokens (from start to end), something not on the list above is called: the index of each "(". */
export function unknownCalls(tokens, start = 0, end = tokens.length) {
  const out = []
  let grouped = false
  let from = false
  for (let i = start; i < end; i++) {
    const { kind, value } = tokens[i]
    if (kind === 'word') {
      if (value === 'from') from = true
      else if (value === 'by' && said(tokens[i - 1], 'group')) grouped = true
    }
    if (kind !== 'sign' || value !== '(' || i === start) continue
    const before = tokens[i - 1]
    // A quoted name is never one of the built-in functions, and neither is one of a schema ("shop.count(").
    if (before.kind === 'name' || before.kind === 'text') out.push(i)
    if (before.kind !== 'word' || BEFORE_PAREN.has(before.value)) continue
    const prev = i - 2 >= start ? tokens[i - 2] : null
    if (PLACED[before.value]?.({ prev, grouped, from, first: !prev || (i - 2 === start && prev.value === '(') })) continue
    if (!FUNCTIONS.has(before.value) || (prev?.kind === 'sign' && prev.value === '.')) out.push(i)
  }
  return out
}

/** Whether SQL only reads. Anything it is not sure of does not. */
export function sqlReads(text) {
  if (typeof text !== 'string') return false
  const tokens = sqlTokens(text)
  if (!tokens) return false
  while (tokens.at(-1)?.value === ';' && tokens.at(-1).kind === 'sign') tokens.pop()
  const first = tokens.find((token) => !(token.kind === 'sign' && token.value === '('))
  if (first?.kind !== 'word' || !STARTS.has(first.value)) return false
  const explains = first.value === 'explain'
  const shows = first.value === 'show'
  let reads = !explains
  for (let i = 0; i < tokens.length; i++) {
    const { kind, value } = tokens[i]
    if (kind === 'sign' && (value === ';' || (shows && value === '('))) return false
    if (kind !== 'word') continue
    if (WRITES.has(value) || (value === 'replace' && tokens[i + 1]?.value !== '(') || (explains && (value === 'analyze' || value === 'analyse'))) return false
    // The next number of a counter moves it.
    if (value === 'nextval' || (value === 'next' && said(tokens[i + 1], 'value'))) return false
    if (value === 'select') reads = true
  }
  return reads && !unknownCalls(tokens).length
}
