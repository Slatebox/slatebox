// The image → base64 cache behind utils.js getBase64 (100 MB, 1000 entries, an hour from last use).
// lru-cache 11 has no default export: the class is the named LRUCache (Dependabot #111). Under
// Meteor, `import LRU from 'lru-cache'` becomes the whole module object, so `new LRU()` would throw
// at server start. Kept apart from utils.js so node can load it in scripts/base64-cache.test.mjs.
import { LRUCache } from 'lru-cache'

export const BASE64_CACHE_OPTIONS = {
  maxSize: 100 * 1024 * 1024, // bytes
  max: 1000,
  // A base64 string's bytes plus its key's.
  sizeCalculation: (value, key) => Buffer.byteLength(value, 'utf8') + Buffer.byteLength(key, 'utf8'),
  ttl: 1000 * 60 * 60,
  updateAgeOnGet: true,
}

export function makeBase64Cache(options = {}) {
  return new LRUCache({ ...BASE64_CACHE_OPTIONS, ...options })
}

export const base64Cache = makeBase64Cache()
