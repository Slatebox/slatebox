// How a step in 3D is framed for a wide, a tall and a square picture (sceneFrame.mjs): a scene set by hand is the same place to stand
// in each, looking at the same middle, and a camera of Slatebox's own comes closer while the picture is bare, never up under the
// words over it, never through a label. (The whole way, from the editor to a film's pictures: scene-film.test.mjs.)
import test from 'node:test'
import assert from 'node:assert/strict'

const { BY_HAND, bareIn, bodyIn, busyBehind, clearOfWords, closerFrame, costOf, cutAt, fitted, isPlace, isRound, marginsIn, missedAt, placeOf, seatOf, setEdge, setFrame, setOn, stageIn, standsIn, takenIn, thingsOf, topIn } = await import('../web/app/imports/ui/components/presentations/sceneFrame.mjs')
const { calledBy } = await import('../web/app/imports/ui/components/presentations/video/plan.mjs')
const { pointsIn } = await import('../web/app/imports/ui/components/presentations/liftMoves.mjs')

const WIDE = { w: 960, h: 540 }, TALL = { w: 432, h: 768 }, SQUARE = { w: 540, h: 540 }, SHAPES = { WIDE, TALL, SQUARE }
const slate = { x: 0, y: 0, width: 1600, height: 900 }
/** The engine's own fit, near enough: the box in the room the margins leave, seen from the front. */
const fits = (_angle, m, { w, h }) => {
  const scale = Math.min((w - m.left - m.right) / slate.width, (h - m.top - m.bottom) / slate.height), width = w / scale, height = h / scale
  return { x: slate.width / 2 - (m.left + (w - m.left - m.right) / 2) / scale, y: slate.height / 2 - (m.top + (h - m.top - m.bottom) / 2) / scale, width, height, z: 0 }
}
const none = () => 0
const setIn = (screen, lift, cost = none, angle = { turn: 20, tilt: 50, lens: 0.6 }) => ({ angle, ...setFrame({ screen, lift, angle, edge: setEdge(), fits: (to, m) => fits(to, m, screen), cost }) })
const middle = (f) => [f.x + f.width / 2, f.y + f.height / 2]
const near = (a, b, most, why) => assert.ok(Math.abs(a - b) <= most, `${why}: ${a} and ${b}`)

test('a scene set by hand looks at the same middle in every shape, however far it was moved and however near it stands', () => {
  for (const lift of [{ set: true }, { set: true, near: 3.3, x: 0.2, y: 0.49 }, { set: true, near: 0.6, x: -0.7, y: -0.4 }]) {
    const wide = setIn(WIDE, lift)
    for (const [name, screen] of Object.entries(SHAPES)) {
      const here = setIn(screen, lift)
      near(middle(here.frame)[0], middle(wide.frame)[0], 1e-6 * slate.width, `${name} across`)
      near(middle(here.frame)[1], middle(wide.frame)[1], 1e-6 * slate.width, `${name} down`)
    }
  }
})

test('nothing the person had in view is lost while that fills the picture: a tall one is the wide one, with more over it and under it', () => {
  const lift = { set: true, near: 1.6, x: 0.1 }, wide = setIn(WIDE, lift)
  for (const screen of [TALL, SQUARE]) {
    const here = setIn(screen, lift)
    near(here.frame.width, wide.frame.width, 0.01 * wide.frame.width, 'as wide')
    near(here.frame.height / here.frame.width, screen.h / screen.w, 1e-6, 'the shape of its screen')
    // (the eye stays where it was: the picture is higher by as much as the lens is)
    near(here.lens / 0.6, stageIn(screen).high, 1e-6, 'the lens')
    // what stood at the sides of the wide picture stands at the sides of this one
    for (const [x, y] of [[-300, -200], [250, 100]]) {
      const at = (shot, to) => { const [m, n] = middle(wide.frame), [p] = pointsIn({ ...shot.angle, lens: shot.lens, frame: shot.frame }, to, [[m + x, n + y, 60]]); return [(p.x - to.w / 2) / to.w, (p.y - to.h / 2) / to.w] }
      const [a, b] = [at(wide, WIDE), at(here, screen)]
      near(a[0], b[0], 0.01, 'across'); near(a[1], b[1], 0.01, 'down')
    }
  }
})

