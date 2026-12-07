import { provenanceRecord, recordView } from '../web/app/imports/api/common/infographics/model.mjs'
// Stand-ins the infographic tests share (scripts/infographic-*.test.mjs): AppA's compiler (until it lands, a note per
// section, a card that overlaps the next until reflowed), models that answer in turn, and the frame. Not a test file.
export const FRAME = { x: 0, y: 0, w: 1080, h: 1350 }

/** A tool call as req() returns one (the SDK shape). */
export const call = (name, args) => ({ toolCall: { name, arguments: args } })

/** A stand-in for AppA's compiler: one note per section, a card that overlaps the next until reflowed. */
export function fakeCompiler() {
  const calls = []
  const compileOne = (content, options) => {
    calls.push(options)
    const reflowed = (options.fixes || []).some((f) => f.action === 'reflow')
    const boxes = content.sections.map((s, i) => ({ noteRef: `${s.id}.card`, role: 'card', sectionId: s.id, box: { x: 60, y: 60 + i * (reflowed ? 300 : 150), w: 900, h: 200 }, text: s.heading || s.kind, fontSize: 20 }))
    return {
      operations: [
        ...content.sections.map((s, i) => ({ kind: 'add_nodes', count: 1, ids: [`${options.styleId}-${s.id}`], text: s.heading || s.kind, x: 60, y: 60 + i * 300, width: 900, height: 200, style: { role: 'card', part: { section: s.id, slot: 'card' } } })),
        { kind: 'update_slate', changes: { infographic: 'filled by the caller' } },
      ],
      // v2 (native slates): inert provenance; where the compile placed things is `placed`
      record: provenanceRecord({ content, look: { styleId: options.styleId, layout: options.layout, frame: options.frame, seed: options.seed ?? 1, box: { ...FRAME, x: options.origin?.x ?? 0, y: options.origin?.y ?? 0 } }, builtAt: options.builtAt, hero: options.hero, prompts: options.prompts }),
      placed: { frame: { preset: options.frame, box: { ...FRAME, x: options.origin?.x ?? 0, y: options.origin?.y ?? 0 } }, sections: Object.fromEntries(content.sections.map((s, i) => [s.id, { groupId: `g-${s.id}`, box: { x: 60, y: 60 + i * 300, w: 900, h: 200 } }])) },
      boxes,
      problems: [],
    }
  }
  return {
    calls,
    compile: compileOne,
    // a re-layout from facts: the slate's placed notes out, the page drawn again (compile.mjs relayout)
    relayout: (slate, { sectionIds } = {}) => {
      const view = recordView(slate)
      const compiled = compileOne(view.content, { styleId: view.styleId, layout: view.layout, frame: view.frame?.preset, seed: view.seed })
      const gone = (slate.nodes || []).map((n) => n.options).filter((o) => o?.sbPart?.section && (!sectionIds || sectionIds.includes(o.sbPart.section))).map((o) => o.id)
      return { operations: [...(gone.length ? [{ kind: 'delete_nodes', target: { ids: gone } }] : []), ...compiled.operations.filter((op) => op.kind !== 'update_slate')], compiled }
    },
    compileVariants: (content, options) => content.variants.map((v, i) => ({ ...compileOne(content, { ...options, styleId: v.styleId, layout: v.layout }), variantId: `v${i + 1}`, styleId: v.styleId, layout: v.layout })),
  }
}

/** Models that answer in turn; each request is kept. */
export function scriptedModel(answers) {
  const asked = []
  return {
    asked,
    ask: async (_principal, request, which) => {
      asked.push({ which, request })
      const next = answers.shift()
      if (!next) throw new Error(`no answer left for ${which}`)
      return typeof next === 'function' ? next(request) : next
    },
  }
}

