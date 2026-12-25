// The letters this server's own fonts hold: the ones a picture's plain text is drawn with (render-svg.mjs), past
// those the app draws as outlines (note-fonts.mjs). The images carry fonts for Chinese, Japanese, Korean, Arabic,
// Hebrew, Thai, the scripts of India and more, emoji and signs (scripts/letters); another server may hold fewer, or
// more, so it is asked: fontconfig's fc-list says it once, from its cache, and no font file is opened here.
import { spawn } from 'node:child_process'
import { UNSEEN } from './letters.mjs'

/** Where fontconfig is told to look, when it is told: the renderer and the question asked here must agree. */
export const fontEnv = (env = process.env) => Object.fromEntries(['FONTCONFIG_FILE', 'FONTCONFIG_PATH', 'PANGOCAIRO_BACKEND'].filter((name) => env[name]).map((name) => [name, env[name]]))

/** The ranges of fc-list's lines ("family\tranges", each range hexadecimal), in order, joined: [[from, to]]. */
export function rangesOf(list) {
  const ranges = []
  for (const line of String(list).split('\n')) {
    const [family, charset = ''] = line.split('\t')
    // A font of empty boxes that stands in for every letter there is.
    if (/last ?resort/i.test(family)) continue
    for (const part of charset.split(' ')) {
      const [from, to = from] = part.split('-').map((code) => parseInt(code, 16))
      if (Number.isFinite(from) && Number.isFinite(to)) ranges.push([from, to])
    }
  }
  ranges.sort((a, b) => a[0] - b[0])
  const joined = []
  for (const [from, to] of ranges) {
    const last = joined.at(-1)
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to)
    else joined.push([from, to])
  }
  return joined
}

/** A letter (one of lettersOf) is held when every part of it that shows is in the ranges. */
export function holderOf(ranges) {
  const has = (code) => {
    let [low, high] = [0, ranges.length - 1]
    while (low <= high) {
      const mid = (low + high) >> 1
      if (code < ranges[mid][0]) high = mid - 1
      else if (code > ranges[mid][1]) low = mid + 1
      else return true
    }
    return false
  }
  return (letter) => [...letter].every((ch) => UNSEEN.test(ch) || has(ch.codePointAt(0)))
}

const ASK_MS = 10_000
function ask(command) {
  return new Promise((done) => {
    const out = []
    const child = spawn(command, ['--format', '%{family[0]}\t%{charset}\n'], { env: { PATH: process.env.PATH || '', ...fontEnv() }, stdio: ['ignore', 'pipe', 'ignore'] })
    const timer = setTimeout(() => child.kill('SIGKILL'), ASK_MS)
    const finish = (text) => {
      clearTimeout(timer)
      done(text)
    }
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.on('error', () => finish(null))
    child.on('close', (code) => finish(code === 0 ? Buffer.concat(out).toString('utf8') : null))
  })
}

const NONE = () => false
let asked = null
/**
 * → (letter) => whether this server draws it. Asked once for as long as the server runs; a server that cannot say
 * (no fontconfig) is taken to hold none, so its pictures still name what they may lack.
 */
export function serverLetters({ command = 'fc-list' } = {}) {
  asked ??= ask(command).then((list) => {
    if (list !== null) return holderOf(rangesOf(list))
    asked = null
    return NONE
  })
  return asked
}
