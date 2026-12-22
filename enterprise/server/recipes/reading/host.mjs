// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The app's side of the reader's process (reader.mjs): the recipes that read a repository's files run there, whole, and
// ask for what they need over one pipe. This side answers from the run's own ctx, so every vendor call, ledger row, log
// line, event and agent request is made, counted and refused here exactly as before; the tokens never leave the app.
//   run(recipe, ctx, { person })   what runner.mjs calls for every recipe: these in a reader, Diagrams as code here with
//                                  its files read there (ctx.reading), any other as it is
// Limits, the queue and the words when a reading does not finish: /server/apart/readings.mjs.
import { AsyncResource } from 'node:async_hooks'
import { ApartError } from '/server/apart/child.mjs'
import { fonts, placed } from '/server/apart/engine-answers.mjs'
import { READING, readApart } from '/server/apart/readings.mjs'
import { bytesFrame, frame, frameReader } from '/server/apart/talk.mjs'
import { READ_CALLS } from '../vendors/github/index.mjs'
import { errorOf, plainError } from './errors.mjs'

export const READS_REPOSITORIES = Object.freeze(['github-architecture', 'github-infrastructure', 'github-pr-impact'])
export const READS_FILES = Object.freeze(['github-mermaid-sync'])
// One message (a ledger row holds 4 MB, context.mjs), and all of a run's together; and the archive bytes sent ahead.
export const TALK = Object.freeze({ messageBytes: 6 * 1024 * 1024, totalBytes: 96 * 1024 * 1024, aheadBytes: 1024 * 1024 })
const SYNC_ADVICE = Object.freeze({ file: 'Make it shorter, or stop syncing it, then run this again.', all: 'Sync fewer files, then run this again.' })
// (a person who waits for a preview is told sooner)
const PREVIEW_WAIT_MS = 40000

/** The calls a reader may make, each from the run's own ctx. */
function callsOf(ctx) {
  const { github, clouds } = ctx.vendor
  const table = {
    'ledger.get': (key) => ctx.ledger.get(key),
    'ledger.upsert': (rows) => ctx.ledger.upsert(rows),
    'ledger.since': (...args) => ctx.ledger.since(...args),
    'ledger.tombstone': (key) => ctx.ledger.tombstone(key),
    'ledger.isTombstoned': (key) => ctx.ledger.isTombstoned(key),
    'slates.read': (...args) => ctx.slates.read(...args),
    'slates.noteId': (key) => ctx.slates.noteId(key),
    'ai.json': (request) => ctx.ai.json(request),
    'ai.claim': () => ctx.ai.claim(),
    'clouds.list': (request) => clouds.list(request),
    quarantine: (value) => ctx.quarantine(value),
  }
  for (const name of READ_CALLS) if (name !== 'tarball' && typeof github?.[name] === 'function') table[`github.${name}`] = (...args) => github[name](...args)
  return new Map(Object.entries(table))
}

const jobOf = (recipe, ctx) => ({
  recipe: recipe.manifest.id,
  ctx: {
    instance: ctx.instance, run: ctx.run,
    github: ctx.vendor.github ? READ_CALLS.filter((name) => typeof ctx.vendor.github[name] === 'function') : null,
    clouds: ctx.vendor.clouds ? ['list'] : null,
    ai: ctx.ai ? { claim: typeof ctx.ai.claim === 'function', refused: typeof ctx.ai.refused === 'function' } : null,
  },
})

/** What a reader needs of the engine, which it does not have (web/app/server/apart/no-engine.mjs): where each note of the slate is, and the fonts. */
const withEngine = ({ slate, ...job }) => ({
  ...job, fonts, slate: { ...slate, nodes: placed(slate.nodes) },
})

const write = (pipe, frames) => { for (const part of frames) pipe.write(part) }
/** Reads the reader's messages, and ends it when one is not what it should be. */
function listen(pipe, end, onMessage) {
  const feed = frameReader({ onMessage, onTooMuch: () => { throw new ApartError('too_large', 'the answer is too long') }, most: TALK.messageBytes, total: TALK.totalBytes })
  // (what a message asks for is done as the run that started the reader: whose allowance and which call it is)
  pipe.on('data', AsyncResource.bind((chunk) => {
    try {
      feed(chunk)
    } catch (error) {
      end(error)
    }
  }))
}

/**
 * deps: program() → the bundle's text; limits, turns, spare, memoryOf (tests; else /server/apart/readings.mjs's own)
 */
