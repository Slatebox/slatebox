// Attributes that keep browsers and password managers from autofilling a saved sign-in into a field that
// is not a sign-in (2026-12-06: on PROD, Chrome filled the owner's Slatebox password into Hetzner's
// "Read-only API token" box and the owner's email into the Repositories box). `autocomplete="off"` is
// ignored on password-type fields, so every field that takes a third-party secret (cloud keys, model
// keys, compliance keys, client and signing secrets, passphrases, link passwords) spreads
// secretInputAttrs into its <input> (MUI: slotProps.htmlInput, which wins over TextField's own
// autoComplete), and the plain fields beside them spread plainInputAttrs. scripts/secret-autofill.test.mjs
// checks every password-type field in the app uses one of these, or is a real Slatebox sign-in field.
// Browser-safe, no imports.

// 1Password, LastPass, Bitwarden and Dashlane each read their own "leave this alone" marker
export const PASSWORD_MANAGER_IGNORE = Object.freeze({
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
})

// Words a browser's sign-in heuristics key on: never part of a secret field's name
const CREDENTIAL_WORDS = /pass(word|wd)?|pwd|e-?mail|user(name)?|login|log-in|sign-?in|current/gi

/** A field name the browser cannot mistake for a sign-in: "hetzner token" → "sbx-hetzner-token". */
export function fieldName(name, prefix = 'sbx') {
  const slug = `${name ?? ''}`.replace(CREDENTIAL_WORDS, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return `${prefix}-${slug || 'field'}`
}

/**
 * For an <input> that takes a secret which is not this person's Slatebox sign-in.
 * kind 'new-password' (the default) tells the browser never to fill a saved password here;
 * 'one-time-code' fits a short code that is typed once.
 */
export function secretInputAttrs(name, { kind = 'new-password' } = {}) {
  return {
    name: fieldName(name, 'sbx-secret'),
    autoComplete: kind === 'one-time-code' ? 'one-time-code' : 'new-password',
    spellCheck: false,
    autoCapitalize: 'off',
    autoCorrect: 'off',
    ...PASSWORD_MANAGER_IGNORE,
  }
}

/** For a plain field beside a secret one (a repository picker, a client id) that must not get an email. */
export function plainInputAttrs(name) {
  return {
    name: fieldName(name, 'sbx-field'),
    autoComplete: 'off',
    ...PASSWORD_MANAGER_IGNORE,
  }
}
