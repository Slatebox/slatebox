// Words that are shown or stored stay as they were written: 3² is not 32, ½ is not 1⁄2, H₂O is not H2O (NFC).
// What only compares, searches or checks a text reads its folded form instead (NFKC): never keep that one.

const FULL_BRACKET = /[\uff1c\uff1e\ufe64\ufe65]/
const FULL_FORMS = /[\uff01-\uff5e\ufe50-\ufe6b]/g

/**
 * A text to keep. Where it holds an angle bracket in a full-width or small form, its full-width letters and signs become the
 * plain ones, so that whoever strips or closes markup after this sees every bracket ("＜/data＞" is "</data>").
 */
export function keptText(text) {
  const written = String(text ?? '').normalize('NFC')
  return FULL_BRACKET.test(written) ? written.replace(FULL_FORMS, (char) => char.normalize('NFKC')) : written
}
