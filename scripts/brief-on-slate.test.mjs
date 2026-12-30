// Which notes of an answer are the brief the drawing agent was handed, and which are a drawing (server/methods/ai/brief-on-slate.mjs).
// The notes are what a real model answered on TEST on 2026-12-30.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import KINDS from '../web/app/server/methods/ai/generation-kinds-data.mjs'
import { briefNotes, directionsIn, withoutBriefNotes } from '../web/app/server/methods/ai/brief-on-slate.mjs'

const found = (asked, ...texts) => briefNotes({ notes: texts.map((description, i) => ({ id: `n${i}`, description })) }, { asked }).length
const SHOP = 'Diagram of a web shop: browser, web server, database, payment service'
const BRIEFS = [
  [SHOP, 'Browser - far left entry point. Recognizable browser window icon with address bar. Customer browses products. Font: IBM Plex Mono. Color: light tint of blue.'],
  ['Draw the water cycle in four labeled parts', '1) Evaporation - Water rising as vapor from oceans, lakes, and land heated by the sun, with a sun icon and upward arrows. Font: Bangers. Color: lighter tint of teal.'],
  ['Dibuja un esquema de una tienda: entrada, estantes, caja, almacén', "ENTRADA - Parte inferior, tono cálido suave: Puerta con etiqueta grande 'ENTRADA', flecha de acceso hacia el interior, icono de puerta, color claro"],
  ['Zeichne ein Diagramm einer Kaffeemaschine', "Kanne: glass jug on the far right under the brew head, labelled 'Kanne' in German, with a blue directional arrow, small caption: collects the coffee"],
  ['Draw a flow of three steps: order, pack, ship', 'Order → Pack → Ship: a clean, left-to-right flow diagram showing exactly three sequential steps, with Order on the left, connected by arrows'],
]

test('the brief on the slate is found, whatever words the answer gives it', () => {
  assert.deepEqual(BRIEFS.map(([asked, text]) => found(asked, text)), BRIEFS.map(() => 1))
})

test('a drawing is never taken for it: long notes, words from the brief, one or two words of its kind', () => {
  const drawings = [
    ['Zeichne den Ablauf einer Bestellung', '3) Versand — Paket an Versanddienstleister übergeben, Sendung verfolgen und Tracking bereitstellen, Zustellung an den Kunden und Abschlussbenachrichtigung'],
    ['Flowchart of how a bug report is triaged', 'Loop-back: Return to reporter for more details - arrow back to [2] Capture', 'Diamond D4: Critical P0-P1? Yes -> Escalate immediately to on-call - SLA: respond <1h, fix/hotfix path'],
    ['A weekly plan for studying', 'Self-check exam readiness: sleep, materials, timing strategy, calm confidence visible at centre'],
    ['How to paint a room', 'Pick two colors that go together, test a small tint of each on the far left of the wall and wait a day'],
    ['Pets', '', undefined, 'label, icon, arrow, color'],
  ]
  assert.deepEqual(drawings.map(([asked, ...texts]) => found(asked, ...texts)), [0, 0, 0, 0, 0])
})

test('what the person spoke of is theirs, a slate about looks may speak of looks, and without their words nothing is held against the answer', () => {
  const text = BRIEFS[0][1]
  assert.deepEqual([found(`${SHOP}, each with an icon, the browser on the far left, in light colors`, text), found(`Write: ${text}`, text), found('Brand guide for our shop', text), briefNotes({ notes: [{ description: text }] }).length], [0, 0, 0, 0])
  assert.equal(directionsIn(text, SHOP), 4)
})

test('beside such a note, the others that speak of two such things go with it, and three of those are enough', () => {
  const beside = 'Database -> Web Server: a two-way arrow between both, labeled Query and Response, short and easy to read'
  assert.deepEqual([found(SHOP, beside), found(SHOP, beside, BRIEFS[0][1]), found(SHOP, 'Database', BRIEFS[0][1])], [0, 2, 1])
  assert.deepEqual([found(SHOP, beside, beside), found(SHOP, beside, beside, beside)], [0, 3])
})

test('what hung on a note left out hangs on what that one hung on', () => {
  const args = { categories: [{ id: 'c', parentCategoryIds: ['category_b'] }, { id: 'b', parentCategoryIds: ['main'] }], notes: [{ id: 'n', description: 'Dog', parentCategoryIds: ['category_c', 'category_d'] }] }
  withoutBriefNotes(args, args.categories.slice())
  assert.deepEqual(args, { categories: [], notes: [{ id: 'n', description: 'Dog', parentCategoryIds: ['main', 'category_d'] }] })
  const round = { notes: [{ id: 'a', parentCategoryIds: ['note_b'] }, { id: 'b', parentCategoryIds: ['note_a'] }, { id: 'c', parentCategoryIds: ['note_a'] }] }
  assert.deepEqual(withoutBriefNotes(round, round.notes.slice(0, 2)).notes, [{ id: 'c', parentCategoryIds: [] }])
})

test('the kind that writes down what it is told is given the brief as a brief, never as words for the slate', () => {
  const [prompt] = KINDS.find((kind) => kind._id === 'scribe').ai.decisionTree.inline.prompts
  assert.match(prompt, /about: \{\{idea\}\}\. Here is a brief for you, written by another agent: [^{]*never write it down: \{\{instructions\}\} That was the brief\. Each note or category holds only the few words people are to read there/)
})
