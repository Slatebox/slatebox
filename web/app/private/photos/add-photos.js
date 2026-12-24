/* The script of the page behind a photo link (server/photos/links-http.mjs), inlined there with a nonce. One plain
   script, no imports. It keeps one thing in localStorage: a random visitor id, so a day's limit is a person's own. */
(function () {
  'use strict'
  var $ = function (id) { return document.getElementById(id) }
  var base = window.location.pathname.replace(/\/$/, '')
  var visitor = visitorId()
  var list = $('photos')
  var waiting = []
  var running = 0
  var counts = { done: 0, total: 0, added: 0 }

  function visitorId() {
    var name = 'slatebox-photo-visitor'
    var made = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (n) { return ('0' + n.toString(16)).slice(-2) }).join('')
    try {
      var held = localStorage.getItem(name)
      if (held && /^[a-f0-9]{32}$/.test(held)) return held
      localStorage.setItem(name, made)
    } catch (e) { /* private browsing: this visit's own id */ }
    return made
  }

  function open(file) {
    var address = URL.createObjectURL(file)
    var image = new Image()
    image.src = address
    return image.decode().then(function () { return { image: image, address: address } }, function () {
      URL.revokeObjectURL(address)
      var heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
      throw new Error(heic ? file.name + ' is a HEIC photo this browser cannot open. On an iPhone, open this link in Safari.' : file.name + ' could not be opened. Try a JPEG or PNG.')
    })
  }

  // Upright, 2560 pixels at most, written again: the file that leaves the phone has no location in it.
  function ready(image, side, quality) {
    var scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight))
    var canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    var pen = canvas.getContext('2d')
    pen.fillStyle = '#fff'
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(image, 0, 0, canvas.width, canvas.height)
    return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', quality) })
  }

  function send(blob, again) {
    return fetch(base + '/add', { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg', 'X-Photo-Visitor': visitor, 'X-Photo-From': encodeURIComponent($('from').value.trim().slice(0, 40)) } })
      .then(function (answer) {
        return answer.json().catch(function () { return {} }).then(function (body) {
          if (answer.ok) return body
          if (answer.status === 503 && again > 0) return new Promise(function (r) { setTimeout(r, 3000) }).then(function () { return send(blob, again - 1) })
          var error = new Error(body.message || 'That photo could not be sent. Try again.')
          error.stop = answer.status === 429 || answer.status === 404
          throw error
        })
      }, function () { throw new Error('You seem to be offline. Try again when you are connected.') })
  }

  function add(file) {
    return open(file).then(function (opened) {
      return ready(opened.image, 2560, 0.9)
        .then(function (blob) { return blob && blob.size > 7.5e6 ? ready(opened.image, 1600, 0.85) : blob })
        .then(function (blob) {
          if (!blob) throw new Error(file.name + ' could not be read.')
          return send(blob, 5)
        })
        .then(function (kept) { show(opened.address, file.name, kept) }, function (error) { URL.revokeObjectURL(opened.address); throw error })
    })
  }

  function show(address, name, kept) {
    counts.added += 1
    var item = document.createElement('li')
    var picture = document.createElement('img')
    picture.src = address
    picture.alt = name
    var words = document.createElement('span')
    words.textContent = 'Added'
    var back = document.createElement('button')
    back.type = 'button'
    back.textContent = 'Take back'
    back.setAttribute('aria-label', 'Take back ' + name)
    back.addEventListener('click', function () {
      back.disabled = true
      fetch(base + '/take-back', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: kept.id, key: kept.key }) })
        .then(function (answer) {
          if (answer.ok) {
            URL.revokeObjectURL(address)
            item.remove()
            say('Photo taken back.')
            $('choose').focus()
            return null
          }
          return answer.json().then(function (body) { problem(body.message) })
        })
        .catch(function () { back.disabled = false; problem('That did not work. Try again.') })
    })
    item.appendChild(picture)
    item.appendChild(words)
    item.appendChild(back)
    list.appendChild(item)
  }

  function say(words) { $('status').textContent = words || '' }
  function problem(words) {
    if (!words) { $('problem').textContent = ''; return }
    var held = $('problem').textContent
    if (held.indexOf(words) < 0) $('problem').textContent = held ? held + ' ' + words : words
  }

  function next() {
    while (running < 2 && waiting.length) {
      running += 1
      add(waiting.shift())
        .catch(function (error) {
          problem(error.message)
          // a limit reached: what is left would be refused too
          if (error.stop) { counts.total -= waiting.length; waiting = [] }
        })
        .then(function () {
          running -= 1
          counts.done += 1
          next()
        })
    }
    if (running) say('Adding ' + Math.min(counts.done + 1, counts.total) + ' of ' + counts.total + (counts.total === 1 ? ' photo…' : ' photos…'))
    else if (counts.total) {
      say(counts.added ? (counts.added === 1 ? 'Your photo is in. Thank you!' : 'All ' + counts.added + ' photos are in. Thank you!') : '')
      counts = { done: 0, total: 0, added: 0 }
      $('choose').textContent = 'Add more photos'
    }
  }

  $('choose').addEventListener('click', function () { $('files').click() })
  $('files').addEventListener('change', function () {
    var chosen = Array.prototype.slice.call($('files').files)
    $('files').value = ''
    problem('')
    var photos = chosen.filter(function (file) { return /^image\/(?!svg)/.test(file.type) || /\.(jpe?g|png|webp|gif|hei[cf])$/i.test(file.name) })
    if (photos.length < chosen.length) problem('Only photos can be added here.')
    counts.total += photos.length
    waiting = waiting.concat(photos)
    next()
  })
  $('report-open').addEventListener('click', function () {
    var form = $('report')
    form.hidden = !form.hidden
    $('report-open').setAttribute('aria-expanded', String(!form.hidden))
    if (!form.hidden) $('reason').focus()
  })
  $('report').addEventListener('submit', function (event) {
    event.preventDefault()
    fetch(base + '/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitor: visitor, reason: $('reason').value }) })
      .then(function (answer) {
        if (!answer.ok) throw new Error()
        $('report').hidden = true
        $('report-open').disabled = true
        $('report-open').textContent = 'Reported. Thank you.'
      })
      .catch(function () { problem('The report was not sent. Try again.') })
  })
})()
