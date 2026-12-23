/**
 * How much a browser draws for a drawing: its elements, and again those of every pattern, mask, clip, filter and marker for
 * each element painted with it, and of every part for each <use>. A real drawing comes to a few times its own size.
 *
 * Each part is counted once and then known, so it is linear in the drawing's length. What the markup leaves open counts as
 * more, never as less: a definition where it stands, and a group's paint for everything in the group. A part that names
 * itself is not drawn there, as in a browser; parts drawn with each other in a circle come to Infinity. A gradient costs
 * nothing. Pure.
 */

const PAINT = /^(fill|stroke|marker-.*)$/;
/** What is drawn again where it is used. */
const USED = /^(pattern|mask|clipPath|filter|marker)$/;
/** What "inherit" takes over from the group around it, to be drawn anew for each element. */
const ANEW = /^(-webkit-)?(mask|clip-path|filter|all)/;

/** The id a link means, as a browser reads an address: without line breaks and the blanks at its end, %20 as a blank. */
const idOf = (link        ) => {
  const id = new URL("a:#" + link).hash.slice(1).replace(/%(?![0-9a-f]{2})/gi, "%25");
  try {
    return decodeURIComponent(id);
  } catch {
    // (codes that are no letters are read byte by byte)
    return unescape(id);
  }
};

/** The ids a value's url()s point at, or a link's (as written, and as a browser reads it). */
export const idsIn = (value        , link          , each = (id        ) => {}) =>
  Array.from(value.matchAll(link ? /#([^]+)/g : /url\(\s*(?:"\s*#([^"]+)|'\s*#([^']+)|#([^)]+))/gi), ([, a, b, c]) => {
    const id = a ?? b ?? c;
    each(id);
    return [id, idOf(id)];
  });

/** How much a count may read and visit: characters, parts, attributes and ids. Ten times the busiest real drawing. */
export const MOST_WORK = 12e6;

/**
 * [what is drawn, the drawing's own elements]. missing: gets the ids the drawing points at and does not hold. work: what
 * the count may still do; past it, and past what any drawing hands down, it comes to 1e9.
 */
export function drawnParts(root         , missing              , work = { left: MOST_WORK })                               {
  const named = new Map                 ();
  // The paints the groups around each element hand down to it: a chain, each paint read once where it is written.
  const around = new Map();
  // What is drawn in all; the elements (and letters) a paint is handed down to; the points a marker may stand on.
  const known = new Map                   ();
  // Every paint there is, for a marker that takes the paint of what it stands on.
  const any          = { name: "g", attrs: [], children: [] };
  let taken        , endless = false;
  const spend = (n        ) => {
    if ((work.left -= n) < 0) throw work;
  };
  const ids = (value        , link          ) => {
    spend(value.length / 16);
    return idsIn(value, link, (id) => spend(20 + id.length));
  };
  const inside = (part         ) => {
    const children = Array.from(part.children).filter((child)                   => "attrs" in child);
    spend(1 + children.length);
    return children;
  };

  const index = (part         , chain     ) => {
    around.set(part, chain);
    for (const [name, value] of part.attrs) {
      spend(1 + name.length + value.length / 16);
      if (name === "id" && !named.has(value)) named.set(value, part);
      if (PAINT.test(name) && /\(/.test(value)) {
        chain = { up: chain, ids: ids(value), length: value.length + (chain?.length ?? 0) };
        if (!/^m/.test(name)) any.attrs.push([name, value]);
      }
      if (/context-/i.test(value)) taken = "marker";
      // (longer than any drawing's, or drawn anew for each element)
      if (chain?.length > 4e3 || (ANEW.test(name) && /inherit/i.test(value))) throw work;
    }
    for (const child of inside(part)) index(child, chain);
  };
  // What a chain of paints draws, worked out once for each link and kept while it is a number.
  const drawnBy = (chain     )           => {
    const links = [];
    let known = chain;
    for (; known && !known.sum; known = known.up) {
      spend(1);
      links.push(known);
    }
    let sum = known?.sum ?? [0, 0, 0];
    for (const link of links.reverse()) {
      sum = [...sum];
      for (const [id, read] of link.ids) {
        spend(1);
        const target = named.get(read);
        if (!target) missing?.add(id);
        else if (USED.test(target.name)) count(target).forEach((n, i) => (sum[i] += n));
      }
      if (!Number.isFinite(sum[0] + sum[1] + sum[2])) return sum;
      link.sum = sum;
    }
    return sum;
  };
  const count = (part         )           => {
    const ready = known.get(part);
    if (ready) return ready;
    if (endless) return [Infinity, 1, 1];
    known.set(part, [Infinity, 1, 1]);
    const { name: tag, attrs } = part;
    const sums = [1, /^text/.test(tag) ? 1 + (part.textContent?.length ?? 0) : 1, 1];
    const add = (more          , ...times          ) => times.forEach((n, i) => (sums[i] += n * more[i]));
    for (const child of inside(part)) add(count(child), 1, 1, 1);
    // (what is handed down to it, on its points as well: a marker may be in it)
    const chain = USED.test(tag) ? around.get(part) : undefined;
    const hand = (times          ) => {
      // (work.plain: each part walks what is handed to it, without what is shared; for tests)
      const sum = work.plain ? [NaN] : drawnBy(chain);
      if (Number.isFinite(sum[0])) return add(sum, ...times);
      // (something it is in the middle of counting: itself, which a browser leaves out, or a circle)
      for (let link = chain; link; link = link.up) {
        spend(1);
        for (const [, read] of link.ids) {
          spend(1);
          const target = named.get(read);
          if (target && target !== part && USED.test(target.name)) add(count(target), ...times);
        }
      }
    };
    // The points and what a link shows first, then the markers on them, and last the paint of all that.
    [/^(d|points|.*href)$/, /^marker/, /^(?!d$|points|marker|style|.*href)/].forEach((step, k) => {
      for (const [name, value] of attrs) {
        spend(1);
        if (step.test(name)) {
          const link = /href/.test(name);
          const on = sums[name === "marker-mid" ? 2 : 1];
          if (/^(d|points)$/.test(name)) sums[2] += value.length / 2;
          else
            for (const [id, read] of ids(value, link)) {
              const target = named.get(read);
              if (!target) missing?.add(id);
              // (a part that names itself: a browser leaves that out)
              else if (target !== part && (tag === "use" || USED.test(target.name)))
                add(count(target), ...(link ? [1, 1, 1] : /^marker/.test(name) ? [on, on] : [PAINT.test(name) ? on : 1]));
            }
        }
      }
      if (chain && k === 1) hand([sums[2], sums[2]]);
      if (chain && k === 2) hand([sums[1]]);
    });
    if (!Number.isFinite(sums[0])) endless = true;
    if (tag === taken) add(count(any), sums[1]);
    known.set(part, sums);
    return sums;
  };
  try {
    index(root);
    return [count(root)[0], around.size];
  } catch (stop) {
    if (stop !== work) throw stop;
    return [1e9, around.size];
  }
}

/** Whether a drawing comes to more than a browser draws at once: 50,000 parts, and five times its own elements, of which it has 100,000 at most. */
// (a count that is not a number is refused too)
export const drawsTooMuch = ([drawn, own]                  )          => own > 1e5 || !(drawn <= 5e4 + own * 5);