test('where that leaves bare ground, the picture is drawn in from its sides until it is full, and never closer than the wide one is high', () => {
  const lift = { set: true }, wide = setIn(WIDE, lift), full = setIn(TALL, lift), drawn = setIn(TALL, lift, ({ frame }) => Math.max(0, frame.height - 0.6 * full.frame.height))
  assert.ok(drawn.frame.height <= 0.6 * full.frame.height && drawn.frame.height > 0.5 * full.frame.height, 'only as far as it takes')
  assert.deepEqual(middle(drawn.frame).map(Math.round), middle(wide.frame).map(Math.round))
  const most = setIn(TALL, lift, ({ frame }) => frame.height)
  near(most.frame.height, wide.frame.height, 0.01 * wide.frame.height, 'as high as the wide one')
})

test('a camera of Slatebox\'s own comes closer without going up under the words, and only while what it is about stays in the picture', () => {
  const angle = { turn: 0, tilt: 0, lens: 0.4 }, screen = TALL, room = { top: 200, bottom: 150, left: 20, right: 20 }, frame = fits(angle, room, screen)
  const about = takenIn({ screen, room, stood: frame, fits: (m) => fits(angle, m, screen) })
  near(about.right - about.left, 392, 1, 'it fills the width'); near((about.bottom - about.top) / 392, 900 / 1600, 0.01, 'and is as high as it is')
  const top = (f) => topIn({ ...angle, frame: f }, screen, slate, 0).top
  const closer = closerFrame({ screen, frame, angle, about, cost: ({ frame: f }) => f.height })
  assert.ok(closer.height < 0.95 * frame.height, 'closer')
  near(top(closer), top(frame), 2, 'its upper edge stays')
  const at = topIn({ ...angle, frame: closer }, screen, slate, 0)
  assert.ok(at.bottom <= screen.h + 1 && at.right - at.left <= 1.26 * screen.w, 'not past the foot, and little past the sides')
  assert.equal(closerFrame({ screen, frame, angle, about, cost: none }), frame, 'a full picture stays as it was')
})

test('half a label is worse than bare ground', () => {
  const screen = { w: 100, h: 200 }, whole = { left: 20, right: 60, top: 20, bottom: 40 }, cut = { ...whole, right: 99 }
  assert.deepEqual([cutAt(whole, screen), cutAt(cut, screen), cutAt({ ...whole, left: -5 }, screen), cutAt({ ...whole, top: 190, bottom: 210 }, screen), cutAt({ ...whole, left: 120, right: 140 }, screen)], [false, true, true, true, false])
  assert.equal(costOf(0.2, [whole], screen), 0)
  assert.ok(costOf(0.6, [whole], screen) < costOf(0.34, [cut], screen))
})

test('bare ground is what neither a thing nor the words cover', () => {
  const shot = { turn: 0, tilt: 0, lens: 0, frame: { x: 0, y: 0, width: 100, height: 100, z: 0 } }, screen = { w: 200, h: 200 }
  near(bareIn(shot, screen, [], []), 1, 0, 'all of it')
  near(bareIn(shot, screen, [{ box: { x: 0, y: 0, width: 50, height: 100 }, high: 0 }]), 0.5, 0.03, 'half')
  near(bareIn(shot, screen, [{ box: { x: 0, y: 0, width: 50, height: 100 }, high: 0 }], [{ left: 100, right: 200, top: 0, bottom: 100 }]), 0.25, 0.03, 'a quarter')
})

test('the stage a scene is set on stands in the middle of any screen, and its margins with it', () => {
  assert.deepEqual(setOn(), { w: 1152, h: 648 })
  const { k, left, top, high } = stageIn(TALL)
  near(k * 1152, 432, 1e-9, 'as wide'); near(left, 0, 1e-9, 'no air beside it'); near(top, (768 - 648 * k) / 2, 1e-9, 'in the middle'); near(high, 768 / (648 * k), 1e-9, 'so much higher')
  assert.ok(marginsIn(TALL, setEdge()).top > top)
})

