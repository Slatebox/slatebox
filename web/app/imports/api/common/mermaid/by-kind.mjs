// The colors of a diagram an outside agent draws from Mermaid on a new slate, where it chose none: one for each kind of
// step, as its shape says it (a question, where it starts and ends, what stores something, any other step); for a plan with
// dates one for each of its sections; for a mind map one for each branch, strong on the branch and pale on what hangs from
// it. A diagram that names a color anywhere, a team with a look of its own and a person's own import stay as they are.
// Pure: the model is not changed. scripts/mermaid-by-kind.test.mjs
const look = (fill, stroke, color = '#1f2430') => Object.freeze({ fill, stroke, color })
const KINDS = Object.freeze({ step: look('#dbe9fd', '#4a7cc9'), question: look('#fdeea6', '#a8842a'), end: look('#d5f0df', '#33895a'), store: look('#e8e0fa', '#7a5bbd') })
const KIND_OF = { diamond: 'question', hexagon: 'question', stadium: 'end', circle: 'end', doublecircle: 'end', cylinder: 'store' }
// strong with white words on it (4.5 to 1 or more), pale with dark words
const BRANCHES = Object.freeze([['#1f7a4d', '#dff3e7'], ['#1f5fbf', '#dfeafc'], ['#a8480f', '#fde8d9'], ['#6a3fb5', '#ebe3fa'], ['#8a6100', '#fdf0c4'], ['#a82560', '#fbe0eb'], ['#0f6f7d', '#dbf1f4']])
const ROOT = look('#22282b', '#22282b', '#ffffff')
// the letters of a map's middle, of its branches (a phone can show both whole and readable: first-view.mjs) and of the rest
const MIDDLE = 40, BRANCH = 36, IDEA = 24

const chosen = (style) => Boolean(style && ['fill', 'stroke', 'color'].some((key) => style[key]))
const withStyle = (item, style) => ({ ...item, style: { ...item.style, ...style } })
const anyChosen = (item) => chosen(item.style) || Boolean(item.photo) || item.children.some(anyChosen)

export function coloredByKind(model) {
  if (model?.type === 'flowchart' && !model.asFrames) {
    if (!model.nodes.length || model.nodes.some((node) => chosen(node.style) || node.slateStyle)) return model
    return { ...model, nodes: model.nodes.map((node) => withStyle(node, KINDS[KIND_OF[node.shape] ?? 'step'])) }
  }
  if (model?.type === 'gantt' && model.sections?.length > 1 && !model.tasks.some((task) => chosen(task.style))) {
    const place = new Map(model.sections.map((section, i) => [section.id, BRANCHES[i % BRANCHES.length]]))
    return { ...model, tasks: model.tasks.map((task) => { const [strong, light] = place.get(task.section) ?? BRANCHES[0]; return withStyle(task, look(light, strong)) }) }
  }
  if (model?.type === 'mindmap' && model.root && !anyChosen(model.root)) {
    const pale = (item, [strong, light]) => ({ ...withStyle(item, look(light, strong)), letters: IDEA, children: item.children.map((child) => pale(child, [strong, light])) })
    return { ...model, root: { ...withStyle(model.root, ROOT), letters: MIDDLE, children: model.root.children.map((child, i) => {
      const [strong, light] = BRANCHES[i % BRANCHES.length]
      return { ...withStyle(child, look(strong, strong, '#ffffff')), letters: BRANCH, children: child.children.map((item) => pale(item, [strong, light])) }
    }) } }
  }
  return model
}
