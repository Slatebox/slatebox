// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One line of the after-action report's action items as Compliance evidence takes them (TrainingEvidence.jsx):
// "Set up offline backups - Cy - 2027-01-15" is the action, its owner and its due date. The owner and the date are
// optional; a " - " inside the action stays in it.
const DATE = /^\d{4}-\d{2}-\d{2}$/

export function actionItem(line) {
  const parts = String(line || '').split(/\s+-\s+/)
  const last = parts.at(-1)
  const dueAt = parts.length > 1 && DATE.test(last) && !Number.isNaN(Date.parse(last)) ? parts.pop() : null
  const owner = parts.length > 1 ? parts.pop() : ''
  return { text: parts.join(' - ').trim(), owner: owner.trim(), ...(dueAt && { dueAt }) }
}
