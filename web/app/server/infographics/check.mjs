// The check loop (docs/infographics-contract.md §5.2): first the bounding boxes of a compiled variant (text out of the
// frame, sections on top of each other, text under the smallest size, notes tight to the border, what the compiler
// said it could not fit), then one look at the rendered page by the vision surface (infographic.critique). Both
// answer in the compiler's fix vocabulary (compile.mjs Fix: shrinkText, reflow, swapLayout, dropMinor, growHero,
// moreSpace, per section), and at most config.critiqueRounds rounds of fixes are compiled.
// Pure: no Meteor, no model.
import { promptText } from '../ai-control/prompts/index.mjs'
import { CONFIG_DEFAULTS } from '../../imports/api/common/infographics/contract.mjs'

export const FIX_ACTIONS = Object.freeze(['shrinkText', 'reflow', 'swapLayout', 'dropMinor', 'growHero', 'moreSpace'])
export const CHECK_LIMITS = Object.freeze({ border: 8, overlapShare: 0.04, maxFixes: 6, png: 4 * 1024 * 1024 })
// Notes drawn behind or across everything: never an overlap, never "tight to the border".
const BACKDROP = new Set(['frame', 'background', 'backdrop', 'art', 'hero', 'divider'])

const area = (b) => Math.max(0, b.w) * Math.max(0, b.h)
const overlap = (a, b) => area({ w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) })

/**
 * The bounding-box check of one compiled variant. compiled: { boxes, problems, record } (compile.mjs Compiled);
 * sections: content.sections (for emphasis). → { problems: [{ sectionId?, message }], fixes: Fix[] }
 */
export function boxCheck(compiled, { sections = [], minTextSize = 11 } = {}) {
  const frame = compiled?.placed?.frame?.box
  const boxes = (compiled?.boxes || []).filter((b) => b?.box && Number.isFinite(b.box.x))
  const problems = []
  const fixes = []
  const fix = (sectionId, action, amount) => {
    if (!sectionId || fixes.some((f) => f.sectionId === sectionId && f.action === action)) return
    fixes.push({ sectionId, action, ...(amount && { amount }) })
  }
  const minor = new Set(sections.filter((s) => s.emphasis === 'minor').map((s) => s.id))
  for (const b of boxes) {
    if (frame && !BACKDROP.has(b.role)) {
      const out = b.box.x < frame.x - 1 || b.box.y < frame.y - 1 || b.box.x + b.box.w > frame.x + frame.w + 1 || b.box.y + b.box.h > frame.y + frame.h + 1
      if (out) {
        problems.push({ sectionId: b.sectionId, message: `${b.noteRef} runs out of the frame.` })
        fix(b.sectionId, minor.has(b.sectionId) ? 'dropMinor' : 'moreSpace')
      } else {
        const gap = Math.min(b.box.x - frame.x, b.box.y - frame.y, frame.x + frame.w - b.box.x - b.box.w, frame.y + frame.h - b.box.y - b.box.h)
        // a card may run to the edge on purpose (a page of bands); its words and marks may not
        if (gap < CHECK_LIMITS.border && b.role !== 'card') {
          problems.push({ sectionId: b.sectionId, message: `${b.noteRef} is tight to the border.` })
          fix(b.sectionId, 'reflow')
        }
      }
    }
    if (typeof b.fontSize === 'number' && b.text && b.fontSize < minTextSize) {
      problems.push({ sectionId: b.sectionId, message: `${b.noteRef} is set at ${b.fontSize}, under the smallest size (${minTextSize}).` })
      fix(b.sectionId, minor.has(b.sectionId) ? 'dropMinor' : 'moreSpace')
    }
  }
  // sections on top of each other: two notes of different sections that share more than a small part of the smaller
  const front = boxes.filter((b) => b.sectionId && !BACKDROP.has(b.role))
  for (let i = 0; i < front.length; i += 1) {
    for (let j = i + 1; j < front.length; j += 1) {
      const a = front[i]
      const c = front[j]
      if (a.sectionId === c.sectionId) continue
      const shared = overlap(a.box, c.box)
      if (shared > CHECK_LIMITS.overlapShare * Math.min(area(a.box), area(c.box))) {
        problems.push({ sectionId: c.sectionId, message: `${a.noteRef} and ${c.noteRef} overlap.` })
        fix(c.sectionId, 'reflow')
      }
    }
  }
  for (const p of compiled?.problems || []) {
    problems.push(p)
    if (p.sectionId) fix(p.sectionId, minor.has(p.sectionId) ? 'dropMinor' : 'moreSpace')
  }
  return { problems, fixes: fixes.slice(0, CHECK_LIMITS.maxFixes) }
}

// ---------- the vision look ----------

export const CRITIQUE_TOOL = Object.freeze({
  name: 'critique_infographic',
  parameters: {
    type: 'object',
    properties: {
      fixes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            sectionId: { type: 'string' },
            action: { type: 'string', enum: [...FIX_ACTIONS] },
            amount: { type: 'number' },
            why: { type: 'string' },
          },
          required: ['sectionId', 'action'],
        },
      },
    },
    required: ['fixes'],
  },
})

/** One look at a rendered variant (a PNG): its sections by id, the fix vocabulary. */
export function critiqueRequest({ png, sectionIds, maxTokens = CONFIG_DEFAULTS.critiqueMaxTokens }) {
  return {
    system: promptText('infographic.critique', { sections: sectionIds.join(', '), maxFixes: CHECK_LIMITS.maxFixes }),
    prompts: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } }] }],
    functions: [{ ...CRITIQUE_TOOL, description: promptText('tool.critique_infographic') }],
    function_call: { name: CRITIQUE_TOOL.name },
    sdkChat: true,
    allowPlainText: true,
    // a short list of fixes (config.critiqueMaxTokens), on every route: cost.mjs prices the run from it
    maxTokens,
    capAnswer: true,
  }
}

/** The critique's fixes, checked: known sections and actions only, amounts within reach, at most maxFixes. */
export function readFixes(args, sectionIds) {
  const known = new Set(sectionIds)
  const out = []
  for (const f of Array.isArray(args?.fixes) ? args.fixes : []) {
    if (!f || !known.has(f.sectionId) || !FIX_ACTIONS.includes(f.action)) continue
    if (out.some((o) => o.sectionId === f.sectionId && o.action === f.action)) continue
    const amount = typeof f.amount === 'number' && Number.isFinite(f.amount) ? Math.min(0.5, Math.max(0.05, f.amount)) : undefined
    out.push({ sectionId: f.sectionId, action: f.action, ...(amount && { amount }) })
    if (out.length >= CHECK_LIMITS.maxFixes) break
  }
  return out
}

/** Fixes added to the ones already asked for (a section's same action once: the later amount wins). */
export function mergeFixes(before, more) {
  const out = [...before]
  for (const f of more) {
    const at = out.findIndex((o) => o.sectionId === f.sectionId && o.action === f.action)
    if (at >= 0) out[at] = f
    else out.push(f)
  }
  return out
}
