// An MP4 from pictures (H.264) and sound (AAC) that are encoded already: what WebCodecs gives is written into the file as it is. Pure:
// bytes in, bytes out, no page. Our own few lines, because the libraries that do this read and write dozens of formats and a video
// here is always one kind. The index stands before the pictures, so a player on a slow line begins at once.
//
// Boxes: ISO/IEC 14496-12 (the file), 14496-15 (avcC), 14496-14 (esds).
const enc = new TextEncoder()
const u16 = (v) => [(v >>> 8) & 255, v & 255], u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
const zeros = (n) => new Array(n).fill(0)
const joined = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}
const box = (type, ...parts) => { const inside = joined(parts); return joined([u32(inside.length + 8), enc.encode(type), inside]) }
const full = (type, version, flags, ...parts) => box(type, [version, ...u32(flags).slice(1)], ...parts)
const MATRIX = [...u32(65536), ...zeros(12), ...u32(65536), ...zeros(12), ...u32(0x40000000)]
/** The whole file's clock, in ticks a second. */
const CLOCK = 1000

/** [v, v, v, w…] → [[3, v], [1, w]…] */
const runs = (list) => { const out = []; for (const v of list) if (out.at(-1)?.[1] === v) out.at(-1)[0] += 1; else out.push([1, v]); return out }
const table = (name, rows, version = 0) => full(name, version, 0, u32(rows.length), rows.flatMap((row) => row.flatMap(u32)))

/** A length as an esds writes it, always in four bytes. */
const sized = (tag, body) => [tag, 0x80, 0x80, (body.length >> 7) | 0x80, body.length & 127, ...body]
function esds(config, bitrate) {
  const decoder = sized(4, [0x40, 0x15, 0, 0, 0, ...u32(bitrate), ...u32(bitrate), ...sized(5, [...config])])
  return full('esds', 0, 0, sized(3, [0, 0, 0, ...decoder, ...sized(6, [2])]))
}
const entryOf = {
  video: ({ width, height, config }) => box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), zeros(4), u16(1), zeros(32), u16(24), [255, 255], box('avcC', config),
    // (its colors, or every player guesses: BT.709, as the pictures were made)
    box('colr', enc.encode('nclx'), u16(1), u16(1), u16(1), [0]), box('pasp', u32(1), u32(1))),
  audio: ({ channels, rate, config, bitrate }) => box('mp4a', zeros(6), u16(1), zeros(8), u16(channels), u16(16), zeros(4), u32(rate * 65536), esds(config, bitrate)),
}

/**
 * One track's index. samples: [{ size, pts, long, key }] in the order they are decoded, pts and long in ticks of `clock`
 * skip: so many ticks at its beginning are not part of it (what an AAC encoder says before the sound); long: how much of it is played
 */
function trackBox(id, { kind, clock, samples, skip = 0, long, ...how }, offsets) {
  const video = kind === 'video', shown = Math.round((long / clock) * CLOCK)
  // Decoded in this order, shown in the order of pts: a picture that is shown later than the next one is decoded says so (ctts).
  const starts = []
  samples.reduce((at, { long: ticks }) => (starts.push(at), at + ticks), 0)
  const early = Math.min(0, ...samples.map(({ pts }, k) => pts - starts[k])), later = samples.map(({ pts }, k) => pts - starts[k] - early), moved = later.some(Boolean)
  const keys = samples.flatMap(({ key }, k) => (key ? [k + 1] : [])), begins = skip - early
  const table1 = box('stbl',
    full('stsd', 0, 0, u32(1), entryOf[kind](how)),
    table('stts', runs(samples.map(({ long: ticks }) => ticks))),
    ...(moved ? [table('ctts', runs(later))] : []),
    ...(video && keys.length < samples.length ? [table('stss', keys.map((k) => [k]))] : []),
    table('stsc', runs(offsets.map(({ count }) => count)).reduce(({ rows, at }, [many, count]) => ({ rows: [...rows, [at, count, 1]], at: at + many }), { rows: [], at: 1 }).rows),
    full('stsz', 0, 0, u32(0), u32(samples.length), samples.flatMap(({ size }) => u32(size))),
    table('stco', offsets.map(({ at }) => [at])))
  const total = samples.reduce((sum, { long: ticks }) => sum + ticks, 0)
  return box('trak',
    full('tkhd', 0, 3, zeros(8), u32(id), zeros(4), u32(shown), zeros(8), u16(0), u16(0), u16(video ? 0 : 256), zeros(2), MATRIX, u32(video ? how.width * 65536 : 0), u32(video ? how.height * 65536 : 0)),
    box('edts', full('elst', 0, 0, u32(1), u32(shown), u32(begins), u16(1), u16(0))),
    box('mdia', full('mdhd', 0, 0, zeros(8), u32(clock), u32(total), u16(0x55c4), u16(0)),
      full('hdlr', 0, 0, zeros(4), enc.encode(video ? 'vide' : 'soun'), zeros(12), enc.encode(`${video ? 'Pictures' : 'Sound'}\0`)),
      box('minf', video ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4)),
        box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), table1)))
}

/** So many seconds of a track lie together in the file, then as many of the other: a player has both at hand. */
const TOGETHER = 0.5

/**
 * tracks: [{ kind: 'video', clock, width, height, config (avcC), samples: [{ data, pts, long, key }], long },
 *          { kind: 'audio', clock, rate, channels, bitrate, config (AudioSpecificConfig), samples: [{ data, pts, long }], skip, long }]
 *   samples in the order the encoder gave them; pts and long whole ticks of the track's clock; long: how many ticks of it are played
 * → the file, as parts for a Blob: nothing is copied, so a long video isn't twice in memory
 */
export function mp4Of(tracks) {
  const groups = tracks.map(({ samples, clock }) => {
    const out = []
    for (const sample of samples) { const turn = Math.floor(sample.pts / clock / TOGETHER); if (out.at(-1)?.turn === turn || (out.length && turn < out.at(-1).turn)) out.at(-1).samples.push(sample); else out.push({ turn, samples: [sample] }) }
    return out
  })
  const order = groups.flatMap((list, track) => list.map((group) => ({ ...group, track }))).sort((a, b) => a.turn - b.turn || a.track - b.track)
  const head = box('ftyp', enc.encode('isom'), u32(512), enc.encode('isomiso2avc1mp41')), size = order.reduce((sum, { samples }) => sum + samples.reduce((all, { data }) => all + data.byteLength, 0), 0)
  if (size > 0xf0000000) throw new Error('too_large')
  const indexAt = (from) => {
    let at = from
    const offsets = tracks.map(() => [])
    for (const { track, samples } of order) { offsets[track].push({ at, count: samples.length }); at += samples.reduce((all, { data }) => all + data.byteLength, 0) }
    const long = Math.max(...tracks.map(({ long: ticks, clock }) => Math.round((ticks / clock) * CLOCK)))
    return box('moov', full('mvhd', 0, 0, zeros(8), u32(CLOCK), u32(long), u32(65536), u16(256), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
      ...tracks.map((track, k) => trackBox(k + 1, { ...track, samples: track.samples.map(({ data, ...rest }) => ({ ...rest, size: data.byteLength })) }, offsets[k])))
  }
  // (its own length doesn't hang on the places it names)
  const before = head.length + indexAt(0).length + 8
  return [head, indexAt(before), joined([u32(size + 8), enc.encode('mdat')]), ...order.flatMap(({ samples }) => samples.map(({ data }) => data))]
}
