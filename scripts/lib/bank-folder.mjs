// The folder the made pieces of the bank live in, outside every public repository: bank.json, the list, and one .pack a piece (32 kHz
// stereo as sound-pack.mjs packs it). Written by scripts/sound-bank-make.mjs, read by film-sound.mjs and sound-bank-load.mjs.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const LIST = 'bank.json'
export const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** → { list, ids (the pieces whose file is there), entry(id), data(id) }. A file that is not the one of the list is never used. */
export function openBank(folder) {
  const list = JSON.parse(readFileSync(join(folder, LIST), 'utf8')), at = (one) => join(folder, one.file), there = new Map(list.pieces.filter((one) => /^[a-z-]+\.pack$/.test(one.file) && existsSync(at(one))).map((one) => [one.id, one]))
  const entry = (id) => { const one = there.get(id); if (!one) throw new Error(`${id} is not in ${folder}.`); return one }
  return { list, ids: [...there.keys()], entry, data(id) { const one = entry(id), data = readFileSync(at(one)); if (sha256(data) !== one.sha256) throw new Error(`${one.file} is not the file ${LIST} describes.`); return data } }
}
