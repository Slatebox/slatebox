// The activity log as a file: CSV for a spreadsheet, JSON for a script or a SIEM. Streams, so an
// export of up to 100,000 entries never sits in memory whole. Pure: rows in, text out.
import { csvOf } from '../../imports/api/common/csv.mjs'
import { describeEntry } from './events.mjs'

export const CSV_COLUMNS = Object.freeze([
  'seq', 'time', 'action', 'summary', 'actor', 'actorKind', 'actorId', 'tokenId', 'targetType', 'targetId', 'targetName',
  'slate', 'via', 'addressHash', 'details', 'entryHash', 'chain',
])

export function csvRow(event) {
  return csvOf([[
    event.seq,
    event.at instanceof Date ? event.at.toISOString() : event.at,
    event.action,
    `${event.actor?.label || ''} ${describeEntry(event)}`.trim(),
    event.actor?.label,
    event.actor?.kind,
    event.actor?.userId,
    event.actor?.tokenId,
    event.target?.type,
    event.target?.id,
    event.target?.name,
    event.slateId,
    event.via,
    event.ipHash,
    event.details ? JSON.stringify(event.details) : '',
    event.entryHash,
    event.chain,
  ]])
}

// The JSON form of one entry: what the API answers (audit.list) and the JSON export holds.
export function publicEvent(event) {
  const out = {
    seq: event.seq,
    at: event.at instanceof Date ? event.at.toISOString() : event.at,
    action: event.action,
    summary: describeEntry(event),
    actor: event.actor,
    via: event.via,
  }
  if (event.target) out.target = event.target
  if (event.slateId) out.slateId = event.slateId
  if (event.ipHash) out.addressHash = event.ipHash
  if (event.details) out.details = event.details
  if (event.expiresAt) out.expiresAt = event.expiresAt instanceof Date ? event.expiresAt.toISOString() : event.expiresAt
  out.entryHash = event.entryHash
  if (event.chain) out.chain = event.chain
  return out
}

/**
 * Writes rows (an async iterable) to write(text) as CSV or JSON. → the number of rows written.
 * JSON is one array, written an entry at a time.
 */
export async function writeExport(rows, format, write) {
  let count = 0
  if (format === 'csv') {
    await write(csvOf([CSV_COLUMNS]))
    for await (const row of rows) {
      await write(csvRow(row))
      count += 1
    }
    return count
  }
  await write('[')
  for await (const row of rows) {
    await write(`${count ? ',' : ''}\n${JSON.stringify(publicEvent(row))}`)
    count += 1
  }
  await write(count ? '\n]\n' : ']\n')
  return count
}
