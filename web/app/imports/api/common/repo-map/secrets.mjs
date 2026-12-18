// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Words that look like a key, a token, a password or a connection string. A public repository may hold one its owner
// has not noticed; a map must never be where it is read from. Words that hold one are not shown at all (never a part of
// them), a name that is one is not used, and a file whose path is one is not listed. Too careful on purpose: the cost
// of a mistake is one line that is not said. Pure.

const KINDS = [
  /(?<![A-Za-z0-9])(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{12,}/, // AWS
  /(?:gh[opsur]|github_pat|glpat|gldt|npm|pypi|dop_v1|shp(?:at|ss|ca|pa)|hf|xai|pat|key|lin_api|sntrys|sbp|rk|whsec)[_-][A-Za-z0-9_-]{16,}/,
  /(?<![A-Za-z])(?:sk|pk|rk)[_-](?:live|test|proj|ant|or|svcacct|admin)?[_-]?[A-Za-z0-9_-]{16,}/i, // Stripe, OpenAI, Anthropic
  /xox[abeoprs]-[A-Za-z0-9-]{8,}|hooks\.slack\.com\/services\/\S+|discord(?:app)?\.com\/api\/webhooks\/\S+/i,
  /AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{10,}|GOCSPX-[0-9A-Za-z_-]{10,}/, // Google
  /SG\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, // SendGrid, a JSON web token
  /-----BEGIN|\bPRIVATE KEY\b|\bssh-(?:rsa|ed25519|dss) [A-Za-z0-9+/]{16,}/i,
  /[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/@]{0,200}:[^\s/@]{1,200}@/i, // postgres://name:word@host
  /\b(?:account ?key|shared ?access ?(?:key|signature)|pwd|password)\s*=\s*[^;\s]+/i, // Server=…;Password=…
]
const WORD = /\b(?:pass(?:word|wd|code|phrase)?s?|pwd|secrets?|tokens?|credentials?|api[ _-]?keys?|access[ _-]?keys?|private[ _-]?keys?|client[ _-]?secret|bearer|login)\b/gi
// after a word such as "password": something given as its value, or a word no dictionary has
const GIVEN = /^["'`)]*\s*(?:(?:is|are|of|=>?|:=?|→)\s*)["'`(]*(?=\S*[\d!@#$%^&*_+=-])\S{4,}|^["'`)]*\s*(?:=|:)\s*["'`]?\S{4,}|^[^.]{0,40}?(?:^|[\s"'`/(=:])(?=[^\s"'`]*[A-Za-z])(?=[^\s"'`]*\d)(?!(?:OAuth|OAuth2|SHA|SHA-?\d+|MD5|JWT|HS\d+|RS\d+|AES-?\d+|base64|utf-?8|v?\d[\w.-]*)(?![\w]))[^\s"'`]{6,}/i

/** How mixed the characters of a word are, in bits for each. */
function mixed(word) {
  const n = new Map()
  for (const c of word) n.set(c, (n.get(c) || 0) + 1)
  let bits = 0
  for (const k of n.values()) bits -= (k / word.length) * Math.log2(k / word.length)
  return bits
}
/** A long run of letters and digits that nobody would write as a word or a name. */
function random(word) {
  if (/^[0-9a-f]{32,}$/i.test(word) && /\d/.test(word)) return true
  if (word.length < 24 || (word.match(/\d/g) || []).length < 3 || !/[a-z]/.test(word) || !/[A-Z]/.test(word)) return false
  return mixed(word) >= 3.9
}

/** Whether words (or a path) hold something that looks like a secret. */
export function holdsSecret(text) {
  const said = String(text ?? '').slice(0, 4000)
  if (!said) return false
  if (KINDS.some((re) => re.test(said))) return true
  for (const run of said.matchAll(/[A-Za-z0-9+=_-]{24,}/g)) if (random(run[0])) return true
  for (const at of said.matchAll(WORD)) if (GIVEN.test(said.slice(at.index + at[0].length, at.index + at[0].length + 160))) return true
  return false
}
// what a path can hold whole: its names are cut at anything but letters and digits, so only a run of those counts
const IN_PATH = /(?<![A-Za-z0-9])(?:(?:AKIA|ASIA)[0-9A-Z]{16}(?![0-9A-Z])|(?:gh[opsur]|npm|hf)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|sk[_-](?:live|test|proj|ant)[_-][A-Za-z0-9_-]{16,}|xox[abeoprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})/
/** A path is names: only what is itself a key counts ("password-reset/token1.ts" is a file about one, a hash is a build's). */
export const pathHoldsSecret = (path) => IN_PATH.test(path) || String(path).split(/[^A-Za-z0-9]+/).some((run) => !/^[0-9a-f]+$/i.test(run) && random(run))
