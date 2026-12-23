// Checks on DOM elements for the tests that render React in jsdom (MIT, test support). Never hand an element to
// assert.equal & co: when the check fails, node prints the element, and React's links from it reach the whole tree, so
// the print never ends (2026-12-23: tens of GB before it was stopped). These assert a boolean and say which element
// in a few words. dom-assert-guard.test.mjs refuses the old form.
import assert from 'node:assert/strict'

/** A few words for an element (or anything else): its tag, id, and a data-, aria-label or role attribute. */
export function describe(value) {
  if (value === null || value === undefined) return String(value)
  if (typeof value !== 'object' || value.nodeType !== 1) return typeof value === 'object' ? Object.prototype.toString.call(value) : String(value).slice(0, 80)
  const attrs = [...value.attributes].filter((a) => a.name === 'role' || a.name === 'aria-label' || a.name.startsWith('data-')).slice(0, 3)
  return `<${value.tagName.toLowerCase()}${value.id ? `#${value.id}` : ''}${attrs.map((a) => ` ${a.name}${a.value ? `="${a.value.slice(0, 40)}"` : ''}`).join('')}>`
}
const said = (message, found) => (message ? `${message} (${found})` : found)

/** Nothing there: value is null or undefined (a querySelector or closest that found nothing). */
export function none(value, message) {
  assert.equal(value === null || value === undefined, true, said(message, `found ${describe(value)}`))
}

/** The same element (or the same value), by identity. */
export function same(actual, expected, message) {
  assert.equal(actual === expected, true, said(message, `${describe(actual)} is not ${describe(expected)}`))
}

/** root holds an element for selector. */
export function present(root, selector, message) {
  assert.equal(Boolean(root.querySelector(selector)), true, said(message, `no ${selector}`))
}

/** root holds no element for selector. */
export function absent(root, selector, message) {
  none(root.querySelector(selector), message ?? `${selector} is not there`)
}
