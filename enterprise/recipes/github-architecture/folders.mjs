// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Where Living architecture keeps each slate in its project: a folder tree that mirrors the
// repositories (owner, 2026-11-30: "for arch diagrams, i'd think this would resemble the folder
// structure in github"). Pure: from a repository's model, the folder path of each slate it keeps.
//   - one folder per repository, named by its short name ("slatebox"): it holds "Modules — repo" and
//     "API surface — repo" (the service map and what changed stay at the top of the project);
//   - each module's drill-down goes in the folder of its parent directory: web/app/server in
//     slatebox › web/app;
//   - a chain of folders that each hold only one folder becomes one folder ("web/app"), and a folder
//     that would hold one slate and no folders is merged into its parent, as a code host shows a tree;
//   - at most 3 levels below the repository's folder (4 below the project, inside the project's 6);
//     anything deeper is the deepest folder's name joined with "/".
// Each folder has a stable key (repo:<owner/name>/<path>), so the recipe finds it again by key even
// after a person renames it (projects ensureManagedFolder), and never by its name.

export const REPO_FOLDER_LEVELS = 3

const shortName = (repo) => String(repo || '').split('/').filter(Boolean).pop() || String(repo || 'repository')
const repoKey = (repo) => `repo:${repo}`
const parentDir = (path) => {
  const parts = String(path || '').split('/').filter(Boolean)
  return parts.slice(0, -1)
}

/**
 * The folders of one repository's slates.
 *   m  the repository's model: { repo, modules: [{ key, path, drill }], drills: { [key]: … } }
 * → { repo: [{ key, name }], drill: Map(moduleKey → [{ key, name }, …]) }  each a path from the project down
 */
export function repoFolders(m) {
  const top = { key: repoKey(m.repo), name: shortName(m.repo).slice(0, 120) }
  const drills = (m.modules || []).filter((mod) => mod.drill && m.drills?.[mod.key])
  // A tree of the drill-downs' parent directories: each node its child folders and its slates.
  const root = { segs: [], children: new Map(), slates: [] }
  for (const mod of drills) {
    let at = root
    for (const seg of parentDir(mod.path)) {
      if (!at.children.has(seg)) at.children.set(seg, { segs: [...at.segs, seg], children: new Map(), slates: [] })
      at = at.children.get(seg)
    }
    at.slates.push(mod.key)
  }
  // A folder that would hold one slate and no folders goes into its parent (repeat until none).
  const lift = (node) => {
    for (const [seg, child] of [...node.children]) {
      lift(child)
      if (!child.children.size && child.slates.length <= 1) {
        node.slates.push(...child.slates)
        node.children.delete(seg)
      }
    }
  }
  lift(root)
  // Folders: a chain of only one folder (no slates of its own) is one folder named "a/b".
  const out = new Map()
  const place = (node, path, level) => {
    for (const child of [...node.children.values()].sort((a, b) => (a.segs.at(-1) < b.segs.at(-1) ? -1 : 1))) {
      let at = child
      const names = [child.segs.at(-1)]
      while (at.children.size === 1 && !at.slates.length) {
        at = [...at.children.values()][0]
        names.push(at.segs.at(-1))
      }
      const folder = { key: `${top.key}/${at.segs.join('/')}`, name: names.join('/').slice(0, 120) }
      if (level >= REPO_FOLDER_LEVELS) {
        // the deepest level: everything below sits beside it, named by its path from here
        const flat = (node2, rel) => {
          const here = rel.length ? { key: `${top.key}/${node2.segs.join('/')}`, name: [folder.name, ...rel].join('/').slice(0, 120) } : folder
          for (const key of node2.slates) out.set(key, [...path, here])
          for (const grand of node2.children.values()) flat(grand, [...rel, grand.segs.at(-1)])
        }
        flat(at, [])
      } else {
        for (const key of at.slates) out.set(key, [...path, folder])
        place(at, [...path, folder], level + 1)
      }
    }
  }
  for (const key of root.slates) out.set(key, [top])
  place(root, [top], 1)
  return { repo: [top], drill: out }
}
