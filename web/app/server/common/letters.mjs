// Letters as the server's pictures treat them: how a reader counts them, how wide one is that only a font of the
// server holds (server-letters.mjs), which are drawn in color, which read from right to left, and which language's
// forms a run of Chinese characters takes. Pure: no fonts, no files.

/** Marks that sit on the letter before them, and signs that show nothing. */
const MARK = /[\p{Mn}\p{Me}\p{Default_Ignorable_Code_Point}]/u
/** A sign that shows nothing (a soft hyphen, a joiner). */
export const UNSEEN = /\p{Default_Ignorable_Code_Point}/u
const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u
/** Letters read from right to left: their words stand in that order too, so such a line is only ever drawn whole. */
export const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u

/** Whether a text is written from the right: its first letter says so, as a browser tells by itself (dir="auto"). */
export const isFromRight = (text) => RIGHT_TO_LEFT.test(/\p{L}/u.exec(text ?? '')?.[0] ?? '')

export { plainText } from './note-words.mjs'

/** Signs no picture can hold, besides control characters: U+FFFE, U+FFFF and half a letter. */
export const UNDRAWABLE = /[\ufffe\uffff\p{Cs}]/gu
/** A text without the signs no picture can hold (one of them and none of it is drawn). instead: what stands for one that is no control character. */
export const drawable = (value, instead = '') => String(value ?? '').replace(UNDRAWABLE, instead).replace(/[\u0000-\u0008\u000e-\u001f]/g, '').replace(/[\u000b\u000c]/g, ' ')

// Text whose every character is a letter of its own (Latin, Greek, Cyrillic, Chinese, Japanese, Korean): counted quickly.
const APART = /^[\x20-\u02ff\u0370-\u0482\u048a-\u052f\u1e00-\u1fff\u2010-\u2027\u3000-\u3029\u3030-\u3098\u309b-\u30ff\u4e00-\u9fff\uac00-\ud7a3\uff00-\uff9d]*$/
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
/** The letters of a text as a reader counts them: an emoji of several parts is one, and so is a letter with its marks. */
export const lettersOf = (text) => (APART.test(text) ? Array.from(text) : Array.from(segmenter.segment(text), (part) => part.segment))

// How wide letters no bundled font holds come out in the fonts that hold them, in em (measured in Chromium).
const WIDTHS = [[0x590, 0x5ff, 0.48], [0x600, 0x8ff, 0.4], [0x900, 0xb7f, 0.64], [0xb80, 0xbff, 0.89], [0xc00, 0xdff, 0.71], [0xe00, 0xeff, 0.57], [0x1100, 0x11ff, 0.87], [0xac00, 0xd7af, 0.87], [0xfb1d, 0xfb4f, 0.48], [0xfb50, 0xfeff, 0.4], [0x1200, 0x177f, 1], [0x1780, 0x17ff, 0.64], [0x1800, 0x1fffff, 1]]
/** How wide letters are that no bundled font holds, in em. A space among them is a space. */
export function widthOfLetters(text) {
  let width = 0
  for (const letter of lettersOf(text)) {
    if (PICTURE.test(letter) || inColor(letter)) width += 1.2
    else for (const ch of letter) {
      const code = ch.codePointAt(0)
      if (ch === ' ') width += 0.28
      else if (!MARK.test(ch)) width += WIDTHS.find(([from, to]) => code >= from && code <= to)?.[2] ?? 0.6
    }
  }
  return width
}

/**
 * Whether a letter (one of lettersOf) is drawn in color, as a browser decides: an emoji, a flag, a key cap, or a
 * sign asked for as a picture (U+FE0F). A plain check mark or star is a letter like any other.
 */
export const inColor = (letter) => !letter.includes('\ufe0e') &&
  (/\p{Emoji_Presentation}|\p{Regional_Indicator}|\u20e3/u.test(letter) || (letter.includes('\ufe0f') && PICTURE.test(letter)))

