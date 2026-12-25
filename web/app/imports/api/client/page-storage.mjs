// A browser can refuse a page its session storage, its local storage, or both: all cookies blocked, some private windows
// and in-app browsers, a frame on another site. Reading window.localStorage itself throws then, and one such read while a
// page opens ended it ("This page stopped working", 2026-12-24). So before the app starts, a storage that is refused gets
// a stand-in under its own name, which keeps things only for as long as the page is open: every module, package and library
// reads and writes as usual, and nothing has to ask first. A storage that works is left alone, a full one too: what it
// holds can still be read, and a write to it is in a try where it is made.
//
// No Meteor, no React, no imports: client/boot.js runs it before the app's modules (scripts/page-storage.test.mjs).

/** A Storage that lives as long as the page. */
export function pageStorage() {
  const kept = new Map()
  return {
    get length() { return kept.size },
    key: (index) => [...kept.keys()][index] ?? null,
    getItem: (key) => kept.get(String(key)) ?? null,
    setItem: (key, value) => { kept.set(String(key), String(value)) },
    removeItem: (key) => { kept.delete(String(key)) },
    clear: () => { kept.clear() },
  }
}

/** Puts a stand-in where `win` refuses one of its storages. Returns the names it stood in for. */
export function standInForStorage(win) {
  return ['localStorage', 'sessionStorage'].filter((name) => {
    // (an app with web storage turned off answers null instead of throwing)
    try { if (win[name]) return false } catch { /* refused */ }
    try {
      Object.defineProperty(win, name, { value: pageStorage(), configurable: true, enumerable: true, writable: false })
      return true
    } catch { return false }
  })
}