export function createRepoReader({ program, limits = READING, ...apart }) {
  /** One recipe, whole, in a reader. → what its run answered, or what it threw. */
  async function runApart(recipe, ctx, person) {
    const table = callsOf(ctx)
    const thrown = new Map() // the app's own errors by the call they came from: handed on as they were
    const slates = []
    const { signal } = ctx
    const talk = (pipe, { end, pause, resume, at, rest, again }) => {
      let open = 0 // calls it waits for
      let ahead = 0 // archive bytes it has not taken yet
      let gone = false
      let taken = () => {}
      const clock = () => (!open || ahead ? resume() : pause())
      const state = () => ({ now: ctx.now(), ...(ctx.ai?.refused && { refused: ctx.ai.refused() ?? null }) })
      const reply = (message) => {
        if (gone) return
        open -= 1
        write(pipe, frame({ ...message, ...state() }))
        clock()
      }
      async function archive(id, [repo, ref]) {
        for await (const piece of await table.get('github.archive')(repo, ref)) {
          for (let from = 0; from < piece.length; from += 65536) {
            const part = piece.subarray(from, from + 65536)
            ahead += part.length
            clock()
            write(pipe, bytesFrame(id, part))
          }
          while (ahead > TALK.aheadBytes && !gone) await new Promise((resolve) => { taken = resolve })
          if (gone) return
        }
        open -= 1
        clock()
        write(pipe, bytesFrame(id, Buffer.alloc(0)))
      }
      async function answer({ c: id, m: method, a: args }) {
        try {
          if (!table.has(method)) throw new Error(`A reader does not call ${method}.`)
          // (between parsing a large row and saving it, others are answered)
          await new Promise((resolve) => { setImmediate(resolve) })
          if (gone) return
          if (method === 'github.archive') return void await archive(id, args)
          // the agent can take minutes: someone else's reading has the turn meanwhile
          if (method === 'ai.json') rest()
          let value
          try {
            value = await table.get(method)(...args)
          } finally {
            if (method === 'ai.json' && !gone) await again()
          }
          reply({ r: id, v: value })
        } catch (error) {
          thrown.set(id, error)
          reply({ r: id, error: plainError(error) })
        }
      }
      listen(pipe, end, (message) => {
        if (message.c) {
          at(null)
          open += 1
          clock()
          answer(message)
        } else if (message.n) {
          if (['log', 'emit', 'setCursor'].includes(message.n)) ctx[message.n](...message.a)
        } else if (message.took) {
          // (each piece taken, and each file begun, starts its clock for one thing again: child.mjs stretchMs)
          ahead -= message.took
          taken()
          pause()
          clock()
        } else if (message.at !== undefined) {
          at(message.at)
          pause()
          clock()
        }
        else if (message.s) slates.push(message.s)
      })
      write(pipe, frame({ job: jobOf(recipe, ctx), ...state() }))
      return () => {
        gone = true
        taken()
      }
    }
    try {
      const { answer } = await readApart(await program(), { person, signal, talk, limits: ctx.run.mode === 'preview' ? { ...limits, waitMs: Math.min(limits.waitMs, PREVIEW_WAIT_MS) } : limits, ...apart })
      return answer?.desired ? { ...answer, desired: { ...answer.desired, slates } } : answer
    } catch (error) {
      if (error?.code === 'recipe') throw thrown.get(error.more.from) ?? errorOf(error.more.error)
      throw error
    }
  }

  /** The files of one run of Diagrams as code, each read in the run's one reader, started at the first. */
  function filesOf(ctx, person) {
    let opened = null
    let ask = null
    let close = () => {}
    let failed = null
    const { signal } = ctx
    function start() {
      return new Promise((resolve, reject) => {
        const waiting = new Map()
        let ids = 0
        program().then((text) => readApart(text, {
          person, signal, limits, advice: SYNC_ADVICE, ...apart,
          talk(pipe, { end, pause, resume, at, rest, again }) {
            let held = true
            listen(pipe, end, (message) => {
              const one = waiting.get(message.q)
              if (!one) return
              waiting.delete(message.q)
              pause()
              rest()
              held = false
              if (message.error) one.reject(errorOf(message.error))
              else one.resolve(message.v)
            })
            close = () => end(Object.assign(new Error('done'), { code: 'done' }))
            ask = async (method, args, path) => {
              if (!held) await again()
              if (failed) throw failed
              held = true
              at(path)
              resume()
              return new Promise((yes, no) => {
                ids += 1
                waiting.set(ids, { resolve: yes, reject: no })
                write(pipe, frame({ q: ids, m: method, a: args }))
              })
            }
            pause()
            resolve()
            return null
          },
        })).catch((error) => {
          failed = error
          reject(error)
          for (const one of waiting.values()) one.reject(error)
        })
      })
    }
    const reads = (method, sent = (value) => value) => async (value, path) => {
      if (failed) throw failed
      opened ||= start()
      await opened
      return ask(method, [sent(value)], path)
    }
    return { reading: Object.freeze({ diagram: reads('diagram'), place: reads('place'), merge: reads('merge', withEngine) }), close: () => close() }
  }

  return {
    async run(recipe, ctx, { person } = {}) {
      const id = recipe.manifest?.id
      if (READS_REPOSITORIES.includes(id)) return runApart(recipe, ctx, person)
      if (!READS_FILES.includes(id)) return recipe.run(ctx)
      const files = filesOf(ctx, person)
      try {
        return await recipe.run(Object.freeze({ ...ctx, reading: files.reading }))
      } finally {
        files.close()
      }
    },
  }
}
