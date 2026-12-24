// web/app/settings.example.json is copied by whoever runs a server. A name written twice in one object is read once, the last
// one, so what was typed under the first would do nothing: "design" was there four times on a branch of 2026-12-23.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/** The names written twice in one object of a JSON text, each with where it is. */
export function namesTwice(text) {
  const twice = [], open = []
  for (const [token, , after] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*(:))?|[{}[\]]/g)) {
    if (token === '{' || token === '[') open.push({ names: new Set(), at: open.at(-1)?.now ?? '' })
    else if (token === '}' || token === ']') open.pop()
    else if (after) {
      const here = open.at(-1), name = JSON.parse(token.replace(/\s*:$/, '')), path = here.at ? `${here.at}.${name}` : name
      if (here.names.has(name)) twice.push(path)
      here.names.add(name); here.now = path
    }
  }
  return twice
}

test('settings.example.json writes each name once in an object', () => {
  assert.deepEqual(namesTwice('{"a":{"on":true},"b":[{"on":1},{"on":2}],"a":{"x":"{\\"x\\":1}","x":0}}'), ['a', 'a.x'])
  assert.deepEqual(namesTwice(readFileSync(new URL('../web/app/settings.example.json', import.meta.url), 'utf8')), [])
})