test('a floor or a wall that goes on past the eye counts as far as it is seen', () => {
  // (from low over the floor's near edge: two of its corners are behind the camera)
  const shot = { turn: 0, tilt: 78, lens: 1, frame: { x: 0, y: 700, width: 400, height: 400, z: 40 } }, screen = { w: 200, h: 200 }, floor = { box: { x: -2000, y: -3000, width: 5000, height: 6000 }, high: 0 }
  assert.ok(pointsIn(shot, screen, [[-2000, 3000, 0]])[0].ahead < 0 && pointsIn(shot, screen, [[-2000, -3000, 0]])[0].ahead > 0)
  const bare = bareIn(shot, screen, [floor])
  assert.ok(bare > 0.02 && bare < 0.6, `the lower part of the picture is floor: ${bare}`)
  assert.ok(bareIn(shot, screen, [floor, { box: { x: -2000, y: -3020, width: 5000, height: 20 }, low: 0, high: 9000 }]) < 0.02, 'and a wall behind it fills the rest')
})

test('a note stands as high as its own numbers say', () => {
  assert.deepEqual(standsIn({ solidThickness: 500 }, 28), { low: 0, high: 500 })
  assert.deepEqual(standsIn({ solidThickness: 100, solidBase: 180 }, 48, 20), { low: 200, high: 300 })
  assert.deepEqual(standsIn({ solidThickness: 4, solidBase: -4 }, 48), { low: 0, high: 4 })
  assert.deepEqual([standsIn({ solidKind: 'flat' }, 48), standsIn({}, 48), standsIn(undefined, 48)], [{ low: 0, high: 0 }, { low: 0, high: 48 }, { low: 0, high: 48 }])
})

test('in a scene set by hand bare ground over what may be weighs more than a word that is cut, and up to there nothing', () => {
  const screen = { w: 100, h: 200 }, cut = { left: 20, right: 99, top: 20, bottom: 40 }
  assert.equal(costOf(0.36, [], screen, BY_HAND), 0)
  assert.ok(costOf(0.45, [], screen, BY_HAND) > costOf(0.3, [cut], screen, BY_HAND))
  assert.ok(BY_HAND.most < 0.4)
})

test('a thing the step names is never cut to fill a picture; a floor that carries everything is no such thing', () => {
  const screen = { w: 100, h: 200 }, whole = { left: 0, right: 100, top: 20, bottom: 150 }, cut = { ...whole, right: 101 }
  assert.ok(costOf(1, [], screen, BY_HAND, [whole]) < costOf(0, [], screen, BY_HAND, [cut]), 'any bare ground rather than that')
  const card = (x, y) => ({ x, y, width: 1080, height: 1920 }), print = { x: 100, y: 100, width: 500, height: 80 }, three = [card(0, 0), card(1100, 1200), card(0, 2400)]
  assert.deepEqual(thingsOf([print, ...three]), three, 'three cards, not the print on one')
  assert.deepEqual(thingsOf([print]), [print])
  const floor = { x: 0, y: 0, width: 1200, height: 800 }, table = { x: 200, y: 200, width: 200, height: 100 }
  assert.deepEqual(thingsOf([floor, table]), [])
  assert.deepEqual(thingsOf([floor, table, { x: 1210, y: 0, width: 100, height: 60 }]), [], 'a label beside it changes nothing')
  const beside = { x: 1210, y: 0, width: 100, height: 60 }
  assert.deepEqual(thingsOf([floor, beside]), [floor, beside], 'with nothing named on it, it is what the step is about')
})