/** Whether the server's fonts may draw a text up to a quarter wider than widthOfLetters says: Arabic, Hebrew, Korean and others, not Chinese or Japanese. */
export const mayRunWide = (text) => [...text].some((ch) => ch > '\u0590' && /\p{L}/u.test(ch) && !UNSPACED.test(ch))

/** Letters of a language written without spaces: a line may break between two of them. */
export const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const CLOSES = /^[、。，．！？：；」』）】》〉ーぁぃぅぇぉっゃゅょァィゥェォッャュョ…,.!?:;)\]]/u
const OPENS = /^[「『（【《〈([]/u
const WIDE_SIGN = /^[\u3001-\u303f\uff01-\uff65]/u
/** Whether a line may break between two letters that stand together: beside one written without spaces, never before a closing sign or after an opening one. */
export const mayPart = (before, after) => !CLOSES.test(after) && !OPENS.test(before) && (UNSPACED.test(after) || UNSPACED.test(before) || WIDE_SIGN.test(before))
/**
 * A word as the parts a line may break between: itself, or its letters when it is written without spaces (Chinese,
 * Japanese), a closing sign kept with the letter before it.
 */
export function breaksOf(word) {
  if (!UNSPACED.test(word)) return [word]
  const parts = []
  let last = null
  for (const letter of lettersOf(word)) {
    if (last === null || mayPart(last, letter)) parts.push(letter)
    else parts[parts.length - 1] += letter
    last = letter
  }
  return parts
}

/** How long a line looks, in letters: one of a language written without spaces is about as wide as two. */
export const lengthOf = (text) => [...text].reduce((sum, ch) => sum + (UNSPACED.test(ch) ? 2 : 1), 0)

const HAN = /\p{Script=Han}/u
// Common characters written one way in Traditional Chinese and another in Simplified.
const TRADITIONAL = /[們這個來時會國對說為學過發後經還沒點機關開應該問題與實現種樣長門體東車馬書報]/gu
const SIMPLIFIED = /[们这个来时会国对说为学过发后经还没点机关开应该问题与实现种样长门体东车马书报]/gu
/**
 * The language whose forms a text's Chinese characters take ('ja', 'ko', 'zh-Hant', 'zh-Hans'), or null when it has
 * none, or nothing in it tells. The same character is drawn a little differently in each.
 */
export function hanLanguage(text) {
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja'
  if (/\p{Script=Hangul}/u.test(text)) return 'ko'
  if (!HAN.test(text)) return null
  const [many, few] = [text.match(TRADITIONAL)?.length || 0, text.match(SIMPLIFIED)?.length || 0]
  return many === few ? null : many > few ? 'zh-Hant' : 'zh-Hans'
}
const LANGUAGES = new Set(['ja', 'ko', 'zh-Hant', 'zh-Hans'])
/**
 * The language to name on a run of text for its Chinese characters: its own, else that of what is written around it
 * (a language, or the words themselves, which are only read for theirs). Japanese and Korean write many of the same
 * characters as either Chinese, so among them those tell nothing. → one of LANGUAGES, or null.
 */
export function languageOf(text, around = null) {
  if (!HAN.test(text)) return null
  const beside = typeof around === 'function' ? around() : around
  const own = hanLanguage(text), near = LANGUAGES.has(beside) ? beside : hanLanguage(String(beside ?? ''))
  return /^(ja|ko)$/.test(near) && !/^(ja|ko)$/.test(own) ? near : own || near || 'zh-Hans'
}

/** The families a run of text asks for: the given ones, then any plain face. */
export const familiesOf = (family) => [...String(family || 'Arial').split(',').map((name) => name.trim().replace(/['"]/g, '')).filter(Boolean).map((name) => (/^(serif|sans-serif|monospace|cursive)$/i.test(name) ? name : `'${name}'`)), 'sans-serif'].join(', ')
