// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// deps.readComponents of the action security.draw: the services and connections in the files a person sent
// (component-reader.mjs), read in a process of its own.
import { READING, ReadingError, readApart } from './readings.mjs'

// what a person who sent files is told, by the reading's own code (readings.mjs readingError)
const WORDS = Object.freeze({
  reading_too_slow: 'These files took too long to read. Send fewer or smaller ones.',
  reading_too_large: 'These files are too large to read at once. Send fewer or smaller ones.',
  reading_busy: 'Other files are being read right now. Try again in a few minutes.',
  reading_no_room: 'This server has too little free memory to read the files right now. Try again in a few minutes.',
  reading_failed: 'The files could not be read this time. Try again in a few minutes.',
})
const inWords = (error) => {
  throw error instanceof ReadingError && WORDS[error.code] ? new ReadingError(error.code, error.status, WORDS[error.code], error.cause) : error
}
// a person waits for this one, and it holds at most 4 MB of files (security/views.mjs FILE_LIMITS)
const LIMITS = Object.freeze({ ...READING, hardMs: 20000, cpuSeconds: 30, waitMs: 20000, roomMs: 5000, queue: Object.freeze({ most: 20, perPerson: 3 }) })

/** program() → the bundle's text. → (files: [[path, text]], { repo, person }) → { services, serviceEdges } */
export function createComponentReader({ program, limits = LIMITS, ...apart }) {
  return async (files, { repo = null, person } = {}) =>
    readApart(async () => `globalThis.readingJob=${JSON.stringify({ files, repo })};\n${await program()}`, { person, limits, good: (value) => Array.isArray(value?.services) && Array.isArray(value.serviceEdges), ...apart }).catch(inWords)
}
