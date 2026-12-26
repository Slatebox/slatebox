// Makes the bank's folder out of the originals: each piece measured, cut to parts that go round, made equally loud and packed, and a
// list of all that is known of it. It makes no music and sends nothing. The originals stay as they came: they carry Google's signed
// origin data, which cutting and packing loses.
// Run: node --import ./scripts/one-engine.mjs scripts/sound-bank-make.mjs <originals.json> <out folder>
//   originals.json   { pieces: { water: { file, order: { bpm, sections }, model, on, wish, voice, say } }, held: { name: why } }, files beside it
//   say              what a piece the app's own list does not have is: { name, about, group, key, subjects, instead, sets? } (bank-pieces.mjs
//                    cleanListed). A server learns it with the piece, so a new one needs no new version of the app
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { cleanListed, FITS, MADE_WITH, PIECES } from '../web/app/imports/api/common/bank-pieces.mjs'
import { bankPiece, checkPack } from './lib/bank-make.mjs'
import { LIST, sha256 } from './lib/bank-folder.mjs'

const [from, out] = process.argv.slice(2)
if (!from || !out) { console.error('Usage: node scripts/sound-bank-make.mjs <originals.json> <out folder>'); process.exit(1) }
/** What is known of the rights of a piece Google's Lyria 4 made for us by its paid API (2026-12-24). It is not legal advice. */
const MAY = Object.freeze({
  who: 'People with an account of their own. Not schools, students, teachers\' school accounts, classes, guests or people who are not signed in: Google\'s terms keep its music out of what people under 18 are likely to use.',
  films: 'Films and pages of ours that are not about or for schools and children.',
  say: `${MADE_WITH}. Say it where the piece plays, in the film's data file and in the text it is posted with.`,
  never: 'Never say that we own its copyright: Google claims none, and whether anybody has one is open. Never offer the piece by itself as a file to take.',
  open: ['Whether the terms\' words on permanent copies touch a piece that was made and kept', 'Whether a kept piece in a product that schools use elsewhere counts as use by people under 18. Until a lawyer has said so, the gate stays closed there.'],
})
const { pieces: told, held = {} } = JSON.parse(readFileSync(from, 'utf8')), pieces = []
mkdirSync(out, { recursive: true })
let bad = 0
for (const [id, { file, order, model, on, wish, voice, say = {} }] of Object.entries(told)) {
  const wav = readFileSync(resolve(dirname(from), file)), made = bankPiece(wav, order), wrong = made.ok ? checkPack(made) : [`refused: ${made.why}`], piece = cleanListed({ ...say, id, bpm: say.bpm ?? made.track?.bpm ?? order.bpm })
  if (!piece) wrong.push('neither the app nor `say` tells what it is')
  if (made.ok && Math.round(made.track.bpm) !== piece?.bpm) wrong.push(`it plays ${made.track.bpm} beats a minute, the app says ${piece?.bpm}`)
  if (wrong.length) { bad += 1; console.log(id, 'LEFT OUT:', wrong.join('; ')); continue }
  const { track, data, facts } = made, main = facts.parts.find(({ kind }) => kind === 'full')
  writeFileSync(join(out, `${id}.pack`), data)
  pieces.push({
    id, name: piece.name, file: `${id}.pack`, bytes: data.length, sha256: sha256(data), seconds: track.seconds, bpm: track.bpm, key: piece.key, about: piece.about, group: piece.group,
    subjects: piece.subjects ?? FITS.filter(({ music }) => music.includes(id)).map((row) => row.id), landings: main.strokes, instead: piece.instead, ...(piece.sets && { sets: piece.sets }),
    voice, source: { maker: 'Google', model, on, wish, original: file, sha256: sha256(wav) }, may: MAY, measured: facts, track,
  })
  console.log(id.padEnd(10), `${track.bpm} bpm, ${track.seconds} s, ${(data.length / 1e6).toFixed(2)} MB, landings on ${main.strokes.map((b) => b + 1).join(' ')}`)
}
const ours = PIECES.filter(({ by }) => by === 'ours').map(({ id, name, bpm, key, about, group }) => ({ id, name, bpm, key, about, group, subjects: FITS.filter(({ own }) => own.includes(id)).map((row) => row.id), source: 'Computed by our own code (sound/score.mjs), so it needs no file', may: 'Everybody, everywhere, schools too' }))
writeFileSync(join(out, LIST), `${JSON.stringify({ version: 1, made: new Date().toISOString().slice(0, 10), bytes: pieces.reduce((sum, one) => sum + one.bytes, 0), pieces, ours, held }, null, 1)}\n`)
console.log(`${pieces.length} pieces, ${(pieces.reduce((sum, one) => sum + one.bytes, 0) / 1e6).toFixed(1)} MB${bad ? `, ${bad} left out` : ''}`)
process.exitCode = bad ? 1 : 0