test('parts laid on one another are a tower: each is held, at its own height, and small ones on them are not', () => {
  const part = (more) => ({ x: -4460, y: 280, width: 320, height: 320, ...more }), foot = part(), board = part({ x: -4456, y: 284, width: 312, height: 312 }), top = part(), chip = part({ x: -4344, y: 398, width: 88, height: 88 })
  assert.deepEqual(thingsOf([foot, top]), [foot, top], 'the lowest and the highest, over the same ground')
  assert.deepEqual(thingsOf([foot, board, chip, top]), [foot, board, top])
  const beside = part({ x: -3900 })
  assert.deepEqual(thingsOf([foot, top, beside]), [foot, top, beside], 'and with another thing beside it')
  // a tall picture that would cut the tower to be full stays as far away as it takes
  const angle = { turn: 26, tilt: 58, lens: 0.35 }, lift = { set: true, x: 0.45, y: -0.32 }, screen = TALL, tower = { x: 640, y: 290, width: 320, height: 320 }
  const inIt = (shot) => [0, 300].every((high) => { const r = topIn({ ...angle, ...shot }, screen, tower, high); return r.left >= 0 && r.right <= screen.w && r.top >= 0 && r.bottom <= screen.h })
  const rects = (shot) => thingsOf([tower, { ...tower }]).map((box, k) => topIn({ ...angle, ...shot }, screen, box, k * 300)), fuller = ({ frame }) => frame.height / 1e4
  assert.ok(inIt(setIn(screen, lift, none, angle)), 'whole where the wide picture is')
  assert.ok(!inIt(setIn(screen, lift, fuller, angle)), 'cut by a picture that only wants to be full')
  assert.ok(inIt(setIn(screen, lift, (shot) => costOf(fuller(shot), [], screen, BY_HAND, rects(shot)), angle)), 'and whole again once it is held')
})

/** The speaker's tower beside its words, as somebody set it close by: in the wide picture right of the middle, its top and its foot out of it. */
const SPEAKER = { angle: { turn: -34, tilt: 68, lens: 0.35 }, box: { x: 640, y: 290, width: 320, height: 320 }, high: 700 }
const seated = (screen, lift, { edge, words = [], side = 1, old = false, ease } = {}) => {
  const { angle, box, high } = SPEAKER, by = { screen, angle, edge, fits: (to, m) => fits(to, m, screen), lift: { set: true, ...lift }, cost: none }, body = (shot) => bodyIn({ ...angle, ...shot }, screen, box, { low: 0, high })
  const wide = setFrame(by), about = body(wide), seat = seatOf({ screen, about: body, wide, words, side }), shot = setFrame({ ...by, seat: old ? null : seat, cost: (one) => 1 - one.drawn / 9, ease })
  return { about, seat, shot, at: body(shot), share: (r) => (Math.max(0, Math.min(r.right, screen.w) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, screen.h) - Math.max(r.top, 0))) / ((r.right - r.left) * (r.bottom - r.top)) }
}
test('what a scene set by hand is about stays in every shape, however near and however far aside it was set', () => {
  // (beside its words in the wide picture, so the hand's way is counted from there, in every shape)
  const beside = { ...setEdge(), right: 620 }
  let seats = 0, lost = 0
  for (const [name, screen] of [['tall', TALL], ['square', SQUARE]]) for (const near of [0.6, 0.95, 1.4, 2.2, 3]) for (const x of [-0.6, -0.2, 0, 0.3, 0.56, 0.9]) for (const y of [-0.4, 0, 0.3]) for (const side of name === 'tall' ? [0.35, 1] : [1]) {
    const { about, seat, shot, at, share } = seated(screen, { near, x, y }, { edge: beside, side }), old = seated(screen, { near, x, y }, { edge: beside, side, old: true })
    if (!seat) continue // the wide picture looks at something else
    seats += 1
    if (old.share(old.at) < 0.9) lost += 1
    const band = screen.h / stageIn(screen).high, inWide = { ...about, top: Math.max(about.top, (screen.h - band) / 2), bottom: Math.min(about.bottom, (screen.h + band) / 2) }
    const most = about.right - about.left <= 0.94 * screen.w && about.bottom - about.top <= 0.97 * screen.h ? 1 : share(inWide) * ((inWide.bottom - inWide.top) / (about.bottom - about.top))
    assert.ok(share(at) >= 0.9 * most, `${name}, near ${near}, ${x} ${y}: ${share(at).toFixed(2)} of ${most.toFixed(2)}, drawn in ${shot.drawn.toFixed(2)}`)
  }
  assert.ok(seats > 100 && lost > 20, `${seats} looked at, ${lost} of them cut without it`)
})

