// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The address of a public GitHub repository, as a person types or pastes it, checked before anything reads it. The two
// names this answers are the only words of a visitor's that ever reach a request to GitHub, so they are held to GitHub's
// own rules here: no slash, no dot-only name, no encoded or control character. Pure, browser-safe.

// GitHub: letters, digits and single hyphens, 39 at most, never at an end.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
// GitHub: letters, digits, '.', '_' and '-', 100 at most; "." and ".." are not names, and ".git"/".wiki" are its own.
const NAME = /^[A-Za-z0-9._-]{1,100}$/
const HOSTS = new Set(['github.com', 'www.github.com'])

/** Two names as a repository, or null: { owner, name, repo: 'owner/name' }. Keeps the case as given. */
export function repoOf(owner, name) {
  if (typeof owner !== 'string' || typeof name !== 'string') return null
  if (!OWNER.test(owner) || !NAME.test(name) || /^\.+$/.test(name) || /\.(?:git|wiki|atom)$/i.test(name)) return null
  return { owner, name, repo: `${owner}/${name}` }
}

/** What a person pasted as a repository, or null: an https address (any page of the repository), an ssh address, or "owner/name". */
export function parseRepo(input) {
  if (typeof input !== 'string') return null
  const text = input.trim()
  if (!text || text.length > 500) return null
  const tidy = (name) => name.replace(/\.git$/i, '')
  const ssh = text.match(/^(?:ssh:\/\/)?git@github\.com[:/]([^/\s]+)\/([^/\s]+?)\/?$/i)
  if (ssh) return repoOf(ssh[1], tidy(ssh[2]))
  if (/^[^/\s:]+\/[^/\s:]+\/?$/.test(text) && !HOSTS.has(text.split('/')[0].toLowerCase())) {
    const [owner, name] = text.split('/')
    return repoOf(owner, tidy(name))
  }
  let url
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (!HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password || url.port) return null
  // the path as written: an encoded slash or dot is no name of GitHub's, so it is refused and never decoded
  const [owner, name] = url.pathname.split('/').filter(Boolean)
  return owner && name ? repoOf(owner, tidy(name)) : null
}

/** One key per repository: GitHub's names do not tell cases apart. */
export const repoKey = (repo) => String(repo).toLowerCase()

/** The map's own address on this server. */
export const mapPath = (repo) => `/map/${repo}`

/** A file of the repository at a commit, at a line when one is known (GitHub's own page). */
export function sourceUrl(repo, sha, path, line = null) {
  const at = String(path || '').split('/').map(encodeURIComponent).join('/')
  return `https://github.com/${repo}/blob/${sha}/${at}${line ? `#L${line}` : ''}`
}
/** A folder of the repository at a commit. */
export function folderUrl(repo, sha, dir) {
  return `https://github.com/${repo}/tree/${sha}${dir ? `/${String(dir).split('/').map(encodeURIComponent).join('/')}` : ''}`
}
