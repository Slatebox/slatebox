// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// deps.readFile of the action slates.importDiagram, and what the Canva and Microsoft imports read with: a file somebody
// brings, taken apart (file-reader.mjs) in a process of its own with a limit on its time and its memory, so that everyone
// else is answered meanwhile, whatever the file is. What it holds comes back as plain data.
import { DiagramImportError } from '../diagram-import/common.mjs'
import { fonts } from './engine-answers.mjs'
import { READING, ReadingError, readAfterPictures } from './readings.mjs'
import { bytesFrame } from './talk.mjs'
import { createTurns } from './turns.mjs'

// a person waits for this one. A file is at most 20 MB and takes up to eleven times its size (diagram-import/places.mjs); its
// answer holds its pictures too (diagram-import/pictures.mjs: 16 MB)
const LIMITS = Object.freeze({ ...READING, hardMs: 20000, cpuSeconds: 30, heapMb: 384, rssMb: 560, dataMb: 900, waitMs: 60000, roomMs: 30000, answerBytes: 40 * 1024 * 1024, queue: Object.freeze({ most: 40, perPerson: 10 }) })
// (turns of its own: a file does not wait for someone's repository, nor for a diagram being laid out)
const fileTurns = Object.freeze({ working: createTurns({ most: 2, perPerson: 1 }), living: createTurns({ most: 2, perPerson: 1 }) })

const NOT_NOW = Object.freeze({
  reading_busy: 'Other files are being read right now.',
  reading_no_room: 'This server has too little free memory to read the file right now.',
  reading_failed: 'The file could not be read this time.',
})

/** Puts the bytes back where the answer names them. */
function whole({ answer, bytes }) {
  const held = bytes.map((text) => Buffer.from(text, 'base64'))
  const walk = [answer]
  while (walk.length) {
    const one = walk.pop()
    for (const [key, value] of Object.entries(one)) {
      if (!value || typeof value !== 'object') continue
      if (Number.isInteger(value.$bytes)) one[key] = held[value.$bytes]
      else walk.push(value)
    }
  }
  return answer
}

/** program() → the bundle's text. → (bytes, file: file-reader.mjs takeApart's, { person }) → what takeApart returns, or its DiagramImportError */
export function createFileReader({ program, limits = LIMITS, turns = fileTurns, ...apart }) {
  return async (bytes, file, { person } = {}) => {
    // (without the file: one without words is refused before a process is started)
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw new DiagramImportError('diagram_empty', 'The file is empty.')
    try {
      const answer = whole(await readAfterPictures(async () => `globalThis.readingJob=${JSON.stringify({ file, fonts })};\n${await program()}`, {
        person, limits, turns, ...apart,
        good: (value) => Boolean(value?.answer && Array.isArray(value.bytes)),
        talk: (pipe) => { for (const part of bytesFrame(1, bytes)) pipe.write(part) },
      }))
      if (answer.source?.kind === 'pdf') answer.source.base64 = bytes.toString('base64')
      return answer
    } catch (error) {
      if (error?.more?.unforeseen) apart.log?.({ code: error.code, cause: { message: error.more.unforeseen } })
      if (`${error?.code}`.startsWith('diagram_')) throw new DiagramImportError(error.code, error.message)
      if (!(error instanceof ReadingError)) throw error
      if (error.status === 422) throw new DiagramImportError('diagram_too_large', error.code === 'reading_too_slow' ? 'The file takes too long to read. Split it into smaller files.' : 'The file is too large to read at once. Split it into smaller files.')
      throw new ReadingError(error.code, error.status, `${NOT_NOW[error.code] ?? NOT_NOW.reading_failed} Try again in a few minutes.`, error)
    }
  }
}
