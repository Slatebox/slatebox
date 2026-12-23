// A stand-in for Daily's call object, for tests that have no real call: the parts of its interface the app and
// @daily-co/daily-react use, a room of made-up people, and a record of what the page asked of it. It is one function that
// uses nothing around it, so a browser test can hand its source to a page (addInitScript).
//
// options: { muted: the room starts this person muted (Daily's token), name, userId, permissions, track(kind, person) → a
// MediaStreamTrack or null, backAfter: ms until the others follow into the next room,
// blocked, noCamera: the browser blocks the microphone, the camera }.
export function standInCall(options = {}) {
  const asked = []
  const handlers = new Map()
  const others = []
  const track = options.track || ((kind) => ({ kind, id: Math.random().toString(36).slice(2), readyState: 'live', getSettings: () => ({}), stop() { this.readyState = 'ended' } }))
  let state = 'new'
  let gone = false
  let room = 0
  let ids = 0
  let me = null
  let active = null
  const emit = (action, data = {}) => { for (const run of [...(handlers.get(action) || [])]) run({ action, ...data }) }
  const media = (person, kind, on) => {
    if (on && !person.kept[kind]) person.kept[kind] = track(kind, person)
    return { state: on ? 'playable' : 'off', subscribed: true, ...(on && person.kept[kind] && { persistentTrack: person.kept[kind], track: person.kept[kind] }), ...(!on && { off: { byUser: true } }) }
  }
  const person = (fields) => ({ kept: {}, audio: false, video: false, ...fields })
  const BLOCKED = { state: 'blocked', blocked: { byPermissions: true }, subscribed: true }
  const seen = (one) => ({
    session_id: one.sid, user_id: one.userId, user_name: one.name, local: Boolean(one.local), owner: false, record: false, will_eject_at: null,
    audio: one.audio, video: one.video, screen: false, permissions: one.permissions ?? { hasPresence: true, canSend: true, canAdmin: false },
    tracks: { audio: one.blocked ? BLOCKED : media(one, 'audio', one.audio), video: one.noCamera ? BLOCKED : media(one, 'video', one.video), screenAudio: { state: 'off', subscribed: true }, screenVideo: { state: 'off', subscribed: true } },
  })
  const inside = () => others.filter((one) => one.sid)
  const changed = (one) => { if (state === 'joined-meeting' && one.sid) emit('participant-updated', { participant: seen(one) }) }
  const enter = (one) => { one.sid = `s${room}-${++ids}`; emit('participant-joined', { participant: seen(one) }) }
  const find = (name) => others.find((one) => one.name === name)
  const call = {
    asked,
    on(name, run) { if (!handlers.has(name)) handlers.set(name, new Set()); handlers.get(name).add(run); return call },
    once(name, run) { const first = (event) => { call.off(name, first); run(event) }; return call.on(name, first) },
    off(name, run) { handlers.get(name)?.delete(run); return call },
    meetingState: () => state,
    isDestroyed: () => gone,
    participants: () => (state === 'joined-meeting' && me ? { local: seen(me), ...Object.fromEntries(inside().map((one) => [one.sid, seen(one)])) } : {}),
    participantCounts: () => ({ present: inside().length + 1, hidden: 0 }),
    activeSpeaker: () => ({ peerId: active }),
    localAudio: () => Boolean(me?.audio),
    localVideo: () => Boolean(me?.video),
    async join(properties = {}) {
      asked.push(['join', properties])
      room += 1
      state = 'joining-meeting'
      const before = me
      const audio = properties.startAudioOff === undefined ? !options.muted : !properties.startAudioOff
      me = person({ sid: `s${room}-me`, userId: options.userId || 'me', name: options.name || 'Me', local: true, audio, blocked: options.blocked, noCamera: options.noCamera, permissions: options.permissions, kept: before?.kept || {} })
      await Promise.resolve()
      state = 'joined-meeting'
      if (room === 1) for (const one of others) one.sid = `s${room}-${++ids}`
      else for (const [index, one] of others.entries()) setTimeout(() => { if (state === 'joined-meeting') enter(one) }, (options.backAfter ?? 30) * (index + 1))
      const participants = call.participants()
      emit('joined-meeting', { participants })
      return participants
    },
    async leave() {
      if (state === 'new' || state === 'left-meeting') return
      asked.push(['leave'])
      state = 'left-meeting'
      active = null
      for (const one of others) one.sid = null
      emit('left-meeting')
    },
    async destroy() {
      if (gone) return
      asked.push(['destroy'])
      await call.leave()
      gone = true
      emit('call-instance-destroyed')
    },
    setLocalAudio(on) { asked.push(['setLocalAudio', on]); if (me && !me.blocked) { me.audio = on; changed(me) } return call },
    setLocalVideo(on) {
      asked.push(['setLocalVideo', on])
      if (me) { me.video = on; if (!on) { me.kept.video?.stop?.(); me.kept.video = null } changed(me) }
      return call
    },
    // the room, as the test plays it
    // the server closes the room: this page is put out of it
    close() { state = 'left-meeting'; active = null; me = null; for (const one of others) one.sid = null; emit('left-meeting') },
    add(name, { userId = name, audio = false, video = false } = {}) { const one = person({ name, userId, audio, video }); others.push(one); if (state === 'joined-meeting') enter(one); return one },
    remove(name) { const one = find(name); if (!one) return; others.splice(others.indexOf(one), 1); if (one.sid) emit('participant-left', { participant: seen(one) }) },
    set(name, fields) { const one = find(name); Object.assign(one, fields); changed(one) },
    speak(name) { const one = name === null ? null : name === 'you' ? me : find(name); active = one?.sid ?? null; emit('active-speaker-change', { activeSpeaker: { peerId: active } }) },
    askedFor: (name) => asked.filter(([what]) => what === name),
  }
  // what nobody here looks at: an empty answer
  const EMPTY = { enumerateDevices: { devices: options.devices || [] }, getInputDevices: { camera: {}, mic: {}, speaker: {} }, room: null, getNetworkStats: { stats: {} } }
  return new Proxy(call, { get(target, name) {
    if (name in target || typeof name === 'symbol' || name === 'then' || name === 'toJSON') return target[name]
    if (name === 'meetingSessionState') return () => ({ data: {}, topology: 'none' })
    if (name === 'meetingSessionSummary') return () => ({})
    if (/^is[A-Z]/.test(String(name))) return () => false
    return () => Promise.resolve(EMPTY[name] ?? {})
  } })
}
