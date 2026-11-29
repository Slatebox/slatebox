// What Slatebox Live leaves out (enterprise/live/noise.mjs): small talk, fillers and greetings; a
// paraphrase past 8 words; any row that reproduces 6 or more consecutive words said; and every
// feeling, mood or sentiment field. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { capWords, cleanRow, hasSentimentKey, isSmallTalk, meaningfulLines, quotes, ROW_FIELDS, SENTIMENT_WORDS } from '../enterprise/live/noise.mjs'
import { FOLD_SCHEMA, RECAP_SCHEMA, STEER_SCHEMA } from '../enterprise/live/requests.mjs'
import { merge } from '../enterprise/live/ledger.mjs'

test('small talk, fillers, greetings and talk about the call itself are dropped', () => {
  for (const line of [
    'Hi everyone', 'Hello hello', 'Good morning all', 'Um, okay, yeah', 'Uh huh', 'Thanks so much', 'Can you hear me?', 'You are on mute',
    "Sorry I'm late", 'Let me share my screen', 'How was your weekend?', "How's everyone doing", 'Have a great weekend!', 'Okay cool, sounds good',
    'Bye!', 'one sec', 'Talk to you later',
  ]) assert.equal(isSmallTalk(line), true, line)
  for (const line of [
    'We should book the lake house for the offsite', 'The budget is capped at ten thousand', 'Ana will send the contract by Friday',
    'Can we ship the beta next week?', 'The weather risk for the outdoor venue worries me', 'No meetings on Fridays',
  ]) assert.equal(isSmallTalk(line), false, line)
  const lines = [{ text: 'Hi all' }, { text: 'Let us pick the venue today' }, { text: 'yeah' }]
  assert.deepEqual(meaningfulLines(lines).map((l) => l.text), ['Let us pick the venue today'])
})

test('a paraphrase is cut at 8 words', () => {
  assert.equal(capWords('Book the lake house for the offsite in March please'), 'Book the lake house for the offsite in')
  assert.equal(capWords('Ship the beta'), 'Ship the beta')
  assert.equal(capWords('one two three four five six seven eight, nine'), 'one two three four five six seven eight')
  const row = cleanRow({ kind: 'idea', key: 'venue', text: 'Maybe we could book the lake house for the whole team' }, { lines: [{ text: 'something else entirely' }] })
  assert.equal(row.text.split(' ').length, 8)
})

test('a row that reproduces 6 consecutive words of what was said is refused (no verbatim quotes)', () => {
  const lines = [{ text: 'I really think we should book the lake house for March' }, { text: 'The budget is ten thousand' }]
  assert.equal(quotes('we should book the lake house', lines), true, 'six words in a row')
  assert.equal(quotes('Book the lake house in March', lines), false, 'a paraphrase')
  assert.equal(quotes('book the lake house', lines), false, 'fewer than six words never quote')
  // two lines never join into a quote
  assert.equal(quotes('for March The budget is ten', lines), false)
  // case and punctuation do not hide a quote
  assert.equal(quotes('We SHOULD book, the lake house!', lines), true)
  assert.deepEqual(cleanRow({ kind: 'decision', text: 'we should book the lake house for March' }, { lines }), { dropped: 'quote' })
  assert.deepEqual(cleanRow({ kind: 'idea', text: 'Hi everyone' }, { lines }), { dropped: 'noise' })
  assert.deepEqual(cleanRow({ kind: 'feeling', text: 'Ben is upset' }, { lines }), { dropped: 'shape' })
})

test('no sentiment, emotion or mood field is kept anywhere', () => {
  const lines = [{ text: 'we agreed on the venue' }]
  const row = cleanRow({ kind: 'decision', key: 'venue', text: 'Lake house chosen', sentiment: 'positive', mood: 'happy', emotion: 'joy', tone: 'warm', speaker: 'Ana' }, { lines, speakers: ['Ana'] })
  assert.deepEqual(Object.keys(row).sort(), ['key', 'kind', 'speaker', 'text'])
  assert.equal(hasSentimentKey(row), false)
  for (const key of Object.keys(row)) assert.ok(ROW_FIELDS.includes(key), key)
  // the model's answer has no place for one, and neither does the ledger
  for (const schema of [FOLD_SCHEMA, RECAP_SCHEMA, STEER_SCHEMA]) assert.equal(hasSentimentKey(schema), false)
  assert.equal(hasSentimentKey({ a: [{ b: { feelingScore: 1 } }] }), true)
  const { rows } = merge([], [row], { at: { startMs: 0, endMs: 1000 }, seq: 1 })
  assert.equal(hasSentimentKey(rows), false)
  assert.ok(SENTIMENT_WORDS.includes('sentiment'))
})

test('a row names only a speaker the window heard, and an action keeps its owner and due date', () => {
  const lines = [{ text: 'Ana will send the contract' }]
  assert.equal(cleanRow({ kind: 'idea', text: 'New venue idea', speaker: 'Zed' }, { lines, speakers: ['Ana', 'Ben'] }).speaker, undefined)
  assert.equal(cleanRow({ kind: 'idea', text: 'New venue idea' }, { lines, speakers: ['Ana'] }).speaker, 'Ana', 'one speaker: theirs')
  const action = cleanRow({ kind: 'action', key: 'contract', text: 'Send venue contract', owner: 'Ana', due: '2026-12-04' }, { lines, speakers: ['Ben'] })
  assert.deepEqual({ owner: action.owner, due: action.due }, { owner: 'Ana', due: '2026-12-04' })
  assert.equal(cleanRow({ kind: 'action', text: 'Send venue contract', due: '2026-13-45' }, { lines }).due, undefined)
  assert.equal(cleanRow({ kind: 'idea', text: 'Lake house', key: 'Not A Key!' }, { lines }).key, undefined)
})
