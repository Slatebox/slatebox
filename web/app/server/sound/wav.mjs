// A WAV file as numbers, for the measuring of music: 16, 24 or 32 bits, whole or floating. Pure.
/** → { left, right, rate }, or null for anything that is not a sound file of this kind. */
export function readWav(bytes) {
  const data = Buffer.from(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength ?? bytes.length), word = (at) => data.toString('latin1', at, at + 4)
  if (data.length < 44 || word(0) !== 'RIFF' || word(8) !== 'WAVE') return null
  let form = null, sound = null
  for (let at = 12; at + 8 <= data.length && !sound;) {
    const name = word(at), size = data.readUInt32LE(at + 4), from = at + 8
    if (name === 'fmt ' && from + 16 <= data.length) form = { kind: data.readUInt16LE(from), sides: data.readUInt16LE(from + 2), rate: data.readUInt32LE(from + 4), bits: data.readUInt16LE(from + 14) }
    // a file that was written while it was made says a length it doesn't have
    if (name === 'data') sound = data.subarray(from, Math.min(data.length, from + size))
    at = from + size + (size % 2)
  }
  if (!form || !sound || form.sides < 1 || form.sides > 2 || ![16, 24, 32].includes(form.bits)) return null
  const each = form.bits / 8, floats = form.bits === 32 && form.kind !== 1, frames = Math.floor(sound.length / (each * form.sides))
  const read = form.bits === 16 ? (at) => sound.readInt16LE(at) / 32768 : form.bits === 24 ? (at) => sound.readIntLE(at, 3) / 8388608 : floats ? (at) => sound.readFloatLE(at) : (at) => sound.readInt32LE(at) / 2147483648
  const left = new Float32Array(frames), right = form.sides === 2 ? new Float32Array(frames) : left
  for (let i = 0; i < frames; i += 1) { left[i] = read(i * each * form.sides); if (form.sides === 2) right[i] = read((i * form.sides + 1) * each) }
  return { left, right, rate: form.rate }
}
