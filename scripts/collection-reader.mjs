// Reads the server's source for the collections it keeps: every name it gives one, every place that works a name out at run
// time, and every write that stores a person's id. Used by scripts/account-data.test.mjs. It reads text, so it asks for
// more than it can prove: a collection stored under a name of its own before it is written, or a row built in another
// module, is not followed (writesOfPeople).
import { dirname, normalize } from 'node:path/posix'

const NEW = String.raw`new\s+(?:Mongo|Meteor)\.Collection`
// A file's own short name for "the collection of this name": const raw = (name) => ....collection(name)
const SHORT = /\b(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(?\s*(\w+)\s*\)?\s*=>\s*[^\n]*?(?:\bcollection|new\s+(?:Mongo|Meteor)\.Collection)\(\s*\2\s*\)/g
// Not a name: a function that opens a collection it is given, const raw = (c) => c.rawCollection()
const OPENS = /\b(?:const|let|var)\s+(\w+)\s*=\s*\(?\s*(\w+)\s*\)?\s*=>\s*\2\.rawCollection\(\)/g
// Calls only a database collection answers: whatever the function before it is called, what it was given is a name.
const DRIVER = String.raw`(?:insertOne|insertMany|insertAsync|updateOne|updateMany|updateAsync|upsertAsync|replaceOne|deleteOne|deleteMany|removeAsync|findOneAsync|findOneAndUpdate|findOneAndDelete|findOneAndReplace|countDocuments|createIndex|createIndexes|bulkWrite|rawCollection)`
// ... in which the name is whatever it is called with, so the calls are read and this is not
const PASSES_ON = (line, given) => new RegExp(`[=:]\\s*(?:async\\s*)?\\(?\\s*${given}\\s*\\)?\\s*=>\\s*[^\\n]*$`).test(line)
const withoutComments = (text) => text.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '').replace(/([^:'"`\\])\/\/ .*$/gm, '$1')
const plain = (text) => text.replace(/\s+/g, ' ').trim()

/**
 * files: [[path, text]] → { names: Map(name → the first place it is named), places: Map(path → [each place whose name is
 * worked out: its line, up to the name]) }. Read as names: new Mongo.Collection('x'), db.collection('x'), collection('x')
 * in a module that was handed the function, a file's own short name for it (raw('x')), and any call a driver method follows.
 */
export function collectionsIn(files) {
  const names = new Map()
  const places = new Map()
  for (const [path, source] of files) {
    const text = withoutComments(source)
    const shorts = [...text.matchAll(SHORT)].map((m) => m[1]).filter((name) => name !== 'collection')
    const seen = new Set()
    const take = (m, start, given) => {
      const at = m.index + m[0].indexOf(given, start)
      if (seen.has(at)) return
      seen.add(at)
      const literal = /^(['"`])([\w.]+)\1/.exec(given)
      if (literal) { if (!names.has(literal[2])) names.set(literal[2], path) }
      else if (given && !/^(?:null|undefined)\b/.test(given)) {
        const line = text.slice(text.lastIndexOf('\n', m.index - 1) + 1, m.index)
        if (!/^\w+$/.test(given) || !PASSES_ON(line, given)) places.set(path, [...(places.get(path) || []), plain(line + text.slice(m.index, at + given.length))])
      }
    }
    for (const m of text.matchAll(new RegExp(`(?:${NEW}|(?<![\\w$])(?:${['collection', ...shorts].join('|')}))\\(\\s*([^)\\n]{0,80})`, 'g'))) take(m, m[0].indexOf('('), m[1])
    const opens = new Set([...text.matchAll(OPENS)].map((m) => m[1]))
    for (const m of text.matchAll(new RegExp(`(?<![\\w$])([\\w$]+)\\(\\s*([^()\\n]{1,80}?)\\s*\\)\\??\\.${DRIVER}\\(`, 'g'))) if (!opens.has(m[1])) take(m, m[0].indexOf('('), m[2])
  }
  return { names, places }
}

/** The names written in a constant: { key: 'name', ... } or 'name'. null: no such constant, or not all of it is literal. */
export function namesIn(source, constant) {
  const body = new RegExp(`\\b${constant} = (?:Object\\.freeze\\()?(\\{[^}]*\\}|'\\w+')`).exec(withoutComments(source))?.[1]
  return body && /^(?:'\w+'|\{\s*(?:\w+:\s*'\w+'\s*,?\s*)*\})$/.test(body) ? [...body.matchAll(/'(\w+)'/g)].map((m) => m[1]) : null
}

// A person's id by the names this code gives it.
const PERSON_KEYS = 'userId|ownerId|authorId|createdBy|createdByUserId|guestId|teacherId|teacherUserId|hostUserId|personId|memberId|installedBy|assignedBy|owningUserId|updatedBy'
export const PERSON = new RegExp(`(?:^|\\.)(?:${PERSON_KEYS})$`)
const PERSON_IN = new RegExp(`(?:^|[\\s{,'".])(${PERSON_KEYS})['"]?\\s*(?=[:,}])`)
const WRITE = String.raw`(?:\.rawCollection\(\))?\??\.(?:insert\w*|upsert\w*|update\w*|replaceOne|findOneAndUpdate|findOneAndReplace|bulkWrite)\(`
const NAMED = String.raw`(?:[\w$]+\(\)\.|[\w$]+\.)*(?:collection|raw)`

function group(text, from) {
  let depth = 0
  for (let i = from; i < Math.min(text.length, from + 6000); i += 1) {
    if ('([{'.includes(text[i])) depth += 1
    else if (')]}'.includes(text[i]) && (depth -= 1) === 0) return text.slice(from, i + 1)
  }
  return text.slice(from, from + 6000)
}

/**
 * The writes to these collections whose row or change names a person: [{ name, key, path }]. A collection is followed by the
 * variable it is declared as, in every file that uses it; by collection('x').insertOne(...); and into the modules a file
 * hands it to ({ rows: Diaries.rawCollection() } → rows.insertOne(...)). A row is read where it is written, or from the
 * const it was put in just before.
 */
export function writesOfPeople(files, wanted) {
  const texts = new Map(files.map(([path, source]) => [path, withoutComments(source)]))
  const found = new Map()
  const declaredIn = (text) => new Map([...text.matchAll(/(?:const|let)\s+(\w+)\s*=\s*new\s+(?:Mongo|Meteor)\.Collection\(\s*['"`](\w+)/g)].map((m) => [m[1], m[2]]))
  const declared = new Map([...texts.values()].flatMap((text) => [...declaredIn(text)]).filter(([, name]) => wanted.has(name)))
  const scan = (path, text, called, name) => {
    for (const m of text.matchAll(new RegExp(`(?<![\\w$.])${called}${WRITE}`, 'g'))) {
      const given = group(text, m.index + m[0].length - 1)
      let key = PERSON_IN.exec(given)?.[1]
      const variable = /^\(\s*(?:\{[^{}]*\}\s*,\s*)?(\w+)\s*[,)]/.exec(given)?.[1]
      const at = !key && variable ? text.lastIndexOf(`const ${variable} = {`, m.index) : -1
      if (at >= 0) key = PERSON_IN.exec(group(text, text.indexOf('{', at)))?.[1]
      if (key) found.set(`${name} ${key} ${path}`, { name, key, path })
    }
  }
  for (const [path, text] of texts) {
    // a variable this file declares itself is that collection, whatever another file calls by the same word
    const own = declaredIn(text)
    const here = new Map([...declared].filter(([variable, name]) => text.includes(variable) && (own.get(variable) ?? name) === name))
    for (const m of text.matchAll(new RegExp(`(?:const|let)\\s+(\\w+)\\s*=\\s*${NAMED}\\(\\s*['"\`](\\w+)['"\`]\\s*\\)`, 'g'))) if (wanted.has(m[2])) here.set(m[1], m[2])
    for (const [variable, name] of here) scan(path, text, variable, name)
    for (const m of new Set([...text.matchAll(new RegExp(`${NAMED}\\(\\s*['"\`](\\w+)['"\`]\\s*\\)`, 'g'))].map((one) => one[1]))) if (wanted.has(m)) scan(path, text, `${NAMED}\\(\\s*['"\`]${m}['"\`]\\s*\\)`, m)
    // handed on, under a name of its own
    const handed = new Map()
    for (const m of text.matchAll(new RegExp(`(\\w+):\\s*(?:raw\\((\\w+)\\)|(\\w+)(?:\\.rawCollection\\(\\))?\\s*(?=[,}\\n])|${NAMED}\\(\\s*['"\`](\\w+)['"\`]\\s*\\))`, 'g'))) {
      const name = m[4] && wanted.has(m[4]) ? m[4] : here.get(m[2] || m[3])
      if (name) handed.set(m[1], name)
    }
    for (const m of text.matchAll(/[{,]\s*(\w+)\s*(?=[,}])/g)) if (here.has(m[1])) handed.set(m[1], here.get(m[1]))
    if (!handed.size) continue
    for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const to = m[1].startsWith('/') ? `web/app${m[1]}` : m[1].startsWith('.') ? normalize(`${dirname(path)}/${m[1]}`) : null
      const file = to && [to, `${to}.js`, `${to}.mjs`].find((one) => texts.has(one))
      if (file) for (const [key, name] of handed) scan(file, texts.get(file), `(?:[\\w$]+\\.)?${key}`, name)
    }
  }
  return [...found.values()]
}
