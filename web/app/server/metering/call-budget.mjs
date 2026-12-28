// The answer cap one model call may be sent with, worked out from the money its request still holds, so a request made
// of several calls (an infographic run: infographics/budget.mjs) can never spend past what the meter set aside. The
// run asks before each call; req.js asks again just before it sends (a fallback model may be dearer). Pure.
//
// What a call may cost at most is its input plus its whole answer cap. The cap is held by the provider (thinking
// included: scripts/reasoning-caps.test.mjs). The input is counted from what is sent, never guessed low (textTokens
// says why). Slatebox's own prompts and tool schemas are fixed English text and JSON, counted at three characters a
// token as everywhere else; what an administrator wrote into them in another script counts by its bytes. If a provider
// still reports more input than was counted, req.js counts the request's later calls at a token a byte (strict).

const OWN_CHARS_PER_TOKEN = 3
/** What the wire adds around each message (its role, its separators), in tokens. */
export const MESSAGE_TOKENS = 20

export const bytesOf = (text) => Buffer.byteLength(String(text ?? ''), 'utf8')

/** Slatebox's own words, in tokens at most. */
export function ownTokens(text) {
  const words = String(text ?? '')
  const ascii = words.replace(/[^\x00-\x7f]/g, '').length // eslint-disable-line no-control-regex
  return Math.ceil(ascii / OWN_CHARS_PER_TOKEN) + bytesOf(words) - ascii
}

// Two letters that every model's vocabulary holds as one piece (a leading space joins any small letter too).
const PAIRS = new Set(('th he in er an re on at en nd ti es or te of ed is it al ar st to nt ng se ha as ou io le ve co me de hi ri ro ic ne ea ra ce '
  + 'li ch ll be ma si om ur ca el ta la ns di fo ho pe ec pr no ct us ac ot il tr ly nc et ut ss so rs un lo wa ge ie wh ee wi em ad ol rt po we na '
  + 'ul ni ts mo ow pa im mi ai sh ir su id os iv ia am fi ci vi pl ig tu ev ld ry mp fe bl ab gh ty op wo sa ay ex ke fr oo av ag if ap gr od bo sp rd '
  + 'do uc bu ei ov by rm ep tt oc fa ef cu rn sc gi da yo cr cl du ga qu ue ff ba ey ls va um pp ua up lu go ht ru ug ds lt pi rc rr eg au ck ew mu br '
  + 'bi pt ak pu ui rg ib tl ny ki rk ys ob mm fu ph og ms ye ud mb ip ub oi rl gu dr hr cc tw ft wn nu af hu nn eo vo rv nf xp gn sm fl iz ok nl my gl '
  + 'aw ju oa eq sy sl ps jo lf nv je nk kn gs dy hy ze ks xt bs ik dd pt sk').split(' '))
// Everyday words that are one token of their own in every model's vocabulary, with the space before them.
const WORDS = new Set(('the of and to in is was for on that with as it by at from are this be or an have not were which their has but they one all can '
  + 'more will when also other there been its who would about only some than into new time these two may first then such no do so if her his he she you we '
  + 'my your our had could up out them him how what where after over most many between used use make made each people year years day days world work a i '
  + 'like just any because know good want give well even back see come take say much own should while under last must still being before through those both '
  + 'does did say said part place where three number same small large high long right old great found home end best set help need start different every '
  + 'under never always often again against during without within since until business company system group water life food money school state country city '
  + 'cost price free week month months hours time times data information service services product products customers support public local important').split(' '))

/**
 * The most tokens a model reads a text as. Tokenizers join the commonest neighbors first and stop only when no two
 * neighbors can be joined, so in a stretch of small letters whose every pair is a piece of its own, two single letters
 * never stand side by side: at worst one letter, then two, then one, which is two tokens for three letters. An everyday
 * word is one token. Everything else (figures, marks, capitals, other scripts, unusual spellings) counts a token a byte,
 * which no tokenizer passes. English comes to a little over half a token a character; models read it at about a quarter.
 */
export function textTokens(text) {
  const s = String(text ?? '')
  let tokens = 0
  let at = 0
  for (const match of s.matchAll(/ ?[a-z]+/g)) {
    tokens += bytesOf(s.slice(at, match.index))
    at = match.index + match[0].length
    const run = match[0]
    // a word on its own: nothing joined to either end of it
    if (run[0] === ' ' && !/[A-Za-z0-9_\u0080-\uffff]/.test(s[at] || '') && WORDS.has(run.slice(1))) { tokens += 1; continue }
    let letters = 1
    for (let i = 1; i < run.length; i += 1) {
      if (run[i - 1] === ' ' || PAIRS.has(run[i - 1] + run[i])) { letters += 1; continue }
      tokens += Math.ceil(letters * 2 / 3)
      letters = 1
    }
    tokens += Math.ceil(letters * 2 / 3)
  }
  return tokens + bytesOf(s.slice(at))
}

/**
 * The most tokens a request to req() is read as. imageTokens: what one picture in it counts as.
 * strict: a token a byte for everything a person, a page or a model wrote, whatever it says.
 * request: { system, prompts: [{ content: string | [{ type: 'text', text } | { type: 'image' }] }], functions }
 */
export function mostInputTokens({ system = '', prompts = [], functions = [] } = {}, { imageTokens = 0, strict = false } = {}) {
  const read = strict ? bytesOf : textTokens
  let most = MESSAGE_TOKENS + ownTokens(system) + (functions?.length ? ownTokens(JSON.stringify(functions)) : 0)
  for (const { content } of prompts || []) {
    most += MESSAGE_TOKENS
    for (const part of Array.isArray(content) ? content : [{ type: 'text', text: content }]) most += part?.type === 'text' ? read(part.text) : imageTokens
  }
  return most
}

/** What a call costs at a price ({ inPerMillion, outPerMillion }: micro-dollars a token), rounded up as the meter does. */
export const callMicros = (price, inputTokens, outputTokens) => Math.ceil(inputTokens * price.inPerMillion + outputTokens * price.outPerMillion)

/**
 * The answer cap a call may be sent with inside leftMicros: the one asked for (maxTokens), or as much of it as the
 * money covers after its input. null when that is less than leastTokens: the call is not worth sending.
 */
export function capWithin({ leftMicros, price, inputTokens, maxTokens, leastTokens = 1 }) {
  const forAnswer = leftMicros - Math.ceil(inputTokens * price.inPerMillion) - 1
  const affordable = price.outPerMillion > 0 ? Math.floor(forAnswer / price.outPerMillion) : forAnswer >= 0 ? maxTokens : 0
  const cap = Math.min(maxTokens, affordable)
  return cap >= Math.max(1, Math.min(leastTokens, maxTokens)) ? cap : null
}
