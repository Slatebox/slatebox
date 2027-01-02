// Where designs are off, a stand-in takes the place of the studio's part in three panes. Whatever a pane takes from it is there, or
// is named here with what keeps it from being asked for.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { NO_TALK } from '../web/app/imports/api/common/design/no-talk.mjs'

const read = (name) => readFileSync(new URL(`../web/app/imports/ui/components/${name}`, import.meta.url), 'utf8')
const keysOf = (source, name) => { const at = source.indexOf(`const ${name}`), from = source.indexOf('{', at); let deep = 0, to = from; do { if ('{(['.includes(source[to])) deep += 1; if ('})]'.includes(source[to])) deep -= 1; to += 1 } while (deep); return new Set([...source.slice(from + 1, to - 1).matchAll(/(?:^|,)\s*(\w+)(?=\s*[:,(]|\s*$)/g)].map(([, key]) => key)) }
const takenFrom = (source, stand) => [...source.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*=\\s*held\\.ask \\?\\? ${stand}`, 'g'))].flatMap(([, names]) => names.split(',').map((name) => name.trim().split(/[:=\s]/)[0]).filter(Boolean))
// (each with the condition that stands before every use of it)
const GUARDED = {
  followRun: /if\s*\(res\.run\)[^]{0,400}followRun\(/, // only the studio's server sends a run
  paneMessage: /goal\??\.make[^]{0,300}paneMessage\(/, paneNext: /goal\??\.make[^]{0,300}paneNext\(/, // only the studio's question has make
  DOOR: /designHere\(\)[^\n]{0,60}DOOR/,
}

test('each chat finds what it takes from the studio where designs are off', () => {
  for (const pane of ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx']) {
    const source = read(pane), taken = takenFrom(source, 'NO_ASK'), there = keysOf(source, 'NO_ASK')
    assert.ok(taken.length >= 2, `${pane}: what it takes is read`)
    for (const name of taken) if (!there.has(name)) assert.match(source, GUARDED[name] ?? /(?!)/, `${pane}: ${name} is missing where designs are off`)
    const asked = new Set([...source.matchAll(/\bdesign\.(\w+)\(/g)].map(([, name]) => name))
    for (const name of asked) if (name !== 'take') assert.equal(typeof NO_TALK[name], 'function', `${pane}: design.${name}`)
  }
})

test('so does the bar of a note', () => {
  const source = read('stylebar/StyleBar.jsx'), there = keysOf(source, 'NO_STUDIO'), asked = new Set([...source.matchAll(/\bstudio\.(\w+)\(/g)].map(([, name]) => name))
  assert.ok(asked.size >= 3, 'what it asks is read')
  for (const name of asked) assert.ok(there.has(name), `studio.${name}`)
})
