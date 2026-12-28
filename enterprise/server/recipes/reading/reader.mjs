// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What runs in the reader's process (host.mjs starts it): a recipe that reads a repository, whole, or the parts of a
// synced file. It holds no token, no environment and no network: what it needs it asks the app for over one pipe
// (/server/apart/talk.mjs), as the recipe's own ctx. This file is the source; scripts/repo-reading-program.mjs bundles
// it, with the recipes it runs, into generated/program.mjs.
import { createReadStream, writeSync } from 'node:fs'
import { createGunzip } from 'node:zlib'
import { takeFonts } from '/server/apart/no-engine.mjs'
import { frame, frameReader } from '/server/apart/talk.mjs'
import architecture from '../../../recipes/github-architecture/run.mjs'
import infrastructure from '../../../recipes/github-infrastructure/run.mjs'
import pullRequests from '../../../recipes/github-pr-impact/run.mjs'
import { mergeDiagram, placeDiagram, readDiagramFile } from '../../../recipes/github-mermaid-sync/file.mjs'
import { createTarReader, TAR_LIMITS } from '../vendors/github/tar.mjs'
import { errorOf, plainError } from './errors.mjs'

const RECIPES = { 'github-architecture': architecture, 'github-infrastructure': infrastructure, 'github-pr-impact': pullRequests }
const FILES = {
  diagram: readDiagramFile,
  place: placeDiagram,
  // (the engine's fonts come with the slate)
  merge({ fonts, ...job }) {
    takeFonts(fonts)
    return mergeDiagram(job)
  },
}
// a file this long is named to the app before it is read, so a slow one can be said by its name
const NAMED = 4096

// The pipe it was started with, read and written as a file already open: the server's Node (26.13.1) counts a net.Socket
// on it as the network, which this process does not have. The Node on a developer's machine may not yet.
const pipe = createReadStream(null, { fd: 3, autoClose: false })
// (process.exit would wait for the read that is always open on the pipe, and the app for this process)
const leave = () => process.kill(process.pid, 'SIGKILL')
const send = (message) => {
  const bytes = Buffer.concat(frame(message))
  // (at once, before what comes next: the app must know which file is being read when that takes too long)
  try {
    for (let from = 0; from < bytes.length;) from += writeSync(3, bytes, from)
  } catch {
    leave() // the app is gone
  }
}
const calls = new Map()
const streams = new Map()
let ids = 0
let now = 0
let refused = null

const call = (method, ...args) => new Promise((resolve, reject) => {
  ids += 1
  calls.set(ids, { resolve, reject })
  send({ c: ids, m: method, a: args })
})
const eaten = (id, bytes) => send({ took: bytes, of: id })
const naming = (each) => (path, text) => {
  if (text.length < NAMED) return each(path, text)
  send({ at: path })
  each(path, text)
  return send({ at: null })
}

/** GitHub's tarball, unpacked here as it comes. */
function tarball(repo, ref, { want, each, maxFileBytes } = {}) {
  const reader = createTarReader({ want, each: each && naming(each), maxFileBytes })
  return new Promise((resolve, reject) => {
    ids += 1
    const id = ids
    let unpack = null
    let size = 0
    const over = () => {
      streams.delete(id)
      calls.delete(id)
    }
    const fail = (error) => {
      over()
      unpack?.destroy()
      reject(error)
    }
    const take = (bytes) => {
      size += bytes.length
      if (size > TAR_LIMITS.unpackedBytes) return fail(new RangeError('Array buffer allocation failed'))
      try {
        return reader.push(bytes)
      } catch (error) {
        return fail(error)
      }
    }
    const done = () => {
      over()
      resolve(reader.end())
    }
    streams.set(id, {
      fail,
      piece(bytes) {
        if (!bytes.length) return unpack ? unpack.end() : done()
        if (!size && !unpack && bytes[0] === 0x1f && bytes[1] === 0x8b) {
          unpack = createGunzip()
          unpack.on('data', take)
          unpack.on('error', fail)
          unpack.on('end', done)
        }
        if (unpack) return unpack.write(bytes, () => eaten(id, bytes.length))
        take(bytes)
        return eaten(id, bytes.length)
      },
    })
    calls.set(id, { resolve: () => {}, reject: fail })
    send({ c: id, m: 'github.archive', a: [repo, ref] })
  })
}

