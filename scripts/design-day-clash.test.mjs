// A weekday and a date that do not agree are never printed together by rule (web/app/imports/api/common/design/day-clash.mjs); the sentence
// goes to the agent with what the calendar says. No model is called.
import assert from 'node:assert/strict'
import test from 'node:test'
import { dayClash } from '../web/app/imports/api/common/design/day-clash.mjs'
import { made } from './fixtures/design-made.mjs'
import { world } from './fixtures/design-world.mjs'

const NOW = new Date(2026, 11, 25, 12)
test('a change that brings a weekday beside a date that is another is seen, on one line and on two', () => {
  for (const [before, after, says] of [
    ['Ends Sunday, January 24', 'Ends Sat, January 24', 'January 24, 2027 is a Sunday'], ['Ends Sunday, January 24', 'Ends Sunday, January 31', null], ['Ends Sunday, January 24', 'Ends Saturday, January 23', null],
    ['Friday, March 5 at 7 pm', 'Friday, March 6 at 7 pm', 'March 6, 2027 is a Saturday'], ['January 24', 'January 25', null],
    // the year the page was right in: Friday, May 5 is in 2028
    ['Friday, May 5', 'Saturday, May 6', null], ['Friday, May 5', 'Sunday, May 6', 'May 6, 2028 is a Saturday'], ['Fri, May 7 2027', 'Fri, May 8 2027', 'May 8, 2027 is a Saturday'],
    // what was not right before, and is not touched, is theirs
    ['Monday, January 24 at 5', 'Monday, January 24 at 6', null],
  ]) assert.equal(dayClash([before, 'Winter coats'], [after, 'Winter coats'], NOW), says, `${before} → ${after}`)
  assert.equal(dayClash(['Sunday', 'January 24'], ['Sat', 'January 24'], NOW), 'January 24, 2027 is a Sunday')
  assert.equal(dayClash(['Fun in the sun', 'June 4'], ['Fun in the sun', 'June 5'], NOW), null)
})
test('beside a date only a weekday that is known and agrees goes out by rule: any other word in its place is the agent’s', () => {
  const calendar = 'January 12, 2027 is a Tuesday'
  for (const word of ['Weds', 'wed', 'Wednesday', 'Thurs', 'thur', 'Tuesdays', 'Wednesdays', 'weds', 'Wensday', 'wendsday', 'Thrusday', 'Satruday', 'saterday', 'Sundy', 'frieday', 'Tuseday', 'Weekdays', 'domingo', 'Mercredi']) assert.equal(dayClash(['Tuesday, January 12'], [`${word}, January 12`], NOW), calendar, word)
  for (const word of ['Tues', 'tue', 'TUESDAY', 'Tuesday']) assert.equal(dayClash(['Tuesday, January 12'], [`${word}, January 12`], NOW), null, word)
  assert.equal(dayClash(['Tuesday, January 12'], ['Weds, January 13'], NOW), null)
  assert.equal(dayClash(['Tuesday, January 12'], ['Tuesdays from January 13'], NOW), 'January 13, 2027 is a Wednesday')
  // no weekday comes in: its time, its place, a day taken out, a day with no date
  for (const [before, after] of [['Tuesday, January 12 at 1', 'Tuesday, January 12 at noon'], ['Tuesday, January 12', 'January 12'], ['Tuesdays, 7 to 10', 'Wednesdays, 7 to 10'], ['A birthday, January 12', 'A big birthday, January 12'], ['Friday and Saturday, January 15 and 16', 'Friday and Saturday, January 15 and 16, 7 pm']]) assert.equal(dayClash([before], [after], NOW), null, after)
})
test('the sentence goes to the agent with the calendar, and nothing changed', async () => {
  for (const [which, said, calendar] of [['coats', 'ends sat not sunday', 'January 24, 2027 is a Sunday'], ['gloria', 'change saturday to sunday', 'January 30, 2027 is a Saturday'], ['pottery', 'we meet weds not tuesday', 'January 12, 2027 is a Tuesday'], ['pottery', 'its wensday not tuesday', 'January 12, 2027 is a Tuesday'], ['pottery', 'change tuesday to tuesdays', 'January 12, 2027 is a Tuesday'], ['pottery', 'change tuesday to weds', 'January 12, 2027 is a Tuesday'], ['gloria', 'change saturday to sunday and make it pink', null]]) {
    const w = world({ nodes: made(which), host: { pageInView: () => 'design-page', now: () => NOW, made: () => null } }), was = structuredClone(w.nodes()), out = await w.ask(said, ['design-page'])
    if (calendar) assert.deepEqual(out, { send: `${said} (${calendar})` }, said)
    assert.ok(!out?.reply, said)
    assert.deepEqual(w.nodes(), was, said)
  }
})
