// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Dockerfiles (Dockerfile, *.Dockerfile, Dockerfile.*, Containerfile): what an image is built from and
// how it starts, as names only. Each stage's base image (FROM, with build arguments left as ${NAME}),
// the ports it exposes, and the command it runs (the program and any file paths it names; never
// arguments that could carry a value).

export const match = (path) => /(?:^|\/)(?:Dockerfile(?:\.[\w.-]+)?|[\w.-]+\.Dockerfile|Containerfile)$/.test(path)

// one instruction per logical line (a trailing backslash continues it)
const instructions = (text) => text.replace(/\\\r?\n/g, ' ').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))

/** The words of a CMD or ENTRYPOINT: its JSON array, else its shell words. */
function words(rest) {
  const trimmed = rest.trim()
  if (trimmed.startsWith('[')) {
    try {
      const list = JSON.parse(trimmed)
      if (Array.isArray(list)) return list.map(String)
    } catch {
      // not JSON: shell form
    }
  }
  return trimmed.split(/\s+/)
}
// the program (its file name) and the file paths it names (main.js, /opt/x/bin/init): never flags or values
const command = (list) => {
  const kept = []
  for (const w of list) {
    if (!kept.length) kept.push(w.split('/').pop())
    else if (/^[\w./-]+\.(?:[cm]?js|ts|py|rb|go|sh|jar)$/.test(w) || /^\/[\w./-]+$/.test(w)) kept.push(w)
  }
  return kept.slice(0, 4)
}

export function extract(path, text) {
  const stages = []
  const expose = new Set()
  let cmd = null
  let entrypoint = null
  for (const line of instructions(text)) {
    const m = line.match(/^(\w+)\s+(?=\S)(.*)$/)
    if (!m) continue
    const [, op, rest] = [m[0], m[1].toUpperCase(), m[2]]
    if (op === 'FROM') {
      const parts = rest.replace(/--platform=\S+(\s+|$)/i, (found, gap) => (gap ? '' : found)).split(/\s+/)
      const image = parts[0]
      const as = /^as$/i.test(parts[1] || '') ? parts[2] : null
      stages.push({ image, ...(as && { name: as }) })
    } else if (op === 'EXPOSE') {
      for (const p of rest.split(/\s+/)) if (/^\d+(\/\w+)?$/.test(p)) expose.add(Number.parseInt(p, 10))
    } else if (op === 'CMD') cmd = command(words(rest))
    else if (op === 'ENTRYPOINT') entrypoint = command(words(rest))
  }
  if (!stages.length) return {}
  return { dockerfile: { file: path, stages, expose: [...expose].sort((a, b) => a - b), ...(cmd && { cmd }), ...(entrypoint && { entrypoint }) } }
}
