// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a file reaches outside itself, by name: the environment keys it reads (Node's env object,
// Python's os.environ and getenv, Go's Getenv, Ruby's ENV; Meteor settings are not keys) and the hosts it calls
// (https://api.stripe.com/...). Example env files (.env.example, .env.sample, .env.template) give their
// keys. Only names are kept: never a value, never a whole URL (a path or query can carry a secret),
// and a real .env file is never read.

export const match = (path) => /\.(?:[cm]?[jt]sx?|py|go|rb)$/.test(path) || /(?:^|\/)(?:[\w-]+\.)?env\.(?:example|sample|template|dist)$/.test(path) || /(?:^|\/)\.env\.(?:example|sample|template|dist)$/.test(path)

const KEY = /^[A-Z][A-Z0-9_]{2,63}$/
const uniq = (list) => [...new Set(list)].sort()
// hosts that say nothing about an outside system
const LOCAL = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|example\.(com|org)|[\w-]+\.example\.(com|org)|www\.w3\.org|schemas\.\w+|json-schema\.org|github\.com\/[\w-]+)$/

export function extract(path, text) {
  const env = []
  if (/env\.(?:example|sample|template|dist)$/.test(path)) {
    for (const m of text.matchAll(/^[^\S\r\n\u2028\u2029]*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/gm)) env.push(m[1])
  } else {
    for (const m of text.matchAll(/\bprocess\.env\.([A-Z][A-Z0-9_]*)\b/g)) env.push(m[1])
    for (const m of text.matchAll(/\bprocess\.env\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\]/g)) env.push(m[1])
    for (const m of text.matchAll(/\b(?:os\.environ(?:\.get)?|os\.getenv|getenv|ENV\.fetch|Getenv)\s*[[(]\s*['"]([A-Z][A-Z0-9_]*)['"]/g)) env.push(m[1])
    for (const m of text.matchAll(/\bENV\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\]/g)) env.push(m[1])
  }
  const hosts = []
  if (!/env\./.test(path))
    for (const m of text.matchAll(/['"`]https?:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?::\d+)?(?:[/'"`?#])/gi)) {
      const host = m[1].toLowerCase()
      // a link to read (docs., www., a dashboard or a marketplace page) is not a call
      if (!LOCAL.test(host) && !/^(docs|www|dashboard|marketplace|status|blog|help|support|developers?|community|learn)\./.test(host)) hosts.push(host)
    }
  const out = {}
  const keys = uniq(env.filter((k) => KEY.test(k)))
  if (keys.length) out.env = keys
  if (hosts.length) out.hosts = uniq(hosts)
  return out
}
