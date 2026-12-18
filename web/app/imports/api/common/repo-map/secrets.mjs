// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Words that look like a key, a token, a password or a connection string. A public repository may hold one its owner
// has not noticed; a map must never be where it is read from. Words that hold one are not shown at all (never a part of
// them), a name that is one is not used, and a file whose path is one is not listed. Too careful on purpose: the cost
// of a mistake is one line that is not said. Pure.

const KINDS = [
  /(?<![A-Za-z0-9])(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{12,}/, // AWS
  /(?:gh[opsur]|github_pat|glpat|gldt|npm|pypi|dop_v1|dckr_pat|shp(?:at|ss|ca|pa)|hf|xai|pat|key|lin_api|sntrys|sbp|rk|whsec)[_-][A-Za-z0-9_-]{16,}/,
  /(?<![A-Za-z])(?:sk|pk|rk)[_-](?:live|test|proj|ant|or|svcacct|admin)?[_-]?[A-Za-z0-9_-]{16,}/i, // Stripe, OpenAI, Anthropic
  /xox[abeoprs]-[A-Za-z0-9-]{8,}|hooks\.slack\.com\/services\/\S+|discord(?:app)?\.com\/api\/webhooks\/\S+/i,
  /AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{10,}|GOCSPX-[0-9A-Za-z_-]{10,}/, // Google
  /SG\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, // SendGrid, a JSON web token
  /-----BEGIN|\bPRIVATE KEY\b|\bssh-(?:rsa|ed25519|dss) [A-Za-z0-9+/]{16,}/i,
  /[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/@]{0,200}:[^\s/@]{1,200}@/i, // postgres://name:word@host
  /\b(?!https?:)[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/@:]{0,80}:[^\s@]{1,100}@/i, // the same, with a slash in the word
  /:\/\/(?=[^\s/@]{0,200}\d)[^\s/@]{10,200}@/, // https://token@host
  /[?&#](?:sig|signature|(?:access_|auth_|refresh_|id_)?token|api_?key|password|passwd|pwd|secret)=[^&\s]{3,}/i, // an address with one in its question
  /\bbasic\s+(?=[A-Za-z0-9+/]*[\d=])[A-Za-z0-9+/]{8,}={0,2}(?![A-Za-z0-9])/i, // Authorization: Basic …
  /\blog(?:ged)? ?in (?:with|as|using) \S{1,40}\/(?=\S*\d)\S{3,}/i, // log in with admin/…
  /\b(?:account ?key|shared ?access ?(?:key|signature)|pwd|password)\s*=\s*[^;\s]+/i, // Server=…;Password=…
]
const PASS = /^(?:pass(?:word|wd|code|phrase)|pwd|passwort)$/i
// (not after a letter: DB_PASSWORD is one, "compass" is none)
const WORD = /(?<![A-Za-z])(?:pass(?:word|wd|code|phrase)?s?|passwort|pwd|secrets?|tokens?|credentials?|api[ _-]?keys?|access[ _-]?keys?|private[ _-]?keys?|client[ _-]?secret|bearer|login)(?![A-Za-z])/gi
// a name with a number in it that people write beside such words, and a size, a version or a standard: none is a secret
const NAME = /^(?:o?auth|openid|sha|md|jwt|hs|rs|es|ps|aes|rsa|base|utf|rfc|erc|eip|bip|https?|tls|ssl|ed|x|secp|hmac|v|ipv|ec|s|web|gpt|claude|llama|qwen|gemini|mistral|postgres(?:ql)?|redis|mysql|python|node|php|java|microsoft|office|u?int|float|iso|pkcs|fido|u)[-_.]?\d{1,5}(?:[-.]\d{1,4}){0,2}[a-z]{0,2}$|^u?int\d{1,2}array$|^(?:argon2(?:id|i|d)?|secp\d{3}[kr]1|pbkdf2|k8s|i18n|l10n|a11y|oauth2?[a-z]+)$|^v?\d{1,6}(?:\.\d{1,6}){0,3}(?:-?[a-z]{1,10})?$/i
const bare = (word) => word.replace(/^["'`(<[]+|["'`)>\].,;:!?]+$/g, '')
const odd = (word) => word.length >= 4 && /\d|[!@#$%^&*+]/.test(word) && !word.split(/[/,]/).every((w) => !w || !/\d|[!@#$%^&*+]/.test(w) || NAME.test(bare(w)))
// what is said of a password that is no password
const SAID = /(?:ed|ing|able|al)$|^(?:optional|empty|never|always|blank|unset|secret|safe|here|below|above|unique|stored|kept|sent|wrong|valid|invalid|missing|null|none|random)$/i

/** Whether what follows a word such as "password" is one: something given as its value, or a word no dictionary has. */
function given(word, after) {
  const value = after.match(/^["'`)]*\s{0,4}(=>?|:=?|：|→|(?:is|are|of)(?=\s))\s{0,4}["'`(]*(\S{4,})(.*)/is)
  if (value) {
    const [, by, said, rest] = value
    const v = bare(said)
    if (odd(v) || (v.length >= 4 && /^(?:=|:=)/.test(by))) return true
    const last = !rest.trim() || /^["'`)]*[.,;]/.test(said.slice(v.length) + rest)
    if (v.length >= 4 && PASS.test(word) && (/^[:：]/.test(by) || (by !== 'of' && last && !SAID.test(v)))) return true
    if (v.length >= 4 && /^[:：]/.test(by) && !rest.trim() && !/^login$/i.test(word)) return true
  }
  // near it, in the same sentence: letters and digits mixed
  const near = after.split(/\.(?:\s|$)/, 1)[0]
  for (const run of near.matchAll(/[^\s"'`/(=:,;)：]{6,}/g)) {
    if (run.index > 40) break
    const w = bare(run[0])
    if (w.length >= 6 && /[A-Za-z]/.test(w) && /\d/.test(w) && !NAME.test(w)) return true
  }
  return false
}

/** How mixed the characters of a word are, in bits for each. */
function mixed(word) {
  const n = new Map()
  for (const c of word) n.set(c, (n.get(c) || 0) + 1)
  let bits = 0
  for (const k of n.values()) bits -= (k / word.length) * Math.log2(k / word.length)
  return bits
}
/** Whether most of it is written as words are: five small letters or more on end. */
const worded = (word) => (word.match(/[a-z]{5,}/g) || []).join('').length * 3 >= word.length
/** A long run of letters and digits that nobody would write as a word or a name. */
function random(word) {
  if (/(?:^|[^0-9a-f])[0-9a-f]{32,}$|^[0-9a-f]{32,}/i.test(word) && /\d/.test(word)) return true
  if (word.length < 24 || (word.match(/\d/g) || []).length < 3 || !/[a-z]/.test(word) || !/[A-Z]/.test(word)) return false
  return mixed(word) >= 3.9 && !worded(word)
}
/** Forty characters as Amazon's secret keys are, which may hold slashes: a path is written in words. */
const amazon = (said) => [...said.matchAll(/(?<![A-Za-z0-9/+])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+=])/g)].some(([w]) => /\d/.test(w) && /[a-z]/.test(w) && /[A-Z]/.test(w) && mixed(w) >= 4.2 && !worded(w))

/** Whether words (or a path) hold something that looks like a secret. */
export function holdsSecret(text) {
  const said = String(text ?? '').slice(0, 4000)
  if (!said) return false
  if (KINDS.some((re) => re.test(said))) return true
  for (const run of said.matchAll(/[A-Za-z0-9+=_-]{24,}/g)) if (random(run[0])) return true
  if (amazon(said)) return true
  for (const at of said.matchAll(WORD)) if (given(at[0], said.slice(at.index + at[0].length, at.index + at[0].length + 160))) return true
  return false
}
// what a path can hold whole: its names are cut at anything but letters and digits, so only a run of those counts
const IN_PATH = /(?<![A-Za-z0-9])(?:(?:AKIA|ASIA)[0-9A-Z]{16}(?![0-9A-Z])|(?:gh[opsur]|npm|hf)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|dckr_pat_[A-Za-z0-9_-]{20,}|key-[0-9a-f]{32}(?![0-9a-f])|dapi[0-9a-f]{32}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|sk[_-](?:live|test|proj|ant)[_-][A-Za-z0-9_-]{16,}|xox[abeoprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})/
/** A path is names: only what is itself a key counts ("password-reset/token1.ts" is a file about one, a hash is a build's). */
export const pathHoldsSecret = (path) => IN_PATH.test(path) || String(path).split(/[^A-Za-z0-9]+/).some((run) => !/^[0-9a-f]+$/i.test(run) && random(run))
