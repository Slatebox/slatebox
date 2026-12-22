// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// An error as plain data, for the pipe between the app and a reader's process: what the recipes and the runner look at
// (its name, status, code, whether it is said to people), never what else it carries.
const KEPT = ['name', 'status', 'code', 'retryable', 'kind', 'forPeople', 'action', 'vendor', 'error', 'reason']
const plain = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value)

export function plainError(error, { stack = false } = {}) {
  const out = { message: String(error?.message ?? error).slice(0, 1000) }
  for (const key of KEPT) if (error?.[key] !== undefined && plain(error[key])) out[key] = typeof error[key] === 'string' ? error[key].slice(0, 1000) : error[key]
  if (stack && error?.stack) out.stack = String(error.stack).split('\n').slice(0, 6).join('\n').slice(0, 1500)
  return out
}

export function errorOf({ message, stack, ...rest }) {
  const error = Object.assign(new Error(message), rest)
  if (stack) error.stack = stack
  return error
}
