// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The engine's word wrap (slateboxjs src/core/wrapText.ts, which says why it wraps as it does), for the picture /draw
// paints before the engine is here (paint.mjs). The engine exports it on no entry a page can load without the rest of the
// canvas. Kept equal by scripts/draw-link.spec.mjs: each note's lines here against the engine's own.
/* eslint-disable quotes, semi, implicit-arrow-linebreak, function-paren-newline, comma-dangle, no-nested-ternary, operator-linebreak */
export const SHRINK_FLOOR = 0.3;
export const SOFT_FLOOR = 0.5;

const BREAK_AFTER = /(?<=[/.\-_?&=#])(?=.)/u;

export function wrapWords(
  text,
  maxWidth,
  measure
) {
  if (!text) return { text, lines: [], scale: 1 };
  const width = Math.max(1, maxWidth);
  const floorWidth = width / SHRINK_FLOOR;

  const cutIntoLetters = (word) => {
    const chunks = [];
    let chunk = "";
    for (const ch of word) {
      if (chunk && measure(chunk + ch) > width) {
        chunks.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) chunks.push(chunk);
    return chunks;
  };

  // Each paragraph's words as tokens: whole words, or a long token's pieces (joined: no space before).
  const paragraphs = String(text)
    .split("\n")
    .map((para) => {
      const tokens = [];
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const w = measure(word);
        if (w <= width / SOFT_FLOOR) {
          tokens.push({ text: word, joined: false });
          continue;
        }
        const pieces = word.split(BREAK_AFTER).filter(Boolean);
        const parts = pieces.length > 1 ? pieces : [word];
        parts.forEach((piece, i) => {
          const sub =
            measure(piece) <= floorWidth ? [piece] : cutIntoLetters(piece);
          sub.forEach((s, j) =>
            tokens.push({ text: s, joined: i > 0 || j > 0 })
          );
        });
      }
      return tokens;
    });

  const widest = Math.max(
    0,
    ...paragraphs.flat().map((t) => measure(t.text))
  );
  const wrapAt = Math.min(Math.max(width, widest), floorWidth);
  const scale = Math.max(SHRINK_FLOOR, Math.min(1, width / wrapAt));

  const lines = [];
  for (const tokens of paragraphs) {
    if (!tokens.length) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const token of tokens) {
      const test = line
        ? token.joined
          ? line + token.text
          : `${line} ${token.text}`
        : token.text;
      if (line && measure(test) > wrapAt) {
        lines.push(line);
        line = token.text;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return { text: lines.join("\n"), lines, scale };
}
