// What our own score measures, without a browser: each part's loudness, peak and balance, and how long it takes to draw.
// Run: node scripts/sound-measure.mjs [folder for the WAV files]     (ffmpeg measures the loudness)
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drawNow, FIRST_LIGHT, PARTS } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { loudness, shares, wavOf } from './lib/sound-measures.mjs'

const RATE = 48000, out = process.argv[2] || join(tmpdir(), 'sound-measure')
mkdirSync(out, { recursive: true })
const mix = [new Float32Array(RATE * 20), new Float32Array(RATE * 20)]
drawNow(FIRST_LIGHT, 'beat', RATE) // the first one is slower: nothing is compiled yet
let all = 0
for (const part of PARTS) {
  const start = performance.now(), { left, right } = drawNow(FIRST_LIGHT, part, RATE), took = performance.now() - start
  all += took
  const file = join(out, `${part}.wav`)
  writeFileSync(file, wavOf(left, right, RATE))
  if (['bed', 'bass', 'beat', 'top'].includes(part)) for (let i = 0; i < mix[0].length; i += 1) { mix[0][i] += left[i % left.length]; mix[1][i] += right[i % right.length] }
  console.log(part.padEnd(6), `${Math.round(took)} ms`, JSON.stringify(loudness(file)), 'low/mid/high %', shares(left, right, RATE).join('/'))
}
writeFileSync(join(out, 'all.wav'), wavOf(...mix, RATE))
console.log('all four', JSON.stringify(loudness(join(out, 'all.wav'))), shares(...mix, RATE).join('/'), `drawn in ${Math.round(all)} ms`, 'ffmpeg', spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' }).stdout.split('\n')[0].slice(0, 24))