// a context file, read once every file is here (architecture/context.mjs readContext)
const at = (path, text) => { if (path === null || text?.length >= NAMED) send({ at: path }) }

/** One file's text: named to the app as the file being read, until the next call. */
async function contents(repo, path, ref) {
  const text = await call('github.contents', repo, path, ref)
  if (text?.length >= NAMED) send({ at: path })
  return text
}

/** The recipe's ctx (context.mjs), each part of it asked for over the pipe. */
function contextOf(job) {
  const { instance, run, github, clouds, ai } = job.ctx
  const sayTo = (method) => (...args) => send({ n: method, a: args })
  const calling = (group, names) => Object.fromEntries(names.map((name) => [name, (...args) => call(`${group}.${name}`, ...args)]))
  return {
    instance, run,
    now: () => now,
    vendor: {
      ...(github && { github: { ...calling('github', github), contents, tarball, at } }),
      ...(clouds && { clouds: calling('clouds', clouds) }),
    },
    ai: ai && {
      json: (request) => call('ai.json', request),
      ...(ai.claim && { claim: () => call('ai.claim') }),
      ...(ai.refused && { refused: () => refused }),
    },
    ledger: {
      ...calling('ledger', ['get', 'tombstone', 'isTombstoned']),
      // (one row at a time: a row can be large)
      upsert: async (rows) => { for (const row of rows || []) await call('ledger.upsert', [row]) },
      since: async (...args) => (await call('ledger.since', ...args)).map((row) => (typeof row.at === 'string' ? { ...row, at: new Date(row.at) } : row)),
    },
    slates: calling('slates', ['read', 'noteId']),
    quarantine: (value) => call('quarantine', value),
    setCursor: sayTo('setCursor'), log: sayTo('log'), emit: sayTo('emit'),
  }
}

// the last word, on the output: what went over the pipe is all there by now
// (once: an error after it is not another answer. One that can't be written is none yet: its error is said instead.)
let said = false
const finish = (reply) => {
  if (said) return
  const text = JSON.stringify(reply)
  said = true
  process.stdout.write(text, leave)
}
const full = (error) => /allocation failed|out of memory|Invalid (?:string|array|typed array) length|Cannot create a string longer/i.test(error?.message || '')
const failure = (error) => (full(error) && !error.from ? { ok: false, code: 'too_large', message: 'out of memory' } : { ok: false, code: 'recipe', from: error?.from ?? null, error: plainError(error, { stack: true }) })

async function recipe(job) {
  const answer = (await RECIPES[job.recipe](contextOf(job))) ?? null
  const slates = answer?.desired?.slates
  if (!Array.isArray(slates)) return finish({ ok: true, value: { answer } })
  for (const slate of slates) send({ s: slate })
  return finish({ ok: true, value: { answer: { ...answer, desired: { ...answer.desired, slates: [] } } } })
}

pipe.on('data', frameReader({
  onMessage(message) {
    if (message.now !== undefined) now = message.now
    if (message.refused !== undefined) refused = message.refused
    if (message.job) {
      if (message.job.recipe) recipe(message.job).catch((error) => finish(failure(error)))
    } else if (message.r) {
      const one = calls.get(message.r)
      calls.delete(message.r)
      if (message.error) one?.reject(Object.defineProperty(errorOf(message.error), 'from', { value: message.r }))
      else one?.resolve(message.v)
    } else if (message.q) {
      let reply
      try {
        reply = { q: message.q, v: FILES[message.m](...message.a) }
      } catch (error) {
        if (full(error)) return finish(failure(error))
        reply = { q: message.q, error: plainError(error, { stack: true }) }
      }
      send(reply)
    }
    return undefined
  },
  onBytes: (id, bytes) => (streams.has(id) ? streams.get(id).piece(bytes) : eaten(id, bytes.length)),
}))
pipe.on('end', leave)
pipe.on('error', leave)
// (an error nobody caught, a promise's too, ends it as well: said, or the app would wait for its time to run out)
process.on('uncaughtException', (error) => finish(full(error) ? failure(error) : { ok: false, code: 'failed', message: 'the reader stopped' }))
