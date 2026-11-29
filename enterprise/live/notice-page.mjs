// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The notice page (/live/notice): the link Tell the room puts in the call's chat. A short page, no
// account, no script, nothing about any one call or slate: what the agent captures, which services
// process it (the ones this server's AI control binds to Listening to calls and Building a slate
// from a call, by name), how long anything is kept (settings.live.retentionDays), that no call
// trains a model, and how anyone keeps their words out. It never names a plan or a price. Pure.
import { NOTICE_PAGE_WORDS } from '../common/live/words.mjs'

export const NOTICE_PATH = '/live/notice'

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** A provider's label as people read it: "Deepgram (call transcription)" → "Deepgram". */
export function providerName(label) {
  if (typeof label !== 'string') return null
  const name = label.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return name || null
}

/** → the page's HTML. listen, build: the providers' names (null: not set here); retentionDays. */
export function noticePage({ listen = null, build = null, retentionDays = 30, words = NOTICE_PAGE_WORDS } = {}) {
  const w = words
  const days = Number.isInteger(retentionDays) && retentionDays >= 0 ? retentionDays : 30
  const section = (title, text) => `<h2>${escape(title)}</h2>\n<p>${escape(text)}</p>`
  return [
    '<!DOCTYPE html>',
    '<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escape(w.title)}</title>`,
    '<style>body{font:16px/1.55 system-ui,-apple-system,sans-serif;max-width:36rem;margin:2rem auto;padding:0 1rem;color:#1c2430}h1{font-size:1.5rem}h2{font-size:1.05rem;margin:1.5rem 0 .25rem}</style>',
    '</head><body>',
    `<h1>${escape(w.title)}</h1>`,
    `<p>${escape(w.intro)}</p>`,
    section(w.capturedTitle, w.captured),
    section(w.providersTitle, w.providers(providerName(listen), providerName(build))),
    section(w.keptTitle, w.kept(days)),
    section(w.trainingTitle, w.training),
    section(w.optOutTitle, w.optOut),
    '</body></html>',
  ].join('\n')
}

// what the page's answer carries: no framing, no referrer, no scripts; cached briefly (it says
// nothing about any one call)
export const NOTICE_HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'public, max-age=300',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
})

/**
 * The page's route for api.addRoute. about() → { listen, build, retentionDays } as this server has
 * them now (null before Live started: the page then names no service).
 */
export function noticeRoute({ about }) {
  return {
    method: 'GET',
    path: NOTICE_PATH,
    handler: async (_req, res) => {
      let facts = null
      try {
        facts = await about()
      } catch {
        facts = null
      }
      res.statusCode = 200
      for (const [name, value] of Object.entries(NOTICE_HEADERS)) res.setHeader(name, value)
      res.end(noticePage(facts || {}))
    },
  }
}
