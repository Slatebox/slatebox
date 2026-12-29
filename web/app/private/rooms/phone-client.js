// Join by phone: the phone page's DOM side (MIT). Inlined after phone-logic.mjs, in one function, as the page's one
// nonce script (server/rooms/phone-page.mjs). Plain DOM: real buttons and form controls, one polite live region for
// status changes, focus on each new screen's heading. It talks only to this server's /j/api, and keeps one thing:
// the seat (readSeat/saveSeat), removed when it runs out, the room ends or the person leaves.
//
// In the Slatebox app (a WebView with window.ReactNativeWebView) the page also tells the app which room it is in
// and when a question opens, results come in or the room ends (appMessage). The seat token never leaves the page.

var API = '/j/api'
var LOGIN_TOKEN_KEY = 'Meteor.loginToken'
var store = (function () {
  try {
    return window.localStorage
  } catch (e) {
    return null
  }
})()

var byId = function (id) {
  return document.getElementById(id)
}
var joinScreen = byId('join-screen')
var joinForm = byId('join-form')
var codeInput = byId('code')
var joinButton = byId('join-button')
var joinError = byId('join-error')
var roomScreen = byId('room-screen')
var liveRegion = byId('live')

var state = {
  code: null,
  k: null,
  roomId: null,
  token: null,
  exp: 0,
  room: {},
  nickname: null,
  view: null,
  answers: {},
  editing: false,
  tab: 'answer',
  sort: 'top',
  mine: [],
  upvoted: {},
  lastReaction: 0,
  screenKey: '',
  modelJson: '',
  questionsJson: '',
  stopped: true,
  failures: 0,
  mode: 'sse',
  pollUntil: 0,
  ctrl: null,
  lastEventAt: 0,
  generation: 0,
}

// ── Small helpers ───────────────────────────────────────────────────────────────────────────────────────────

function h(tag, attrs, children) {
  var el = document.createElement(tag)
  if (attrs) {
    for (var name in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, name)) continue
      var value = attrs[name]
      if (value === null || value === undefined || value === false) continue
      if (name === 'text') el.textContent = value
      else if (name === 'onclick') el.addEventListener('click', value)
      else if (name === 'onsubmit') el.addEventListener('submit', value)
      else if (name === 'oninput') el.addEventListener('input', value)
      else el.setAttribute(name, value === true ? '' : String(value))
    }
  }
  ;[].concat(children || []).forEach(function (child) {
    if (child === null || child === undefined || child === false) return
    el.appendChild(typeof child === 'string' ? document.createTextNode(child) : child)
  })
  return el
}

function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild)
}

function say(text) {
  liveRegion.textContent = ''
  setTimeout(function () {
    liveRegion.textContent = text
  }, 60)
}

// A little fun after sending (feedback is fun): a pop on what was sent and a small burst of confetti, CSS only, gone
// in a moment. With reduced motion, neither: the words say it was sent.
var CONFETTI_PIECES = 14

function reducedMotion() {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  } catch (e) {
    return false
  }
}

function celebrate(target) {
  if (reducedMotion()) return false
  if (target) target.setAttribute('class', ((target.getAttribute('class') || '') + ' pop').trim())
  var old = document.getElementById('celebration')
  if (old && old.parentNode) old.parentNode.removeChild(old)
  var pieces = []
  for (var i = 0; i < CONFETTI_PIECES; i++) pieces.push(h('i', {}))
  var burst = h('div', { id: 'celebration', class: 'confetti', 'data-celebration': 'small', 'aria-hidden': 'true' }, pieces)
  document.body.appendChild(burst)
  setTimeout(function () {
    if (burst.parentNode) burst.parentNode.removeChild(burst)
  }, 1400)
  return true
}

function focusHeading(el) {
  var heading = el && el.querySelector('h1, h2')
  if (!heading) return
  heading.setAttribute('tabindex', '-1')
  heading.focus()
}

