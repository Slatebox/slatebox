// What a person's page is really given, made by the server's own functions: the publisher, the slate read, the script's
// split, the copy a published talk plays over and the deck check. A test of a page takes its data from here, never from
// the compiler or by hand: a field the server takes off is then missing in the test as it is on the page.
// Run with scripts/one-engine.mjs. Everything goes through JSON once, as it does on its way to the page.
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { compileCourse } from '../../web/app/imports/api/common/learn/course-compile.mjs'
import { splitScript } from '../../web/app/imports/api/common/learn/course-script.mjs'
import { packCompiled } from '../../web/app/server/learn/component-answers.mjs'
import { SHELL_SLATE_FIELDS } from '../../web/app/server/first-load/course-shell-read.mjs'
import { courseSlateDoc, courseTourDeck } from '../../web/app/server/learn/course-publish.mjs'
import { liveDeckLook, playerSlateCopy, sanitizeBakedDeck } from '../../web/app/server/methods/presentationDeck.mjs'
import { readDeck } from '../../web/app/server/methods/live-presentation.mjs'
import { courseSlateBoards, courseSlateCopy } from '../../web/app/server/methods/presentationStepSlateRead.mjs'

const sent = (value) => JSON.parse(JSON.stringify(value))

/** A document as the database reads it with a list of fields ({ 'nodes.options.id': 1 }): its _id and those, in every row of a list. */
export function withFields(doc, fields) {
  const tree = { _id: true }
  for (const path of Object.keys(fields)) {
    const keys = path.split('.'), last = keys.pop()
    keys.reduce((at, key) => (at[key] ||= {}), tree)[last] = true
  }
  const read = (value, want) => {
    if (want === true) return value
    if (Array.isArray(value)) return value.filter((one) => one && typeof one === 'object').map((one) => read(one, want))
    if (!value || typeof value !== 'object') return undefined
    return Object.fromEntries(Object.entries(want).filter(([key]) => key in value).map(([key, next]) => [key, read(value[key], next)]).filter(([, one]) => one !== undefined))
  }
  return read(sent(doc), tree)
}

/**
 * A course as a learner's page has it: { tour, script, slates: [{ key, title, background, json, boards, shell }] }.
 * shell: { json, boards } the server draws the first screen from, before the page has loaded (it reads fewer fields).
 * entry: a library course ({ script, steps }); a test with a script of its own hands in { script, steps } alike. split: as
 * the compiler takes it ('era': a slate for each era).
 */
export function courseAsGiven({ script, steps, slug = 'course' }, { version = 1, split } = {}) {
  const compiled = packCompiled(compileCourse(script, { path: steps, ...(split && { split }) })).content
  const itemId = `builtin-course-${slug}`, shareIds = Object.fromEntries(compiled.slates.map((slate) => [slate.key, `share-${slate.key}`.slice(0, 64)]))
  return {
    tour: sent(courseTourDeck(compiled, { itemId, version, shareIds })),
    script: sent(splitScript(script).script),
    slates: compiled.slates.map((slate) => {
      const ids = { slateId: `slate-${slate.key}`, shareId: shareIds[slate.key] }
      const doc = sent(courseSlateDoc(slate, { ids, itemId, version, now: 1, applyPlan: applyPlanToJSON, validate: validateWorkshop }))
      const json = JSON.parse(courseSlateCopy(doc))
      const first = withFields(doc, SHELL_SLATE_FIELDS)
      const shell = { json: { options: { containerStyle: first.options.containerStyle || {} }, nodes: first.nodes }, boards: courseSlateBoards(first) }
      return { key: slate.key, title: json.options.name, background: json.options.containerStyle?.backgroundColor ?? slate.background, json, boards: sent(courseSlateBoards(doc)), shell }
    }),
  }
}

/**
 * A published talk as a visitor's page has it: { slateJSON, deck, style?, direction? }. slate: as it is saved; deck: the
 * one its author's page made. solids: whether 3D is on, as it is where the product runs.
 */
export function talkAsGiven({ slate, deck = null, style = null, direction = null }, { solids = true } = {}) {
  const slateJSON = playerSlateCopy(sent(slate), { solids })
  return { slateJSON: slateJSON && JSON.parse(slateJSON), deck: deck && sent(sanitizeBakedDeck(sent(deck))), ...sent(liveDeckLook({ style, direction }, { solids })) }
}

/** A live talk as those who follow it have it: the deck the server keeps of what its presenter sends. 3D as the settings say. */
export const followedAsGiven = (deck) => sent(readDeck(sent(deck)))
