// A film's picture and its sound, joined: the picture is copied as it is, the sound is set to a loudness and encoded, and
// the file is then read back. ffmpeg, on this machine.
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { loudness, wavOf } from './sound-measures.mjs'

const run = (...words) => { const done = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...words], { encoding: 'utf8', maxBuffer: 1 << 28 }); if (done.status) throw new Error(done.stderr.slice(-600)); return done }
/** What the page's rendered() gives, as a WAV file. */
export function pcmToWav({ pcm, rate }, file) {
  const raw = Buffer.from(pcm, 'base64'), all = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), left = new Float32Array(all.length / 2), right = new Float32Array(all.length / 2)
  for (let i = 0; i < left.length; i += 1) { left[i] = all[2 * i] / 32767; right[i] = all[2 * i + 1] / 32767 }
  writeFileSync(file, wavOf(left, right, rate))
}
const lengthOf = (file, kind) => { const said = spawnSync('ffprobe', ['-v', 'error', '-select_streams', kind, '-show_entries', 'stream=codec_name,duration,sample_rate,start_time', '-of', 'json', file], { encoding: 'utf8' }).stdout; return JSON.parse(said).streams?.[0] ?? null }

/** Peaks over -2 dB are held there for the few thousandths of a second they last. → { gain, over (dB held back), loud, peak, video, audio } of the finished file. */
export function joinSound({ picture, wav, out, loud = -20 }) {
  const { duration } = lengthOf(picture, 'v:0'), before = loudness(wav), gain = loud - before.I
  run('-i', picture, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', `volume=${gain}dB,alimiter=limit=0.79:attack=2:release=60:level=0:latency=1,apad=whole_dur=${duration}`, '-t', String(duration), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', out)
  const after = loudness(out)
  return { gain: +gain.toFixed(2), over: +Math.max(0, before.peak + gain + 2).toFixed(1), loud: after.I, peak: after.peak, video: lengthOf(out, 'v:0'), audio: lengthOf(out, 'a:0') }
}