function api(method, path, body, headers) {
  var init = { method: method, headers: { Accept: 'application/json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' }
  if (state.token) init.headers.Authorization = 'Seat ' + state.token
  for (var name in headers || {}) init.headers[name] = headers[name]
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  return fetch(API + path, init).then(
    function (res) {
      if (res.status === 204 || res.status === 304) return { status: res.status, body: null }
      return res.json().then(
        function (data) {
          return { status: res.status, body: data }
        },
        function () {
          return { status: res.status, body: null }
        }
      )
    },
    function () {
      return { status: 0, body: null }
    }
  )
}

var roomPath = function (rest) {
  return '/rooms/' + encodeURIComponent(state.roomId) + rest
}

// ── Joining ─────────────────────────────────────────────────────────────────────────────────────────────────

function showJoin(message) {
  stop()
  roomScreen.hidden = true
  clear(roomScreen)
  joinScreen.hidden = false
  joinButton.disabled = false
  joinButton.textContent = 'Join'
  if (state.code) codeInput.value = formatCode(state.code)
  joinError.textContent = message || ''
  if (message) codeInput.focus()
}

function busy(on) {
  joinButton.disabled = on
  joinButton.textContent = on ? 'Joining…' : 'Join'
}

function keepSeat() {
  saveSeat(store, state.code, { roomId: state.roomId, seatToken: state.token, exp: state.exp })
}

function useRoom(info) {
  var room = info || {}
  state.room = {
    identity: room.identity || 'anonymous',
    classroom: room.classroom === true,
    qa: room.qa !== false,
    reactions: room.reactions !== false,
    freeText: room.freeText !== false,
  }
}

// ── The Slatebox app ────────────────────────────────────────────────────────────────────────────────────────

function toApp(type, fields) {
  var bridge = window.ReactNativeWebView
  if (!bridge || typeof bridge.postMessage !== 'function') return
  try {
    bridge.postMessage(appMessage(type, fields))
  } catch (e) {
    /* the app is gone */
  }
}

function join(loginToken) {
  busy(true)
  joinError.textContent = ''
  var headers = loginToken ? { 'X-Slatebox-Login-Token': loginToken } : undefined
  state.token = null
  api('POST', '/join', { code: state.code, k: state.k || undefined }, headers).then(function (res) {
    busy(false)
    if (res.status === 201 && res.body && res.body.seatToken) {
      state.roomId = res.body.roomId
      state.token = res.body.seatToken
      state.exp = res.body.exp
      state.nickname = res.body.nickname || null
      state.answers = {}
      state.mine = []
      state.upvoted = {}
      useRoom(res.body.room)
      keepSeat()
      state.k = null
      try {
        history.replaceState(null, '', '/j/' + state.code)
      } catch (e) {
        /* the address stays */
      }
      if (state.room.identity === 'nickname' && !state.room.classroom && state.nickname) return showName(res.body.view)
      return enterRoom(res.body.view)
    }
    var code = res.body && res.body.error
    if (res.status === 403 && code === 'sign_in_required') {
      var token = null
      try {
        token = store && store.getItem(LOGIN_TOKEN_KEY)
      } catch (e) {
        token = null
      }
      if (!loginToken && token && !(res.body && res.body.classroom)) return join(token)
      useRoom({ classroom: Boolean(res.body && res.body.classroom) })
      return showSignIn()
    }
    showJoin(errorText(res.status, res.body))
  })
}

function resume(seat) {
  state.roomId = seat.roomId
  state.token = seat.seatToken
  state.exp = seat.exp
  busy(true)
  api('GET', roomPath('/me')).then(function (res) {
    busy(false)
    if (res.status === 200 && res.body) {
      var me = res.body
      useRoom(me.room)
      state.nickname = (me.seat && me.seat.nickname) || null
      state.answers = {}
      if (me.answer) state.answers[me.answer.activityId] = me.answer.response
      state.mine = me.questions || []
      state.upvoted = {}
      ;(me.upvoted || []).forEach(function (id) {
        state.upvoted[id] = true
      })
      return api('GET', roomPath('/view')).then(function (viewRes) {
        enterRoom(viewRes.status === 200 ? viewRes.body : null)
      })
    }
    if (res.status === 0) return showJoin(errorText(0))
    dropSeat(store, state.code)
    state.token = null
    var code = res.body && res.body.error
    if (code === 'room_ended') return showEnded()
    if (code === 'seat_removed') return showJoin(errorText(res.status, res.body))
    // The seat ran out (a phone asleep for a long time): join again with the same code or link.
    join()
  })
}

function start(event) {
  if (event) event.preventDefault()
  var code = normalizeCode(codeInput.value)
  if (!code) {
    joinError.textContent = "That code isn't open. Check the screen and try again."
    codeInput.focus()
    return
  }
  state.code = code
  var seat = readSeat(store, code, Date.now())
  if (seat) resume(seat)
  else join()
}

function showSignIn() {
  joinScreen.hidden = true
  roomScreen.hidden = false
  clear(roomScreen)
  var section = h('section', { 'aria-labelledby': 'signin-heading' }, [h('h2', { id: 'signin-heading', text: 'Sign in to join' })])
  if (state.room.classroom) {
    section.appendChild(h('p', { text: 'Ask your teacher how to join this room.' }))
  } else {
    section.appendChild(h('p', { text: "This room asks people to sign in to Slatebox first. You'll come back here after." }))
    section.appendChild(h('a', { class: 'button', href: '/login?phone=' + encodeURIComponent(state.code), text: 'Sign in' }))
  }
  section.appendChild(h('p', {}, [h('a', { href: '/j', text: 'Use another code' })]))
  roomScreen.appendChild(section)
  focusHeading(section)
}

function showName(view) {
  joinScreen.hidden = true
  roomScreen.hidden = false
  clear(roomScreen)
  var error = h('p', { class: 'error', role: 'alert' })
  var input = h('input', { id: 'nickname', name: 'nickname', autocomplete: 'nickname', maxlength: String(NICKNAME_MAX), value: state.nickname || '', 'aria-describedby': 'nickname-help' })
  var button = h('button', { type: 'submit', class: 'primary', text: 'Continue' })
  var form = h('form', {
    novalidate: true,
    onsubmit: function (event) {
      event.preventDefault()
      var checked = checkNickname(input.value)
      if (!checked.ok) {
        error.textContent = checked.error
        input.focus()
        return
      }
      if (checked.name === state.nickname) return enterRoom(view)
      button.disabled = true
      api('POST', roomPath('/nickname'), { nickname: checked.name }).then(function (res) {
        button.disabled = false
        if (res.status === 200 && res.body) {
          state.nickname = res.body.nickname || state.nickname
          return enterRoom(view)
        }
        if (gone(res)) return
        error.textContent = errorText(res.status, res.body)
      })
    },
  }, [
    h('label', { for: 'nickname', text: 'Name' }),
    input,
    h('p', { id: 'nickname-help', class: 'hint', text: 'People in this room see this name. We picked one for you; change it if you like.' }),
    button,
    error,
  ])
  var section = h('section', { 'aria-labelledby': 'name-heading' }, [h('h2', { id: 'name-heading', text: 'Your name in this room' }), form])
  roomScreen.appendChild(section)
  focusHeading(section)
}

function showEnded() {
  stop()
  toApp('ended', { roomId: state.roomId || undefined, code: state.code || undefined })
  dropSeat(store, state.code)
  state.token = null
  joinScreen.hidden = true
  roomScreen.hidden = false
  clear(roomScreen)
  var section = h('section', { 'aria-labelledby': 'ended-heading' }, [
    h('h2', { id: 'ended-heading', text: 'This room has ended' }),
    h('p', { text: 'Thanks for joining.' }),
    h('p', {}, [h('a', { class: 'button', href: '/j', text: 'Join another room' })]),
  ])
  roomScreen.appendChild(section)
  focusHeading(section)
  say('This room has ended.')
}

// A refusal that means this seat is done. → true when handled.
function gone(res) {
  var code = res && res.body && res.body.error
  if (code === 'room_ended') {
    showEnded()
    return true
  }
  if (code === 'seat_token' || code === 'seat_removed' || code === 'room_not_found' || code === 'ROOMS_OFF') {
    dropSeat(store, state.code)
    state.token = null
    showJoin(errorText(res.status, res.body))
    return true
  }
  return false
}

// ── The room ────────────────────────────────────────────────────────────────────────────────────────────────

var parts = {}

function enterRoom(view) {
  joinScreen.hidden = true
  roomScreen.hidden = false
  clear(roomScreen)
  state.screenKey = ''
  state.modelJson = ''
  state.questionsJson = ''
  state.editing = false
  state.tab = 'answer'
  var who = state.nickname ? ' as ' + state.nickname : ''
  var bar = h('p', { class: 'bar' }, ['Joined ', h('strong', { text: formatCode(state.code) }), who])
  var showQuestions = state.room.qa
  var tabAnswer = h('button', { type: 'button', 'aria-pressed': 'true', 'aria-controls': 'panel-answer', text: 'Answer', onclick: function () { pickTab('answer') } })
  var tabQuestions = showQuestions ? h('button', { type: 'button', 'aria-pressed': 'false', 'aria-controls': 'panel-questions', text: 'Questions', onclick: function () { pickTab('questions') } }) : null
  var nav = showQuestions ? h('nav', { class: 'tabs', 'aria-label': 'Room' }, [tabAnswer, tabQuestions]) : null
  var answer = h('section', { id: 'panel-answer', class: 'panel' })
  var questions = showQuestions ? h('section', { id: 'panel-questions', class: 'panel', 'aria-labelledby': 'questions-heading', hidden: true }) : null
  var reactions = state.room.reactions ? reactionBar() : null
  parts = { bar: bar, tabAnswer: tabAnswer, tabQuestions: tabQuestions, answer: answer, questions: questions, reactions: reactions }
  ;[bar, nav, answer, questions, reactions].forEach(function (el) {
    if (el) roomScreen.appendChild(el)
  })
  if (questions) buildQuestions()
  if (view) setView(view)
  else renderAnswer()
  follow()
  toApp('room', { roomId: state.roomId, code: state.code })
}

function pickTab(tab) {
  state.tab = tab
  parts.tabAnswer.setAttribute('aria-pressed', tab === 'answer' ? 'true' : 'false')
  if (parts.tabQuestions) parts.tabQuestions.setAttribute('aria-pressed', tab === 'questions' ? 'true' : 'false')
  parts.answer.hidden = tab !== 'answer'
  if (parts.questions) parts.questions.hidden = tab !== 'questions'
  focusHeading(tab === 'answer' ? parts.answer : parts.questions)
}

function setView(view) {
  if (!view || typeof view !== 'object') return
  // Views come in order (one stream, or one long-poll at a time); rev is not monotonic across activities, so the
  // latest one received is the one shown.
  var old = state.view
  if (!old || !old.activity || !view.activity || old.activity.id !== view.activity.id) state.editing = false
  var moment = old ? appMoment(old, view) : null
  if (moment) toApp('moment', { roomId: state.roomId, moment: moment })
  state.view = view
  if (view.status === 'ended') return showEnded()
  renderAnswer()
  renderQuestionList()
}

function renderAnswer() {
  var view = state.view
  var activity = view && view.activity
  var mine = activity ? state.answers[activity.id] || null : null
  var model = screenModel({ view: view, mine: mine, editing: state.editing })
  var json = JSON.stringify(model)
  if (json === state.modelJson) return
  state.modelJson = json
  var fresh = model.key !== state.screenKey
  state.screenKey = model.key
  var panel = parts.answer
  clear(panel)
  panel.setAttribute('aria-labelledby', 'answer-heading')
  if (model.caption && model.screen !== 'wait') panel.appendChild(h('p', { class: 'caption', text: model.caption }))
  panel.appendChild(h('h2', { id: 'answer-heading', text: model.heading }))
  if (model.screen === 'connecting') panel.appendChild(h('p', { text: 'Connecting to the room…' }))
  if (model.screen === 'wait') {
    if (model.caption) panel.appendChild(h('p', { class: 'caption', text: model.caption }))
    panel.appendChild(h('p', { class: 'hint', text: 'Questions from the speaker show up here.' }))
  }
  if (model.screen === 'answer') panel.appendChild(answerForm(activity, model))
  if (model.screen === 'locked') {
    panel.appendChild(h('p', {}, ['Your answer: ', h('strong', { text: model.mine })]))
    panel.appendChild(h('p', { class: 'locked', text: model.text }))
    panel.appendChild(h('button', { type: 'button', class: 'secondary', text: 'Change answer', onclick: function () {
      state.editing = true
      renderAnswer()
      focusFirstInput()
    } }))
  }
  if (model.screen === 'closed') {
    if (model.mine) panel.appendChild(h('p', {}, ['Your answer: ', h('strong', { text: model.mine })]))
    panel.appendChild(h('p', { text: model.text }))
  }
  if (model.screen === 'result') panel.appendChild(resultList(model))
  if (fresh) {
    if (state.tab === 'answer' && model.screen !== 'connecting') focusHeading(panel)
    else if (model.screen === 'answer') say('New question: ' + model.heading)
    else if (model.screen === 'result') say('Results are in.')
  }
}

function focusFirstInput() {
  var first = parts.answer.querySelector('input, .choice')
  if (first) first.focus()
}

function answerForm(activity, model) {
  var input = model.input
  var error = h('p', { class: 'error', role: 'alert' })
  var wrap = h('div', { class: 'answer' })
  var send = function (picked, button) {
    var response = responseOf(activity, picked)
    var problem = checkAnswer(activity, response)
    if (problem) {
      error.textContent = problem
      return
    }
    if (button) button.disabled = true
    error.textContent = ''
    api('POST', roomPath('/respond'), { activityId: activity.id, response: response }).then(function (res) {
      if (button) button.disabled = false
      if (res.status === 200) {
        state.answers[activity.id] = response
        state.editing = false
        renderAnswer()
        say('Locked in.')
        celebrate(parts.answer.querySelector('.locked'))
        return
      }
      if (gone(res)) return
      error.textContent = errorText(res.status, res.body)
    })
  }
  if (input.kind === 'poll') {
    var type = input.multi ? 'checkbox' : 'radio'
    var fieldset = h('fieldset', { 'aria-labelledby': 'answer-heading', 'aria-describedby': input.multi ? 'poll-hint' : null })
    if (input.multi) fieldset.appendChild(h('p', { id: 'poll-hint', class: 'hint', text: 'Pick any that apply.' }))
    input.options.forEach(function (option) {
      var id = 'opt-' + option.value
      fieldset.appendChild(h('div', { class: 'option' }, [
        h('input', { type: type, id: id, name: 'choice', value: String(option.value), checked: option.picked }),
        h('label', { for: id, text: option.label }),
      ]))
    })
    var submit = h('button', { type: 'submit', class: 'primary', text: model.changing ? 'Change my answer' : 'Send answer' })
    var form = h('form', { novalidate: true, onsubmit: function (event) {
      event.preventDefault()
      var picked = [].slice.call(form.querySelectorAll('input[name=choice]:checked')).map(function (el) {
        return Number(el.value)
      })
      send(picked, submit)
    } }, [fieldset, submit, error])
    wrap.appendChild(form)
  } else {
    var group = h('div', { role: 'group', 'aria-labelledby': 'answer-heading', class: input.kind === 'rating' ? 'scale' : 'choices' })
    input.options.forEach(function (option) {
      var label = input.kind === 'rating' ? option.label + ' out of 5' : option.label
      var button = h('button', { type: 'button', class: 'choice', 'aria-pressed': option.picked ? 'true' : 'false', 'aria-label': label, onclick: function () {
        send(option.value, button)
      } }, [option.label])
      group.appendChild(button)
    })
    wrap.appendChild(group)
    if (input.kind === 'rating' && (input.low || input.high)) {
      wrap.appendChild(h('p', { class: 'hint' }, [input.low ? '1 means ' + input.low + '. ' : '', input.high ? '5 means ' + input.high + '.' : '']))
    }
    wrap.appendChild(error)
  }
  if (model.changing) {
    wrap.appendChild(h('button', { type: 'button', class: 'link', text: 'Keep my answer', onclick: function () {
      state.editing = false
      renderAnswer()
    } }))
  }
  return wrap
}

function resultList(model) {
  var wrap = h('div', { class: 'results' })
  wrap.appendChild(model.mine ? h('p', {}, ['Your answer: ', h('strong', { text: model.mine })]) : h('p', { text: "You didn't answer this one." }))
  var list = h('ul', { class: 'bars' })
  model.rows.forEach(function (row) {
    var people = row.count === 1 ? '1 person' : row.count + ' people'
    list.appendChild(h('li', { class: row.mine ? 'mine' : null }, [
      h('span', { class: 'row-label' }, [row.label, row.mine ? h('span', { class: 'tag', text: 'Your answer' }) : null]),
      h('span', { class: 'row-count', text: row.percent + '% (' + people + ')' }),
      h('span', { class: 'track', 'aria-hidden': 'true' }, [h('span', { class: 'fill', style: 'width:' + Math.max(0, Math.min(100, row.percent)) + '%' })]),
    ]))
  })
  wrap.appendChild(list)
  wrap.appendChild(h('p', { class: 'hint', text: (model.responders === 1 ? '1 person' : model.responders + ' people') + ' answered.' + (model.average != null ? ' Average: ' + model.average + '.' : '') }))
  return wrap
}

// ── Questions ───────────────────────────────────────────────────────────────────────────────────────────────

var qparts = {}

function buildQuestions() {
  var panel = parts.questions
  panel.appendChild(h('h2', { id: 'questions-heading', text: 'Questions' }))
  var canAsk = !state.room.classroom || state.room.freeText
  if (canAsk) {
    var error = h('p', { class: 'error', role: 'alert' })
    var note = h('p', { class: 'hint', id: 'ask-count', text: '0 of ' + QUESTION_MAX + ' characters' })
    var text = h('textarea', { id: 'ask', name: 'question', rows: '3', maxlength: String(QUESTION_MAX), 'aria-describedby': 'ask-count', oninput: function () {
      note.textContent = text.value.length + ' of ' + QUESTION_MAX + ' characters'
    } })
    var button = h('button', { type: 'submit', class: 'primary', text: 'Ask' })
    var form = h('form', { novalidate: true, onsubmit: function (event) {
      event.preventDefault()
      var checked = checkQuestion(text.value)
      if (!checked.ok) {
        error.textContent = checked.error
        text.focus()
        return
      }
      button.disabled = true
      error.textContent = ''
      api('POST', roomPath('/ask'), { text: checked.text }).then(function (res) {
        button.disabled = false
        if (res.status === 201 && res.body) {
          text.value = ''
          note.textContent = '0 of ' + QUESTION_MAX + ' characters'
          state.mine.push({ id: res.body.id, text: checked.text, status: res.body.status, upvotes: 0 })
          renderQuestionList(true)
          say(res.body.status === 'pending' ? 'Sent. The host shows questions after reading them.' : 'Your question is up.')
          celebrate(button)
          return
        }
        if (gone(res)) return
        error.textContent = errorText(res.status, res.body)
      })
    } }, [h('label', { for: 'ask', text: 'Ask a question' }), text, note, button, error])
    panel.appendChild(form)
  }
  var sortTop = h('button', { type: 'button', 'aria-pressed': 'true', text: 'Top', onclick: function () { sortBy('top') } })
  var sortNew = h('button', { type: 'button', 'aria-pressed': 'false', text: 'New', onclick: function () { sortBy('new') } })
  panel.appendChild(h('div', { class: 'sort', role: 'group', 'aria-label': 'Sort questions' }, [sortTop, sortNew]))
  var list = h('ul', { class: 'questions', 'aria-label': 'Questions from the room' })
  var more = h('p', { class: 'hint' })
  var waiting = h('div', {})
  panel.appendChild(list)
  panel.appendChild(more)
  panel.appendChild(waiting)
  qparts = { sortTop: sortTop, sortNew: sortNew, list: list, more: more, waiting: waiting }
  renderQuestionList(true)
}

function sortBy(mode) {
  state.sort = mode
  qparts.sortTop.setAttribute('aria-pressed', mode === 'top' ? 'true' : 'false')
  qparts.sortNew.setAttribute('aria-pressed', mode === 'new' ? 'true' : 'false')
  renderQuestionList(true)
}

function renderQuestionList(force) {
  if (!parts.questions || !qparts.list) return
  var view = state.view || { questions: [], moreQuestions: 0 }
  var shown = sortQuestions(view.questions || [], state.sort)
  var visibleIds = {}
  shown.forEach(function (q) {
    visibleIds[q.id] = true
  })
  var waiting = state.mine.filter(function (q) {
    return q.status === 'pending' && !visibleIds[q.id]
  })
  var json = JSON.stringify([shown, waiting, state.upvoted, view.moreQuestions])
  if (!force && json === state.questionsJson) return
  state.questionsJson = json
  var focused = document.activeElement && document.activeElement.getAttribute('data-qid')
  clear(qparts.list)
  if (!shown.length) qparts.list.appendChild(h('li', { class: 'empty', text: 'No questions yet.' }))
  shown.forEach(function (q) {
    var voted = Boolean(state.upvoted[q.id])
    var votes = q.upvotes === 1 ? '1 vote' : q.upvotes + ' votes'
    var button = h('button', { type: 'button', class: 'vote', 'data-qid': q.id, 'aria-pressed': voted ? 'true' : 'false', 'aria-label': 'Upvote. ' + votes, onclick: function () {
      upvote(q.id, !voted)
    } }, ['▲ ', String(q.upvotes || 0)])
    qparts.list.appendChild(h('li', { class: q.answered ? 'answered' : null }, [
      h('p', {}, [q.text, q.answered ? h('span', { class: 'tag', text: 'Answered' }) : null]),
      q.answered ? null : button,
    ]))
  })
  qparts.more.textContent = view.moreQuestions ? (view.moreQuestions === 1 ? '1 more question' : view.moreQuestions + ' more questions') + ' on the screen.' : ''
  clear(qparts.waiting)
  if (waiting.length) {
    qparts.waiting.appendChild(h('h3', { text: 'Waiting for the host' }))
    qparts.waiting.appendChild(h('ul', { class: 'questions' }, waiting.map(function (q) {
      return h('li', {}, [h('p', { text: q.text })])
    })))
  }
  if (focused) {
    var again = qparts.list.querySelector('[data-qid="' + focused.replace(/[^A-Za-z0-9_-]/g, '') + '"]')
    if (again) again.focus()
  }
}

function upvote(id, up) {
  api('POST', roomPath('/questions/' + encodeURIComponent(id) + '/upvote'), { up: up }).then(function (res) {
    if (res.status === 200) {
      if (up) state.upvoted[id] = true
      else delete state.upvoted[id]
      renderQuestionList(true)
      say(up ? 'Upvoted.' : 'Upvote taken back.')
      return
    }
    if (gone(res)) return
    say(errorText(res.status, res.body))
  })
}

// ── Reactions ───────────────────────────────────────────────────────────────────────────────────────────────

function reactionBar() {
  var buttons = []
  var bar = h('section', { class: 'reactions', 'aria-labelledby': 'reactions-heading' }, [h('h2', { id: 'reactions-heading', class: 'visually-hidden', text: 'React' })])
  var row = h('div', { class: 'reaction-row' })
  PHONE_REACTIONS.forEach(function (reaction) {
    var button = h('button', { type: 'button', 'aria-label': reaction.label, title: reaction.label, onclick: function () {
      var now = Date.now()
      if (!reactionAllowed(state.lastReaction, now)) return
      state.lastReaction = now
      buttons.forEach(function (b) {
        b.disabled = true
      })
      setTimeout(function () {
        buttons.forEach(function (b) {
          b.disabled = false
        })
      }, REACTION_GAP_MS)
      api('POST', roomPath('/react'), { reaction: reaction.key }).then(function (res) {
        if (res.status === 202) say(reaction.label + ' sent.')
        else if (!gone(res) && res.status !== 429) say(errorText(res.status, res.body))
      })
    } }, [h('span', { 'aria-hidden': 'true', text: reaction.symbol })])
    buttons.push(button)
    row.appendChild(button)
  })
  bar.appendChild(row)
  return bar
}

// ── Live updates: SSE over fetch, long-poll when that fails, jittered reconnects ────────────────────────────

function stop() {
  state.stopped = true
  state.generation += 1
  if (state.ctrl) {
    try {
      state.ctrl.abort()
    } catch (e) {
      /* already closed */
    }
  }
  state.ctrl = null
}

function onEvent(event) {
  state.lastEventAt = Date.now()
  if (event.event === 'view') {
    try {
      setView(JSON.parse(event.data))
    } catch (e) {
      /* a broken event: the next one fixes it */
    }
  } else if (event.event === 'token') {
    try {
      var renewed = JSON.parse(event.data)
      if (renewed && renewed.seatToken) {
        state.token = renewed.seatToken
        state.exp = renewed.exp
        keepSeat()
      }
    } catch (e) {
      /* keep the old token until the next renewal */
    }
  } else if (event.event === 'gone') {
    var reason = 'failed'
    try {
      reason = JSON.parse(event.data).reason
    } catch (e) {
      reason = 'failed'
    }
    if (reason === 'room_ended') showEnded()
    else if (reason !== 'failed') gone({ status: 410, body: { error: reason } })
  }
}

function follow() {
  stop()
  state.stopped = false
  state.failures = 0
  state.mode = 'sse'
  connect(state.generation)
}

function again(generation, gotEvents) {
  if (state.stopped || generation !== state.generation) return
  if (!gotEvents) state.failures += 1
  if (state.mode === 'sse' && state.failures >= 2) {
    state.mode = 'poll'
    state.pollUntil = Date.now() + 60000
  }
  setTimeout(function () {
    connect(generation)
  }, gotEvents ? backoff(0, Math.random) : backoff(state.failures, Math.random))
}

function connect(generation) {
  if (state.stopped || generation !== state.generation) return
  if (state.mode === 'poll') {
    if (Date.now() < state.pollUntil) return longPoll(generation)
    state.mode = 'sse'
  }
  if (!window.ReadableStream || !window.TextDecoder || !window.AbortController) {
    state.mode = 'poll'
    state.pollUntil = Infinity
    return longPoll(generation)
  }
  var ctrl = new AbortController()
  state.ctrl = ctrl
  var got = false
  fetch(API + roomPath('/feed'), {
    headers: { Authorization: 'Seat ' + state.token, Accept: 'text/event-stream' },
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: ctrl.signal,
  })
    .then(function (res) {
      if (res.status !== 200 || !res.body) {
        return res.json().then(
          function (body) {
            return gone({ status: res.status, body: body }) ? 'done' : null
          },
          function () {
            return null
          }
        )
      }
      var reader = res.body.getReader()
      var decoder = new TextDecoder()
      var buffer = ''
      var read = function () {
        return reader.read().then(function (chunk) {
          if (chunk.done || generation !== state.generation) return null
          buffer += decoder.decode(chunk.value, { stream: true })
          var parsed = parseSse(buffer)
          buffer = parsed.rest
          if (buffer.length > 65536) buffer = ''
          parsed.events.forEach(function (event) {
            got = true
            state.failures = 0
            onEvent(event)
          })
          return read()
        })
      }
      return read()
    })
    .then(
      function (result) {
        if (result !== 'done') again(generation, got)
      },
      function () {
        again(generation, got)
      }
    )
}

function longPoll(generation) {
  if (state.stopped || generation !== state.generation) return
  var rev = state.view && typeof state.view.rev === 'number' ? '?rev=' + state.view.rev : ''
  api('GET', roomPath('/view' + rev)).then(function (res) {
    if (state.stopped || generation !== state.generation) return
    if (res.status === 200 && res.body) {
      state.failures = 0
      state.lastEventAt = Date.now()
      setView(res.body)
    } else if (res.status === 304) {
      state.failures = 0
    } else if (gone(res)) {
      return
    } else {
      state.failures += 1
    }
    var wait = state.failures ? backoff(state.failures, Math.random) : Math.round(Math.random() * 500)
    setTimeout(function () {
      connect(generation)
    }, wait)
  })
}

// A phone that slept (screen off) comes back with a dead stream: reconnect at once.
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && !state.stopped && Date.now() - state.lastEventAt > 20000) follow()
})
window.addEventListener('online', function () {
  if (!state.stopped) follow()
})

// ── Start ───────────────────────────────────────────────────────────────────────────────────────────────────

joinForm.addEventListener('submit', start)
sweepSeats(store, Date.now())
state.code = codeFromPath(location.pathname)
state.k = linkSecretFrom(location.hash)
if (location.hash) {
  // The QR's secret is read once and kept out of the address, so it is not shared with a screenshot or a link.
  try {
    history.replaceState(null, '', location.pathname)
  } catch (e) {
    /* the address stays */
  }
}
if (state.code) {
  codeInput.value = formatCode(state.code)
  var kept = readSeat(store, state.code, Date.now())
  if (kept) resume(kept)
  else join()
}