test('it stands beside the words of its step where there is room for it, and one it has not in view gets no seat', () => {
  const words = [{ left: 120, right: 300, top: 120, bottom: 190 }], edge = { ...setEdge(), right: 620 }
  const meets = (r) => words.some((w) => r.left < w.right && r.right > w.left && r.top < w.bottom && r.bottom > w.top)
  for (const lift of [{ near: 0.95, x: 0.45, y: 0.5 }, { near: 1.2, y: 0.7 }]) assert.ok(!meets(seated(TALL, lift, { edge, words, side: 0.35 }).at), JSON.stringify(lift))
  assert.equal(seatOf({ screen: TALL, about: () => ({ left: 900, right: 1000, top: 300, bottom: 500 }) }), null)
  // what is larger than the picture stays as it was looked at
  const wall = { left: -500, right: 900, top: 200, bottom: 600 }, still = seatOf({ screen: TALL, about: () => wall })(1, () => null)
  assert.ok(Math.abs(still.x) < 1e-9 && Math.abs(still.y) < 1e-9)
})

test('where words would lie on it, the camera steps back until they are free, and no further', () => {
  // (a square one: the words stand right of the middle, and close by the tower has no room beside them)
  const words = [{ left: 296, right: 520, top: 225, bottom: 305 }], beside = { ...setEdge(), right: 620 }, meets = (r) => words.some((w) => r.left < w.right && r.right > w.left && r.top < w.bottom && r.bottom > w.top)
  const near = seated(SQUARE, { near: 3.7, x: 0.56, y: 0.06 }, { edge: beside, words }), plain = seated(SQUARE, { near: 2.2, x: 0.56, y: 0.06 }, { edge: beside })
  assert.ok(!meets(near.at), JSON.stringify(near.at)); assert.ok(near.shot.drawn < 1 && near.shot.drawn > 0.5, `${near.shot.drawn}`)
  assert.ok(near.at.bottom - near.at.top > 0.4 * SQUARE.h, 'and it is still large'); assert.ok(plain.shot.drawn >= 1, 'without them it stays')
})

test('a fit that ended beside its room is looked at once more, and a good one stays as it is', () => {
  const angle = { turn: 25, tilt: 42, lens: 2.84 }, screen = TALL, room = marginsIn(TALL, { top: 64, bottom: 70, left: 58, right: 527 }), box = { x: 100, y: 100, width: 700, height: 420 }, body = (shot) => bodyIn(shot, screen, box, { low: 0, high: 80 })
  const inRoom = (frame) => { const r = body({ ...angle, frame }); return r.left > room.left - 5 && r.right < screen.w - room.right + 5 && r.top > room.top - 5 && r.bottom < screen.h - room.bottom + 5 && (r.right - r.left > 0.9 * (screen.w - room.left - room.right) || r.bottom - r.top > 0.9 * (screen.h - room.top - room.bottom)) }
  const beside = { x: -2400, y: -900, width: 1546, height: 2748, z: 0 }
  assert.ok(!inRoom(beside)); const once = fitted({ screen, angle, frame: beside, room, body }); assert.ok(inRoom(once), JSON.stringify(body({ ...angle, frame: once })))
  assert.equal(fitted({ screen, angle, frame: once, room, body }), once)
})

test('the first hand on a camera of Slatebox\'s own finds the scene where that stood', () => {
  const angle = { turn: 20, tilt: 50, lens: 0.6 }
  for (const screen of [TALL, SQUARE]) for (const lift of [{ near: 1.4, x: 0.2, y: -0.3 }, { near: 0.8, x: -0.4, y: 0.1 }]) for (const s of [1, stageIn(screen).high ** 0.5]) {
    const by = { screen, angle, edge: setEdge(), fits: (to, m) => fits(to, m, screen) }, shot = setFrame({ ...by, lift: { set: true, ...lift }, cost: none, ease: () => s })
    const at = placeOf({ ...by, frame: shot.frame, shotAt: ({ near, x, y }) => setFrame({ ...by, lift: { set: true, near, x, y }, cost: none, ease: () => s }) })
    near(at.near, lift.near, 0.05 * lift.near, 'as near'); near(at.x, lift.x, 1e-6, 'x'); near(at.y, lift.y, 1e-6, 'y')
  }
})

