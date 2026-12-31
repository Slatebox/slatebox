import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// A link's words wait in Ask Slatebox's field: read once for a slate, out of the address with the press.
const canvas = await readFile(
  new URL('../imports/ui/pages/Canvas.jsx', import.meta.url),
  'utf8'
)

assert.match(
  canvas,
  /linkRead\.current === id \? '' : wordsOfLink\(searchParamsRef\.current\)/,
  'Canvas must read the words of a link once for a slate'
)
assert.match(
  canvas,
  /nextSearchParams\.delete\('prompt'\)/,
  'Canvas must remove the sent words from the URL'
)
assert.match(
  canvas,
  /setSearchParams\(nextSearchParams, \{ replace: true \}\)/,
  'sending must replace history rather than adding a second navigation entry'
)
const runner = canvas.slice(canvas.indexOf('<SlateAIRunner'))
assert.doesNotMatch(
  runner.slice(0, runner.indexOf('/>')),
  /rompt/,
  'the welcome generation must get no words from a link'
)

console.log('The words of a link are filled in once and wait for the press.')
