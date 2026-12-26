// Works out every set of transition sounds, measures it and writes short samples to listen to.
// Run: node scripts/sound-bank.mjs <folder>        needs Chromium; writes <set>.wav, thirty-<set>.wav and measured.json
// The trims in sound/bank.mjs come from here: `off` is how much louder (+) or softer (-) a moment is than the first set's.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SOUND_SETS } from '../web/app/imports/api/common/sound-bank.mjs'
import { apart, begins, likeness, loudest, middle, missing, openBank, peak, RATE } from './lib/sound-bank-render.mjs'
import { wavOf } from './lib/sound-measures.mjs'
import { MOMENTS, thirty } from './lib/sound-bank-moments.mjs'

const out = process.argv[2]
if (!out || missing) { console.error(missing || 'Usage: node scripts/sound-bank.mjs <folder>'); process.exit(1) }
mkdirSync(out, { recursive: true })
const bank = await openBank(), facts = {}
for (const { id } of SOUND_SETS) {
  if (id === 'none') continue
  const choice = { set: id }, said = (facts[id] = {})
  for (const [name, how] of Object.entries(MOMENTS)) { const sound = await bank.one({ choice, ...how }); said[name] = { loud: +loudest(sound).toFixed(1), phone: +loudest(sound, { phone: true }).toFixed(1), peak: +peak(sound).toFixed(1), begins: +(begins(sound) - 0.2).toFixed(4), middle: +(middle(sound) - 0.2).toFixed(3), ...likeness(sound) } }
  const long = thirty(), talk = await bank.talk({ choice, ...long })
  said.thirty = { loud: +loudest(talk).toFixed(1), peak: +peak(talk).toFixed(1) }
  said.cost = await bank.cost({ choice })
  // the samples are lifted by the same amount for all, as a page would play them with the computer's volume up
  const lift = 10 ** (6 / 20), louder = ({ left, right }) => wavOf(left.map((v) => v * lift), right.map((v) => v * lift), RATE), n = String(SOUND_SETS.findIndex((one) => one.id === id) + 1).padStart(2, '0')
  writeFileSync(join(out, `${n}-${id}.wav`), louder(await bank.tried({ choice })))
  writeFileSync(join(out, `thirty-${n}-${id}.wav`), louder(talk))
}
for (const [id, said] of Object.entries(facts)) {
  for (const name of Object.keys(MOMENTS)) said[name].off = +(said[name].loud - facts.slatebox[name].loud).toFixed(1)
  console.log(id.padEnd(9), Object.keys(MOMENTS).map((name) => `${name} ${said[name].loud} (${said[name].off}) ph ${said[name].phone} pk ${said[name].peak} t ${name.startsWith('way') ? said[name].middle : said[name].begins} ${said[name].hz}Hz n${said[name].notes} ${said[name].lasts}s`).join('\n          '), `\n          thirty ${JSON.stringify(said.thirty)} cost ${JSON.stringify(said.cost)}`)
}
const ids = Object.keys(facts), pairs = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b, ...Object.keys(MOMENTS).slice(0, 6).map((name) => +apart(facts[a][name], facts[b][name]).toFixed(2))])).sort((x, y) => Math.min(...x.slice(2)) - Math.min(...y.slice(2)))
console.log('closest pairs (a, b, then six moments):'); for (const pair of pairs.slice(0, 14)) console.log(' ', pair.join(' '))
writeFileSync(join(out, 'measured.json'), JSON.stringify({ facts, pairs }, null, 1))
console.log('errors', bank.errors)
await bank.close()
