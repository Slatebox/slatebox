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
    ['Friday, March 5 at 7 pm', 'Friday, March 6 at 7 pm', 'March 6, 2027 is a Saturday'], ['Tuesday, January 12', 'Tuesdays from January 13', null], ['January 24', 'January 25', null],
    // the year the page was right in: Friday, May 5 is in 2028
    ['Friday, May 5', 'Saturday, May 6', null], ['Friday, May 5', 'Sunday, May 6', 'May 6, 2028 is a Saturday'], ['Fri, May 7 2027', 'Fri, May 8 2027', 'May 8, 2027 is a Saturday'],
    // what was not right before, and is not touched, is theirs
    ['Monday, January 24 at 5', 'Monday, January 24 at 6', null],
  ]) assert.equal(dayClash([before, 'Winter coats'], [after, 'Winter coats'], NOW), says, `${before} → ${after}`)
  assert.equal(dayClash(['Sunday', 'January 24'], ['Sat', 'January 24'], NOW), 'January 24, 2027 is a Sunday')
  assert.equal(dayClash(['Fun in the sun', 'June 4'], ['Fun in the sun', 'June 5'], NOW), null)
})
test('the sentence goes to the agent with the calendar, and nothing changed', async () => {
  for (const [which, said, calendar] of [['coats', 'ends sat not sunday', 'January 24, 2027 is a Sunday'], ['gloria', 'change saturday to sunday', 'January 30, 2027 is a Saturday'], ['gloria', 'change saturday to sunday and make it pink', null]]) {
    const w = world({ nodes: made(which), host: { pageInView: () => 'design-page', now: () => NOW, made: () => null } }), was = structuredClone(w.nodes()), out = await w.ask(said, ['design-page'])
    if (calendar) assert.deepEqual(out, { send: `${said} (${calendar})` }, said)
    assert.ok(!out?.reply, said)
    assert.deepEqual(w.nodes(), was, said)
  }
})
