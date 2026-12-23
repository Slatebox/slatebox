// A page that watches one record by its id is not handed the other records of the collection.
//
// Meteor (mongo 2.6.1) opens one change stream per collection and gives every change to every watcher of it. Each watcher
// then walks the whole record and queues a task, and only that task finds out that the record is not the one it watches.
// Most of our watchers name one id (a page's own account, its open slate), so one save of a slate was walked once for
// every open page on the server, whoever's slate it was.
//
// Here a watcher whose question names one id looks at the changed record's id first. For any other record it only notes
// the time of the change, as Meteor's own first step does: a save waits for the stream to reach its time before it is
// answered. A record's _id never changes, so another record can't become the watched one, whatever else the question asks.
// Everything else goes to Meteor's own function: the record itself, ids that are not strings, questions without one id,
// and what a watcher reads when it starts or starts again. A watcher that polls never joins a stream and is not touched.
//
// The names used are Meteor's private ones. Where they are not as expected nothing is changed, and `say` is told.
// UPSTREAM is what this relies on; scripts/own-record-watch.test.mjs fails when a Meteor update changes any of it, so
// this file is read again, and removed once Meteor looks at the id first. Pure.

export const UPSTREAM = Object.freeze({
  mongo: '2.6.1',
  // sha256 of each function's own text in mongo/os/changestream_observe_driver.js and shared_change_stream.js
  texts: Object.freeze({
    onChange: '7d5135a535081097f00bd3866b9ab7336b5662e102af2d6b1b935fcf86427f97',
    handleChange: 'fe604082fb2e7f87b07068a022a6408bc14559d816288325b5df04badc4b11fe',
    setTime: '561edaacfc6d9f00ee7f5832ff01830309f5db7153f027df14e5ff19df11ca84',
    addDriver: 'e85ccd69a44ad7482f883c9123d5cf6ae68605907547cb48bfaf6470c9e5ea34',
  }),
})

const isFunction = value => typeof value === 'function'

/** The one id a watcher's question names, or null. */
export function watchedId(driver) {
  const id = driver?._cursorDescription?.selector?._id
  return typeof id === 'string' ? id : null
}

/** The first of Meteor's private names on a watcher that is not as expected, or null. */
function missingOn(driver) {
  if (!driver?._cursorDescription || !('selector' in driver._cursorDescription)) return '_cursorDescription.selector'
  if (!isFunction(driver._onChange)) return '_onChange'
  if (!isFunction(driver._setLastProcessedOperationTime)) return '_setLastProcessedOperationTime'
  return typeof driver._stopped === 'boolean' ? null : '_stopped'
}

/** `driver` (Meteor's ChangeStreamObserveDriver), when it watches one id, looks at a changed record's id first. */
export function onlyOwnRecord(driver) {
  const id = watchedId(driver)
  if (id === null) return false
  const everyChange = driver._onChange
  // eslint-disable-next-line no-param-reassign
  driver._onChange = function onChange(change) {
    const changed = change?.documentKey?._id
    if (typeof changed !== 'string' || changed === id) return everyChange.call(this, change)
    if (!this._stopped && change.clusterTime) this._setLastProcessedOperationTime(change.clusterTime)
    return undefined
  }
  return true
}

/**
 * connection: Meteor's MongoConnection. Every watcher that joins one of its shared streams from now on, whatever the
 * collection, goes through onlyOwnRecord. Returns whether it is in place.
 */
export function watchOwnRecords(connection, { say = () => {} } = {}) {
  let said = false
  const leave = (name) => {
    if (!said) say(`Meteor's ${name} is not as expected: every watcher is handed every change, as Meteor does by itself`)
    said = true
    return false
  }
  if (!isFunction(connection?._acquireSharedChangeStream)) return leave('_acquireSharedChangeStream')
  const acquire = connection._acquireSharedChangeStream
  const seen = new WeakSet()
  // eslint-disable-next-line no-param-reassign
  connection._acquireSharedChangeStream = function acquireSharedChangeStream(...args) {
    const stream = acquire.apply(this, args)
    if (!stream || seen.has(stream)) return stream
    seen.add(stream)
    if (!isFunction(stream.addDriver)) { leave('addDriver'); return stream }
    const join = stream.addDriver
    stream.addDriver = function addDriver(driver, ...rest) {
      const missing = missingOn(driver)
      if (missing) leave(missing)
      else onlyOwnRecord(driver)
      return join.call(this, driver, ...rest)
    }
    return stream
  }
  return true
}
