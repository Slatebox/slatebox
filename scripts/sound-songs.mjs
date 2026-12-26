// Finished pieces of music (WAV files that stay outside the repository) made ready for a talk, as the server makes them:
// measured, cut, packed. Writes <folder>/<name>.json: { name, track, data (base64) }.
// Run: node scripts/sound-songs.mjs <folder> name=<file.wav>:<bpm>:calm8,lift8,full8,end8 …
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { madeTrack } from '../web/app/server/sound/track.mjs'

const [out, ...asked] = process.argv.slice(2)
if (!out || !asked.length) { console.error('sound-songs.mjs <folder> name=<file.wav>:<bpm>:calm8,lift8,full8,end8 …'); process.exit(64) }
mkdirSync(out, { recursive: true })
for (const one of asked) {
  const [, name, file, bpm, parts] = /^([\w-]+)=(.+):(\d+):([\w,]+)$/.exec(one), sections = parts.split(',').map((part) => { const [, kind, bars] = /^([a-z]+)(\d+)$/.exec(part); return { kind, bars: Number(bars) } })
  const made = madeTrack(readFileSync(file), { bpm: Number(bpm), sections })
  if (!made.ok) { console.log(name, 'refused:', made.why); process.exitCode = 1; continue }
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ name, track: made.track, data: Buffer.from(made.data).toString('base64') }))
  console.log(name, `${(made.data.length / 1e6).toFixed(2)} MB`, JSON.stringify({ ...made.track, parts: made.track.parts.map(({ notes: _, ...part }) => part) }))
}
