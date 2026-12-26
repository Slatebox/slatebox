// The finished films, read back as a person gets them. What is heard is looked for in the sound of the file, not read from
// the plan of it: at each landing something has to be struck, in the whole sound and in the part a laptop's speakers play.
// Also the streams, their lengths, the end, and the loudness. When a landing is seen comes from the camera's own path.
// Run: node scripts/sound-films-check.mjs <folder of sound-film.mjs and sound-talks.mjs>     fails if a landing is not heard
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LANDS } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { decoded, loudness, strokeAt } from './lib/sound-measures.mjs'

/** A landing is heard when the 50 ms after it are this much louder than the 50 before it, in dB; and it comes this late, in ms. */
const RISES = 6, LATE = [-5, 45]
const dir = process.argv[2], read = (name) => JSON.parse(readFileSync(join(dir, name), 'utf8')), rows = [], wrong = []
/** [kind, seconds of the first picture that shows it] */
const seen = (film) => {
  if (film !== 'system') { const { film: { fps }, moves } = read(`${film}.json`); return moves.map(({ kind, hit }) => [kind, Math.ceil(hit * fps - 1e-6) / fps]) }
  // (the picture at 7.500 s has the camera 3 millionths of a second before 95% of its way: that counts as there)
  const { moves, heights } = read('moves.json')
  return moves.filter(({ kind }) => kind !== 'cut').map(({ kind, at }, k, all) => [kind, heights.find(({ n, clock, ms }) => n * 1000 / 30 > at && n * 1000 / 30 < (all[k + 1]?.at ?? Infinity) && clock / ms >= LANDS[kind] - 1e-4).n / 30])
}
const level = ({ left, right, rate }, from, to = Infinity) => { let sum = 0, n = 0; for (let i = Math.max(0, Math.round(from * rate)); i < Math.min(left.length, to * rate); i += 1) { sum += left[i] ** 2 + right[i] ** 2; n += 2 } return 10 * Math.log10(sum / n + 1e-12) }
const over = (file, hz) => level(decoded(file, { filter: `highpass=f=${hz}:p=2,highpass=f=${hz}:p=2` }), 0)
for (const film of ['system', 'route-tall', 'trench-wide']) {
  const name = film === 'system' ? 'ours' : `${film}-ours`, file = join(dir, `${name}.mp4`)
  if (!existsSync(file)) continue
  const sound = decoded(file), { streams } = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration', '-of', 'json', file], { encoding: 'utf8' }).stdout), [video, audio] = ['video', 'audio'].map((kind) => streams.find((one) => one.codec_type === kind)), long = Number(video.duration)
  const lands = seen(film).map(([kind, t]) => {
    const all = strokeAt(sound, t), small = strokeAt(sound, t, { above: 300, within: 0.06 }), late = Math.round((all.at - t) * 1000)
    if (!(all.rise >= RISES && small.rise >= RISES && late >= LATE[0] && late <= LATE[1])) wrong.push(`${name}: ${kind} at ${t.toFixed(2)} s, ${late} ms, ${all.rise} dB, over 300 Hz ${small.rise} dB`)
    return { kind, seen: +t.toFixed(3), late, rise: all.rise, small: small.rise }
  })
  const { I, peak } = loudness(file), end = level(sound, long - 0.05), start = level(sound, 0, 1)
  if (Math.abs(I + 20) > 0.5 || peak > -1.5) wrong.push(`${name}: ${I} LUFS, peak ${peak} dB`)
  if (video.codec_name !== 'h264' || audio.codec_name !== 'aac' || Math.abs(audio.duration - long) > 0.034) wrong.push(`${name}: its streams`)
  if (end > -55 || start < -60) wrong.push(`${name}: begins at ${start.toFixed(0)} dB, ends at ${end.toFixed(0)} dB`)
  rows.push({ name, seconds: long, loud: I, peak, end: +end.toFixed(0), over300: over(file, 300), over500: over(file, 500), lands })
  console.log(`${name}  ${long.toFixed(1)} s, ${I} LUFS, peak ${peak} dB, last 50 ms ${end.toFixed(0)} dB, over 300 Hz ${rows.at(-1).over300.toFixed(1)}, over 500 Hz ${rows.at(-1).over500.toFixed(1)} dB`)
  for (const { kind, seen: t, late, rise, small } of lands) console.log(`   ${kind.padEnd(7)} seen ${t.toFixed(3)}  heard ${String(late).padStart(3)} ms after it  +${rise} dB, over 300 Hz +${small} dB`)
}
writeFileSync(join(dir, 'checked.json'), JSON.stringify(rows, null, 1))
console.log(wrong.length ? `NOT AS THEY SHOULD BE:\n${wrong.join('\n')}` : `all ${rows.flatMap(({ lands }) => lands).length} landings are heard`)
process.exitCode = wrong.length ? 1 : 0