test('nothing in the light stands up behind the words of its step: the camera goes up until they are free', () => {
  const angle = { turn: 0, tilt: 0, lens: 0 }, screen = TALL, frame = { x: 0, y: 0, width: 432, height: 768, z: 0 }, words = [{ left: 40, right: 300, top: 120, bottom: 220 }]
  const rects = (box) => (shot) => [topIn(shot, screen, box, 0)], ring = { x: 20, y: 180, width: 300, height: 260 }
  const at = clearOfWords({ screen, frame, angle, words, rects: rects(ring) })
  assert.ok(topIn({ ...angle, frame: at }, screen, ring, 0).top >= 220, 'under them')
  assert.equal(clearOfWords({ screen, frame, angle, words, rects: rects({ ...ring, y: 300 }) }), frame, 'one that is free stays')
  assert.equal(clearOfWords({ screen, frame, angle, words, rects: rects({ x: -200, y: 0, width: 900, height: 900 }) }), frame, 'and what is as large as the picture is its ground')
  // (words at the foot of a square one, on the label of a tower: the tower goes up, where there is room over it, and stays where there is none)
  const square = { x: 0, y: 0, width: 540, height: 540, z: 0 }, foot = [{ left: 30, right: 250, top: 340, bottom: 420 }], label = { x: 150, y: 330, width: 200, height: 50 }, tower = { x: 180, y: 120, width: 120, height: 200 }
  const both = (top) => (shot) => [topIn(shot, SQUARE, label, 0), topIn(shot, SQUARE, { ...tower, y: top }, 0)], up = clearOfWords({ screen: SQUARE, frame: square, angle, words: foot, rects: both(120) })
  assert.ok(both(120)({ ...angle, frame: up })[0].bottom < 340, 'off the label'); assert.ok(both(120)({ ...angle, frame: up })[1].top > 0, 'and the tower is whole')
  assert.equal(clearOfWords({ screen: SQUARE, frame: square, angle, words: foot, rects: both(20) }), square)
})

test('words that somebody had in view count when they are gone, and are named when they were large enough to read', () => {
  const screen = { w: 400, h: 700 }, inside = { left: 100, right: 200, top: 100, bottom: 130 }, gone = { ...inside, left: 420, right: 520 }, half = { ...inside, left: 350, right: 450 }
  assert.equal(costOf(0, [gone], screen), 0); assert.ok(costOf(0, [gone], screen, BY_HAND) > 0)
  assert.deepEqual([inside, gone, half].map((r) => missedAt(r, screen, 20)), [false, true, true])
  assert.equal(missedAt({ ...inside, left: 320, right: 410 }, screen, 20), false, 'a little of it at the edge is no loss')
  assert.equal(missedAt(gone, screen, 8), false, 'nobody read a word that small'); assert.equal(missedAt(inside, screen, 20, true), true)
})

test('the picture behind words is busy where a side of something runs through them, not where they stand on one thing or beside all', () => {
  const words = { left: 100, right: 300, top: 100, bottom: 150 }, r = (left, top, right, bottom) => ({ left, top, right, bottom })
  assert.ok(busyBehind([words], [r(250, 60, 400, 400)]), 'a tower under the end of a line')
  assert.ok(busyBehind([words], [r(180, 110, 200, 140)]), 'a small thing in the middle')
  assert.ok(!busyBehind([words], [r(0, 0, 500, 500)]), 'a floor under all of it')
  assert.ok(!busyBehind([words], [r(301, 60, 400, 400), r(100, 148, 300, 400)]), 'beside, or just touching')
  assert.ok(!busyBehind([], [r(0, 0, 9, 9)]))
})

