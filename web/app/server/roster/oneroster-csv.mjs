// A OneRoster CSV zip (1.1 or 1.2, bulk or delta), the export every student information system
// can make, read into the canonical roster. Pure: bytes in, roster out.
//
// Only these files are opened: manifest.csv, orgs.csv, academicSessions.csv, courses.csv,
// classes.csv, users.csv, enrollments.csv (and roles.csv in 1.2, for each person's role).
// demographics.csv, userProfiles.csv and every other file are never unpacked, even when the zip
// holds them. The zip reader is bounded (diagram-import/zip.mjs).
import { readZip, ZipError } from '../diagram-import/zip.mjs'
import { canonicalFromOneRoster } from './oneroster.mjs'
import { ROSTER_LIMITS, RosterError } from './model.mjs'

export const CSV_FILES = Object.freeze(['manifest.csv', 'orgs.csv', 'academicSessions.csv', 'courses.csv', 'classes.csv', 'users.csv', 'enrollments.csv', 'roles.csv'])
const ZIP_LIMITS = Object.freeze({ entries: 200, totalBytes: ROSTER_LIMITS.csvBytes, entryBytes: ROSTER_LIMITS.csvBytes, ratio: 400 })

/** RFC 4180 CSV → rows of strings (quoted fields, doubled quotes, CRLF or LF, a BOM). A text that ends inside a quoted field was cut off: refused. */
export function parseCsv(text) {
  const source = String(text).replace(/^﻿/, '')
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i]
    if (quoted) {
      if (c === '"') {
        if (source[i + 1] === '"') {
          field += '"'
          i += 1
        } else quoted = false
      } else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i += 1
      row.push(field)
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (quoted) throw badFile('A file in the zip is cut off. Export it again.')
  if (field !== '' || row.length) {
    row.push(field)
    if (row.length > 1 || row[0] !== '') rows.push(row)
  }
  return rows
}

/** CSV text → objects keyed by the header row. */
export function csvRecords(text) {
  const [header, ...rows] = parseCsv(text)
  if (!header) return []
  const keys = header.map((key) => key.trim())
  return rows.map((cells) => Object.fromEntries(keys.map((key, i) => [key, (cells[i] ?? '').trim()])))
}

const badFile = (message) => new RosterError(400, 'roster_file', message)

/** Whether a CSV's last line stops part way: no line break after it, and fewer fields than the header. */
function cutShort(text) {
  if (/[\r\n]/.test(text.slice(text.trimEnd().length))) return false
  const rows = parseCsv(text)
  return rows.length > 1 && rows.at(-1).length < rows[0].length
}

/**
 * A OneRoster CSV zip → the canonical roster.
 * → { roster, version, mode, files: [names read] }
 */
export function readOneRosterZip(bytes) {
  let entries
  try {
    entries = readZip(bytes, ZIP_LIMITS)
  } catch (error) {
    if (error instanceof ZipError) throw badFile(`This is not a OneRoster zip: ${error.message}`)
    throw error
  }
  // files may sit in a folder inside the zip; the name is what counts
  const byName = new Map()
  for (const [path, open] of entries) {
    const name = path.split('/').pop()
    if (CSV_FILES.includes(name) && !byName.has(name)) byName.set(name, open)
  }
  if (!byName.has('users.csv') || !byName.has('classes.csv') || !byName.has('enrollments.csv'))
    throw badFile('The zip needs users.csv, classes.csv and enrollments.csv (a OneRoster export from your student information system).')
  const read = (name) => (byName.has(name) ? csvRecords(byName.get(name)().toString('utf8')) : [])
  const manifest = Object.fromEntries(read('manifest.csv').map((row) => [row.propertyName, row.value]))
  const version = String(manifest['oneroster.version'] || '').startsWith('1.2') || byName.has('roles.csv') ? '1.2' : '1.1'
  // a delta file holds only changes: its absences mean nothing
  const modes = ['file.users', 'file.classes', 'file.enrollments'].map((key) => String(manifest[key] || '').toLowerCase())
  const mode = modes.includes('delta') ? 'delta' : 'bulk'
  const users = read('users.csv')
  if (version === '1.2') {
    // 1.2 keeps each person's roles in roles.csv
    const roles = new Map()
    for (const row of read('roles.csv')) {
      if (!roles.has(row.userSourcedId)) roles.set(row.userSourcedId, [])
      roles.get(row.userSourcedId).push({ roleType: row.roleType, role: row.role, org: row.orgSourcedId })
    }
    for (const user of users) if (roles.has(user.sourcedId)) user.roles = roles.get(user.sourcedId)
  }
  const raw = {
    orgs: read('orgs.csv'),
    academicSessions: read('academicSessions.csv'),
    courses: read('courses.csv'),
    classes: read('classes.csv'),
    users,
    enrollments: read('enrollments.csv'),
  }
  // a list the manifest says is here and is not, or a last line cut short: the export did not come whole
  const LISTS = { orgs: 'orgs.csv', academicSessions: 'academicSessions.csv', courses: 'courses.csv', classes: 'classes.csv', users: 'users.csv', enrollments: 'enrollments.csv', roles: 'roles.csv' }
  const skipped = Object.entries(LISTS).filter(([key, name]) => (byName.has(name) ? cutShort(byName.get(name)().toString('utf8')) : ['bulk', 'delta'].includes(String(manifest[`file.${key}`] || '').toLowerCase()))).length
  const total = Object.values(raw).reduce((n, rows) => n + rows.length, 0)
  if (total > ROSTER_LIMITS.recordsPerRun) throw badFile(`The roster holds more than ${ROSTER_LIMITS.recordsPerRun} records. Upload one school at a time.`)
  return { roster: { ...canonicalFromOneRoster(raw, { source: 'csv', version, mode }), skipped }, version, mode, files: [...byName.keys()].sort() }
}
