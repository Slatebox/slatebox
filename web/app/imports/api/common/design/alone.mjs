const escaped = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Some words where they stand alone in a text: "6" is not in "16", "6:30" or "$6". A line break between two of them is a space like any other. */
export const alone = (text, flags = 'iu') => new RegExp(`(?<![\\p{L}\\p{N}$€£#]|\\d[:.,-])${escaped(text).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}]|[:.,-]\\d)`, flags)