test('a round thing turned on a corner takes the room it has, not that of its box', () => {
  assert.ok(isRound({ vectorPath: 'M100 50A50 50 0 1 1 0 50A50 50 0 1 1 100 50Z' }) && isRound({ shape: 'ellipse' }))
  for (const one of [undefined, {}, { shape: 'rectangle' }, { shape: 'ellipse', vectorPath: 'M0 0L100 0L100 100Z' }, { vectorPath: 'M100 50A50 50 0 1 1 0 50L100 50Z' }]) assert.equal(isRound(one), false)
  const shot = { turn: 45, tilt: 0, lens: 0, frame: { x: 0, y: 0, width: 432, height: 768, z: 0 } }, box = { x: 116, y: 284, width: 200, height: 200 }
  const [flat, round] = [false, true].map((is) => bodyIn(shot, TALL, box, { low: 0, high: 0, round: is }))
  near(flat.right - flat.left, 200 * Math.SQRT2, 0.5, 'its box'); near(round.right - round.left, 200, 2, 'itself')
})

test('a thing close to the eye, which moves much further than the picture does, still gets its place; and one that gets none is never said to be good', () => {
  const screen = TALL, wide = { left: 260, top: 330, right: 420, bottom: 440 }, moved = (goes) => ({ frame: { x, y } }) => ({ left: wide.left + goes * x, right: wide.right + goes * x, top: wide.top + goes * y, bottom: wide.bottom + goes * y })
  const shotAt = (x, y) => ({ frame: { x: x * screen.w, y: y * screen.h } })
  // (it goes 1, 2.4 and 6 times as far as the picture: by whole corrections the last two go further off each time)
  for (const goes of [1, 2.4, 6]) {
    const about = moved(goes), seat = seatOf({ screen, about, each: (shot) => [about(shot)], wide: shotAt(0, 0), words: [{ left: 200, right: 420, top: 300, bottom: 460 }] })
    const { x, y, price } = seat(1, shotAt), at = about(shotAt(x, y))
    assert.equal(price, 0, `${goes} times as far`)
    assert.ok(at.left >= 0 && at.right <= screen.w && at.top >= 0 && at.bottom <= screen.h && (at.bottom <= 300 || at.top >= 460 || at.right <= 200), `${goes} times as far: ${JSON.stringify(at)}`)
  }
  // (one that stays where it is, whatever the picture does: under the words, so nothing is good)
  const still = () => wide, seat = seatOf({ screen, about: still, each: () => [wide], wide: shotAt(0, 0), words: [{ left: 200, right: 420, top: 300, bottom: 460 }] })
  assert.ok(seat(1, shotAt).price >= 100)
})

test('a place where a video would lose the thing on its way round it is no good place', () => {
  const screen = SQUARE, body = { left: 40, top: 200, right: 240, bottom: 340 }, shotAt = () => ({}), gone = { ...body, left: -300, right: -100 }
  const seat = (each) => seatOf({ screen, about: () => body, each, wide: {}, words: [] })(1, shotAt).price
  assert.equal(seat(() => [body, body, body]), 0)
  assert.ok(seat(() => [body, body, gone]) >= 100, 'nothing of it at one end')
  assert.ok(seat(() => [body, { ...body, left: -80, right: 120 }, body]) > 10, 'and less than what is asked there')
})

test('from further back all of a thing that goes in is better than the part of it the wide picture shows', () => {
  const screen = TALL, angle = { turn: 0, tilt: 0, lens: 0.6 }, middle = { x: screen.w / 2, y: screen.h / 2 }
  // (a thing half as wide again as the picture: a part of it goes in at once from a little further back, all of it only from much further)
  const seen = (wide) => {
    const about = ({ frame, drawn }) => { const k = drawn, x = middle.x + frame.dx, y = middle.y + frame.dy; return { left: x - (wide * k) / 2, right: x + (wide * k) / 2, top: y - 60 * k, bottom: y + 60 * k } }
    const shotAt = (s) => (x, y) => ({ drawn: s, frame: { dx: x * screen.w, dy: y * screen.h } }), seat = seatOf({ screen, about, each: (shot) => [about(shot)], wide: shotAt(1)(0, 0), words: [] })
    return (s) => seat(s, shotAt(s)).price
  }
  const near = seen(1.5 * screen.w)
  assert.ok(near(0.84) >= 20, 'a part of it is no good place while all of it may go in'); assert.equal(near(0.6), 0, 'all of it is')
  assert.ok(near(0.84) <= near(1), 'and a part from there is no worse than from here')
  const all = setFrame({ screen, lift: { set: true }, angle, edge: setEdge(), fits: (to, m) => fits(to, m, screen), cost: none, seat: (s) => ({ x: 0, y: 0, price: near(s) }) })
  assert.equal(all.drawn, 0.6, 'so that far back it goes')
})

