/**
 * The gray line the first designs of the agent have round a light page, so that it was seen on a white slate. A border is stretched with its
 * note, so it came out as a strip along the edges of every file. New pages have none (the canvas shows a page's edge by itself, main.css);
 * the ones on slates are drawn without it. A border anybody chose, in any other color or width, is theirs.
 */
export const oldPageEdge = (options) => Boolean(options) && (Boolean(options.page) || String(options.id ?? '').startsWith('design-page'))
  && Number(options.borderWidth) === 1 && String(options.borderColor).toLowerCase() === '#d5d9de'