test('where no place is good, the best one that was looked at is taken, from further back too', () => {
  const angle = { turn: 0, tilt: 0, lens: 0.6 }, seat = (price) => (s) => ({ x: 0, y: 0, price: price(s) })
  const at = (price) => setFrame({ screen: TALL, lift: { set: true }, angle, edge: setEdge(), fits: (to, m) => fits(to, m, TALL), cost: none, seat: seat(price) }).drawn
  assert.equal(at((s) => (s < 0.7 ? 0 : 50)), 0.68, 'the first good one')
  assert.equal(at((s) => 50 + 100 * Math.abs(s - 0.76)), 0.76, 'the least bad one')
  assert.equal(at(() => 50), 1, 'none is better: where it was')
})

test('a card with words on it, or a board with its cells: ground, unless somebody asks for what carries the rest too', () => {
  const at = (id, x, y, width, height) => ({ id, x, y, width, height }), ids = (...all) => thingsOf(...all).map(({ id }) => id)
  const card = [at('card', 0, 0, 1040, 620), at('words', 50, 70, 940, 480), at('pin', 480, -44, 88, 88)]
  assert.deepEqual(ids(card), [])
  assert.deepEqual(ids(card, true), ['card', 'pin'])
  const board = [at('board', 0, 0, 1400, 960), ...Array.from({ length: 24 }, (_, k) => at(`cell-${k}`, 60 + (k % 6) * 220, 60 + Math.floor(k / 6) * 220, 150, 150))]
  assert.deepEqual(ids(board), [])
  assert.deepEqual(ids(board, true), ['board'])
  // (two that stand beside one another are things either way)
  assert.deepEqual(ids([at('a', 0, 0, 100, 100), at('b', 200, 0, 100, 100)]), ids([at('a', 0, 0, 100, 100), at('b', 200, 0, 100, 100)], true))
})

test('a note that is cut is called by its own words, by the words on it, or by the name of its drawing, and each once', () => {
  const note = (id, xPos, yPos, width, height, more) => ({ options: { id, xPos, yPos, width, height, text: '', fontSize: 20, ...more } })
  const notes = [note('card', 0, 0, 400, 300, { shapeRef: { name: 'a note' } }), note('words', 20, 20, 360, 200, { text: 'Is Arabic\nreally drawn?', fontSize: 60 }), note('pin', 500, 0, 40, 40, { shapeRef: { name: 'pin' } }), note('bare', 700, 0, 40, 40), note('long', 800, 0, 40, 40, { text: 'A sentence that is far too long to be the name of anything at all' }), note('dots', 900, 0, 40, 40, { text: '…', shapeRef: { name: 'a row of dots' } }), note('floor', 0, 1000, 1200, 800), note('circle', 400, 1400, 290, 290, { text: 'Room to turn' })]
  assert.deepEqual(calledBy(notes, ['card', 'words', 'pin', 'bare', 'nobody']), ['Is Arabic really drawn?', 'pin', 'a drawing'])
  assert.deepEqual(calledBy(notes, ['floor']), ['what is under “Room to turn”'])
  assert.deepEqual(calledBy(notes, ['long', 'dots']), ['A sentence that is far too long to be…', 'a row of dots'])
})

test('a floor with high walls is a room, and a board with blocks on it is none', () => {
  const body = (x, y, width, height, high) => ({ box: { x, y, width, height }, high }), floor = body(0, 0, 1200, 800, 4)
  assert.ok(isPlace(floor, [floor, body(0, 0, 1200, 20, 420)]))
  assert.ok(!isPlace(floor, [floor, body(100, 100, 200, 200, 200)]))
  assert.ok(!isPlace(floor, [floor, body(400, 200, 400, 400, 900)]), 'a tower on its plate')
  assert.ok(!isPlace(floor, [floor, body(1300, 0, 20, 800, 420)]), 'what stands beside it is not on it')
})
