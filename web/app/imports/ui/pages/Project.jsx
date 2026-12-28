// /projects/:projectId/:folderId? — one project (a drive) or a folder in it: its slates with the same
// cards, live still pictures, search and paging as My slates, its folders, Share, and the Recipes tab
// where enterprise code runs and recipes are on. /p/:accessKey (a drive's link) lands here with ?p=, and every
// address inside the project keeps it (projectPath).
// A phone views a project: it opens slates and changes nothing (projectAbilities with phone).
//
// On a narrow screen (a phone, or a window under 900px) the tree would take the slates' room: one button names the folder
// you are in and opens the same tree over the page (ProjectFolderPanel); the rest has the full width.
//
// Folders (2026-11-30): the folder tree on the left (hidden by choice, never on a narrow screen), breadcrumbs
// always, both pinned while the page scrolls as one column (and it scrolls by itself near its top
// and bottom edges while dragging, the tree too, so every folder is reachable from any slate), the
// folders here as tiles or rows, Grid / List / Large views and the sort (kept per person
// per project: projects.view.set; ?view= and ?sort= in the address win), selecting slates (click,
// shift-click, Ctrl or Cmd+A), dragging them (or a folder) onto a folder, a tree row or a crumb, and
// Move to… (a card's menu, the selection's button or M) as the keyboard's way to do the same. Every
// move says what it did in a snackbar with Undo and to screen readers. Auto-organize with the agent
// proposes a folder tree that a person keeps or not (OrganizeDialog). There is no "Move slates here":
// slates come in by drag and drop, or a slate's Move to project… or Move to folder… (owner, 2026-11-30).
// Owner, 2026-11-30 ("no where do i know that i can drag and drop these until i start, and once i start i
// don't know where to drop it"): cards and rows show a grab cursor and a handle; a hint says so until the
// person has moved a slate once (kept on them, profile.projectsDragLearned); while dragging every place
// that takes it lights up, the rest dim, and a Move to… strip of big drop zones (the root, top-level and
// recent folders) is pinned at the top; the start and the drop are said to screen readers. The tree is
// the one way to see folders (with New folder in its header); the controls are one toolbar row.
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from '../router'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Snackbar from '@mui/material/Snackbar'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import { useAtomValue } from 'jotai'
import DisplaySlates from '../components/DisplaySlates'
import EmptyState from '../components/EmptyState'
import VerifyEmailPanel from '../components/teams/VerifyEmailPanel'
import AppPage from '../common/AppPage'
import EnterpriseSlot from '../common/EnterpriseSlot'
import usePhoneView from '../common/usePhoneView'
import projectsApi from '../../api/client/projects'
import { useProjectLiveRole } from '../../api/client/projectSlateChanges'
import { enterpriseSlots } from '../../api/client/enterprise-slots.mjs'
import ProjectHeader from '../components/projects/ProjectHeader'
import ProjectFolders, { MoveHint, ProjectCrumbs } from '../components/projects/ProjectFolders'
import ProjectTree from '../components/projects/ProjectTree'
import ProjectFolderPanel, { ProjectFolderButton } from '../components/projects/ProjectFolderPanel'
import ProjectViewBar from '../components/projects/ProjectViewBar'
import MoveToFolderDialog from '../components/projects/MoveToFolderDialog'
import OrganizeDialog from '../components/projects/OrganizeDialog'
import ProjectShareDialog from '../components/projects/ProjectShareDialog'
import CoursePanel from '../components/projects/CoursePanel'
import { useProjectsChanged } from '../components/projects/useProjects'
import { currentDrag, startDrag, subscribeDrag } from '../components/projects/projectDrag'
import {
  DRAG_LEARNED_FIELD, ROLE_RANK, canDropFolder, canDropSlates, canNestUnder, childFolders, dragStartWords, folderPath, pushRecent, mayMoveSlate, githubReturnNote, mergeView, movedWords, newSlatePath, projectAbilities, projectEmptyState,
  projectErrorWords, projectPath, reorganizedWords, selectSlates, undoneWords,
} from '../components/projects/projectsModel.mjs'
import { projectsVersion } from '../jotai/atoms'

const ASK_AGAIN_MS = 800

const brief = (slate) => ({ shareId: slate.shareId, userId: slate.userId, projectId: slate.projectId, name: slate.options?.name || 'Untitled slate' })

export default function Project() {
  const { projectId, folderId = null } = useParams()
  const [params, setParams] = useSearchParams()
  const linkKey = params.get('p') || null
  const history = useNavigate()
  const phone = usePhoneView()
  const narrowWindow = useMediaQuery(useTheme().breakpoints.down('md'), { noSsr: true })
  const narrow = phone || narrowWindow
  // The open folder panel is a step in the browser's history, so Back closes it before it leaves the page; closing it any
  // other way takes that step back, so none is left over. One step at a time: two quick Escapes never leave the page.
  const location = useLocation()
  const foldersOpen = location.state?.foldersOpen === true
  const folderButton = useRef(null)
  const stepping = useRef(false)
  const openFolders = () => {
    if (stepping.current || foldersOpen) return
    stepping.current = true
    history({ pathname: location.pathname, search: location.search, hash: location.hash }, { state: { ...location.state, foldersOpen: true } })
  }
  const closeFolders = () => {
    if (stepping.current || !foldersOpen) return
    stepping.current = true
    history(-1)
  }
  useEffect(() => { stepping.current = false }, [location.key])
  useEffect(() => { if (!narrow) closeFolders() }, [narrow, foldersOpen])
  const version = useAtomValue(projectsVersion)
  const changed = useProjectsChanged()
  const [answer, setAnswer] = useState(null)
  const [failed, setFailed] = useState('')
  const [tries, setTries] = useState(0)
  // it opens once their address is confirmed (projects.waitsFor): { address }. confirmed: then it is asked for again
  const [waits, setWaits] = useState(null)
  const confirmed = useTracker(() => Meteor.user()?.emails?.[0]?.verified === true, [])
  const asked = params.get('tab')
  const [chosenTab, setTab] = useState(['recipes', 'course', 'files', 'slates'].includes(asked) ? asked : null)
  // The Recipes tab exists only where enterprise code fills it: anywhere else the page is its slates.
  const recipesHere = useSyncExternalStore(enterpriseSlots.subscribe, () => Boolean(enterpriseSlots.get('project.recipes')))
  // A project that is a course (Slatebox Learn) opens on its Course tab, its slates under Files; in a folder, on its slates.
  const hasCourse = Boolean(answer?.drive?.course)
  const ownRole = answer?.ownRole || null
  const tab = chosenTab === 'recipes' && recipesHere && ownRole ? 'recipes'
    : hasCourse && (chosenTab === 'course' || (!chosenTab && !folderId)) ? 'course' : 'slates'
  const [sharing, setSharing] = useState(false)
  const [listKey, setListKey] = useState(0)
  const [view, setView] = useState(null)
  const [selected, setSelected] = useState([])
  const anchor = useRef(null)
  const pageSlates = useRef(new Map())
  const [moveWhat, setMoveWhat] = useState(null)
  const [organizing, setOrganizing] = useState(false)
  const [notice, setNotice] = useState(null)
  const [spoken, setSpoken] = useState('')
  const saveTimer = useRef(null)
  const userId = Meteor.userId()
  // the hint shows until this person has moved a slate once, anywhere (kept on their profile)
  const learned = useTracker(() => Boolean(Meteor.user()?.profile?.projectsDragLearned), [])
  const [recent, setRecent] = useState([])

  // ownRole: what they may do to the project. By its link they look, and open its slates at the link's role; the project
  // itself (folders, new slates in it, its course, its recipes) the server lets nobody change by a link.
  // roleUnknown: the server could not say (asked twice). A manager's or owner's role is never a link's, so it is theirs;
  // otherwise what this page last knew of them here stands.
  const knownRole = useRef()
  const load = async () => {
    const at = folderId || projectId
    const own = () => projectsApi.ownRole({ projectId: at }).then((role) => ({ role }))
    const again = () => new Promise((resolve) => { setTimeout(resolve, ASK_AGAIN_MS) }).then(own)
    const [got, asked] = await Promise.all([
      projectsApi.get({ projectId: at, ...(linkKey && { linkKey }) }),
      linkKey ? own().catch(again).catch(() => ({ unknown: true })) : null,
    ])
    const role = got.drive.role || got.project?.role || null
    if (!linkKey) return { ...got, ownRole: role }
    if (!asked.unknown) knownRole.current = asked.role
    const theirs = ROLE_RANK[role] >= ROLE_RANK.manager ? role : knownRole.current
    return { ...got, ownRole: theirs || null, roleUnknown: theirs === undefined }
  }
  useEffect(() => {
    let live = true
    setFailed('')
    load().then((a) => {
      if (!live) return
      setAnswer(a)
      setView((had) => had || mergeView(a.view, window.location.search))
      setWaits(null)
    }, async (e) => {
      const waiting = (e?.error || e?.code) === 'not_found' && !linkKey ? await Meteor.callAsync('projects.waitsFor', { projectId: folderId || projectId }).catch(() => null) : null
      if (live) { setAnswer(null); setWaits(waiting); setFailed(projectErrorWords(e)) }
    })
    return () => { live = false }
  }, [projectId, folderId, linkKey, version, tries])
  // confirmed here or in another tab: the share is theirs a moment later
  useEffect(() => {
    if (!waits || !confirmed) return undefined
    const timer = setTimeout(() => setTries((n) => n + 1), ASK_AGAIN_MS)
    return () => clearTimeout(timer)
  }, [waits, confirmed])
  // Their role changed while the page is open (someone shared it with them otherwise, or no longer): the project is asked
  // for again, so the page offers what they may do now.
  const liveRole = useProjectLiveRole(folderId || projectId, linkKey)
  const seenRole = useRef(undefined)
  useEffect(() => { seenRole.current = undefined }, [projectId, folderId])
  useEffect(() => {
    if (liveRole === undefined) return
    if (seenRole.current !== undefined && seenRole.current !== liveRole) { changed(); setListKey((k) => k + 1) }
    seenRole.current = liveRole
  }, [liveRole])
  // a new folder or project starts with nothing selected
  useEffect(() => { setSelected([]); anchor.current = null }, [projectId, folderId])

  const drive = answer?.drive
  const recentKey = drive && userId ? `sb-project-recent:${userId}:${drive._id}` : null
  useEffect(() => {
    if (!recentKey) return
    try { setRecent(JSON.parse(window.localStorage.getItem(recentKey) || '[]')) } catch { setRecent([]) }
  }, [recentKey])
  const rememberPlace = (targetId) => setRecent((had) => {
    const next = pushRecent(had, targetId)
    try { if (recentKey) window.localStorage.setItem(recentKey, JSON.stringify(next)) } catch { /* private mode */ }
    return next
  })
  // a drag starting is said to screen readers (the drop is said by the move)
  useEffect(() => subscribeDrag(() => { const what = currentDrag(); if (what) say(dragStartWords(what)) }), [])
  const folders = answer?.folders || []
  const role = drive ? (drive.role || answer?.project?.role || null) : null
  const abilities = projectAbilities(ownRole, { phone })
  const canTidy = Boolean(drive) && !phone && !linkKey && abilities.moveOwnSlates

  // A view chosen is kept for this person (debounced), and the address's ?view= ?sort= give way to it.
  const chooseView = useCallback((next) => {
    setView(next)
    if (params.get('view') || params.get('sort') || params.get('dir')) {
      params.delete('view'); params.delete('sort'); params.delete('dir')
      setParams(params, { replace: true })
    }
    if (!drive || !userId || linkKey) return
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      projectsApi.setView({ projectId: drive._id, view: next.view, sort: next.sort, dir: next.dir, tree: next.tree, nested: next.nested }).catch(() => {})
    }, 500)
  }, [drive?._id, userId, linkKey, params])

  // The Course tab is the project's "Course path" view, kept for this person like the others (projects.view.set).
  const chooseTab = (next) => {
    setTab(next === 'slates' && hasCourse ? 'files' : next)
    if (hasCourse && drive && userId && !linkKey && (next === 'course' || next === 'slates')) {
      projectsApi.setView({ projectId: drive._id, view: next === 'course' ? 'path' : (view?.view || 'grid') }).catch(() => {})
    }
  }
  const say = (text) => { setSpoken(''); setTimeout(() => setSpoken(text), 30) }
  const nameOfPlace = (id) => (id === drive?._id ? drive.name : folders.find((f) => f._id === id)?.name || 'the folder')

  // Moving slates within this project: all or none; Undo sends each back where it was, if still there.
  async function moveSlatesTo(targetId, slates) {
    const answer2 = await projectsApi.moveSlates({ projectId: drive._id, moves: slates.map((s) => ({ shareId: s.shareId, projectId: targetId })) })
    const moved = (answer2.slates || []).filter((s) => s.moved)
    const words = movedWords(moved.length, nameOfPlace(targetId), moved.length === 1 ? slates.find((s) => s.shareId === moved[0].shareId)?.name : '')
    if (moved.length) {
      rememberPlace(targetId)
      if (!learned) Meteor.users.updateAsync({ _id: userId }, { $set: { [DRAG_LEARNED_FIELD]: true } }).catch(() => {})
    }
    setNotice({ text: words, undo: moved.length ? { kind: 'slates', moves: moved.map((s) => ({ shareId: s.shareId, projectId: s.from, from: s.projectId })) } : null })
    say(words)
    setSelected([])
    changed()
  }
  async function moveFolderTo(targetId, folder) {
    const from = folder.parentId
    await projectsApi.update({ projectId: folder._id, parentId: targetId })
    rememberPlace(targetId)
    const words = `Moved the folder ${folder.name} to ${nameOfPlace(targetId)}.`
    setNotice({ text: words, undo: { kind: 'folder', folderId: folder._id, parentId: from } })
    say(words)
    changed()
  }
  async function undo() {
    const last = notice?.undo
    setNotice(null)
    if (!last) return
    try {
      if (last.kind === 'slates') await projectsApi.moveSlates({ projectId: drive._id, moves: last.moves })
      else if (last.kind === 'folder') await projectsApi.update({ projectId: last.folderId, parentId: last.parentId })
      else if (last.kind === 'organize') await projectsApi.organize.undo({ proposalId: last.proposalId })
      say('Undone.')
      setNotice({ text: 'Undone.', undo: null })
      changed()
    } catch (e) {
      setNotice({ text: projectErrorWords(e), undo: null })
    }
  }

  // What a drop target takes: slates by the server's rule, folders by a manager within the depth cap.
  const judge = useCallback((targetId, what) => (what.kind === 'folder'
    ? canDropFolder({ folder: what.folder, targetId, folders, driveId: drive?._id, role, phone })
    : canDropSlates({ slates: what.slates, userId, role, targetId, phone })), [folders, drive?._id, role, phone, userId])
  const onDropItem = useCallback((targetId, what) => {
    const run = what.kind === 'folder' ? moveFolderTo(targetId, what.folder) : moveSlatesTo(targetId, what.slates)
    run.catch((e) => { const words = projectErrorWords(e); setNotice({ text: words, undo: null }); say(words) })
  }, [drive?._id, folders])

  // Dragging a selected card drags the selection; any other card drags itself.
  const onDragSlates = useCallback((event, slate) => {
    const list = selected.includes(slate.shareId) ? selected.map((id) => pageSlates.current.get(id)).filter(Boolean) : [slate]
    startDrag(event, { kind: 'slates', slates: list.map(brief) })
  }, [selected])
  const onSelect = useCallback((shareId, { shift = false } = {}) => {
    const order = [...pageSlates.current.keys()]
    setSelected((had) => selectSlates({ order, selected: had, shareId, shift, anchor: anchor.current }))
    if (!shift) anchor.current = shareId
  }, [])
  const openMove = (slates) => setMoveWhat({ kind: 'slates', slates: slates.map(brief) })

  // M opens Move to… for the selection (not while typing).
  useEffect(() => {
    if (!canTidy) return undefined
    const onKey = (event) => {
      if (event.key !== 'm' && event.key !== 'M') return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // typing in a field, never a checkbox: Space on a slate's box then M is the keyboard way
      if (event.target?.closest?.('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (!selected.length) return
      event.preventDefault()
      openMove(selected.map((id) => pageSlates.current.get(id)).filter(Boolean))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canTidy, selected])

  const folderLabel = useMemo(() => (drive ? (id) => folderPath(drive, folders, id) : null), [drive, folders])

  if (failed && waits) {
    return <AppPage title="Confirm your address"><VerifyEmailPanel lead={`Confirm ${waits.address} to open this project.`} back={`/projects/${projectId}${folderId ? `/${folderId}` : ''}${chosenTab ? `?tab=${chosenTab}` : ''}`} /></AppPage>
  }
  if (failed) {
    return <AppPage><EmptyState variant="lost" title="This project isn’t here" body={failed} action={{ label: 'Open Projects', to: '/projects' }} /></AppPage>
  }
  if (!drive || !view) return <AppPage><Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Opening the project" /></Box></AppPage>

  const here = answer.project || drive
  const listId = folderId || drive._id
  const refresh = () => setListKey((k) => k + 1)
  const empty = projectEmptyState({ abilities, folder: Boolean(folderId) })
  const githubNote = githubReturnNote(params.toString())
  const showTree = view.tree && !narrow
  // narrow, with folders to show: the folder button, and the tree in a panel. With none: New folder, for who may make one.
  const folderPanel = narrow && folders.length > 0
  const showFolders = !showTree && !folderPanel && (!narrow || abilities.createFolder)
  const hasSubfolders = childFolders(folders, listId).length > 0
  const treeProps = {
    drive, folders, folderId, judge, onDropItem,
    canMoveFolders: abilities.moveFolder,
    onNewFolder: abilities.createFolder && canNestUnder(here) ? async (name) => { await projectsApi.create({ name, parentId: listId }); changed() } : null,
    onOpen: (id) => history(projectPath(drive._id, id, linkKey)),
  }
  const folderProps = {
    drive, folders, folderId, linkKey, abilities, slateCount: here.slateCount, view: view.view, judge, onDropItem,
    onMoveFolder: (folder) => setMoveWhat({ kind: 'folder', folder }),
    onChanged: refresh,
    onLeaveFolder: (parentId) => history(projectPath(drive._id, parentId, linkKey)),
  }
  const header = (
    <>
      <ProjectHeader drive={drive} here={here} role={role} ownRole={ownRole} abilities={abilities} tab={tab} onTab={chooseTab} linkKey={linkKey}
        onShare={() => setSharing(true)} onChanged={refresh} folderNamed={folderPanel && tab === 'slates'}
        onAddedFromLibrary={linkKey || phone ? null : (made) => { setNotice({ text: made.words }); say(made.words); changed(); refresh() }} />
      {answer.roleUnknown && (
        <Alert severity="info" sx={{ my: 1, alignItems: 'center', '& .MuiAlert-action': { pt: 0 } }} data-role-unknown=""
          action={<Button color="inherit" size="small" onClick={() => setTries((n) => n + 1)}>Try again</Button>}>
          This page could not load fully, so some buttons may be missing.
        </Alert>
      )}
      {githubNote && (
        <Alert severity={githubNote.severity} sx={{ my: 1 }} data-github-returned="" onClose={() => { params.delete('github'); setParams(params, { replace: true }) }}>{githubNote.text}</Alert>
      )}
    </>
  )
  const emptyNode = (
    <EmptyState variant="empty" title={empty.title} body={empty.body}>
      {empty.actions.map((a) => (
        <Button key={a.id} variant="contained" disableElevation size="large" sx={{ borderRadius: 6, px: 3 }} onClick={() => history(newSlatePath(listId))}>{a.label}</Button>
      ))}
      {/* Add a recipe: only where enterprise code runs and recipes are on (renders nothing elsewhere). */}
      {empty.recipes && <EnterpriseSlot name="project.addRecipe" projectId={drive._id} role={ownRole} onAdded={() => setTab('recipes')} />}
    </EmptyState>
  )

  return (
    <>
      {tab === 'slates' ? (
        <Box role="tabpanel" id="project-panel-slates" aria-labelledby="project-tab-slates" sx={{ height: '100%' }} data-project-page={drive._id}>
          <DisplaySlates key={`${listId}:${listKey}`} type="project" projectId={listId} linkKey={linkKey} projectRole={ownRole} linkOnly={Boolean(linkKey) && !ownRole} linkRole={linkKey ? role : null} projectSharedByLink={Boolean(drive.sharedByLink)}
            projectView={view}
            selectedIds={selected}
            onSelect={onSelect}
            // Ctrl/Cmd+A selects the slates on the page this person may move (an editor's own, a manager's all)
            onSelectAll={canTidy ? (order) => setSelected(order.filter((id) => mayMoveSlate(pageSlates.current.get(id), { userId, role }))) : null}
            canSelect={canTidy}
            onDragSlates={canTidy ? onDragSlates : null}
            onMoveToFolder={canTidy ? (slate) => openMove([slate]) : null}
            onSlatesLoaded={(list) => {
              pageSlates.current = new Map(list.map((slate) => [slate.shareId, slate]))
              setSelected((had) => had.filter((id) => pageSlates.current.has(id)))
            }}
            folderLabel={folderLabel}
            aside={showTree ? <ProjectTree {...treeProps} onHide={() => chooseView({ ...view, tree: false })} /> : null}
            toolbarWhenEmpty={!narrow || hasSubfolders}
            header={(
              <>
                {header}
                {/* pinned: a direct child of the page's scrolling column (DisplaySlates), so it sticks all the way down */}
                {(!narrow || folderPanel) && (
                  <ProjectCrumbs drive={drive} folders={folders} folderId={folderId} linkKey={linkKey} judge={judge} onDropItem={onDropItem}
                    hint={canTidy && !learned} recent={recent} tree={showTree}
                    place={folderPanel ? (
                      <>
                        <ProjectFolderButton buttonRef={folderButton} open={foldersOpen} onOpen={openFolders}
                          name={folderId ? folders.find((f) => f._id === folderId)?.name || here.name : 'Whole project'} path={folderId ? folderPath(drive, folders, folderId) : drive.name} />
                        <ProjectFolders {...folderProps} tiles={false} compact />
                      </>
                    ) : null} />
                )}
                {folderPanel && canTidy && !learned && here.slateCount > 0 && <MoveHint />}
                {/* folder tiles only where neither the tree nor its button shows (the tree hidden by choice): one way to see folders */}
                {showFolders && <ProjectFolders {...folderProps} />}
              </>
            )}
            toolbar={(
              <>
                {showTree && <ProjectFolders {...folderProps} tiles={false} />}
                <ProjectViewBar view={view} onView={chooseView} phone={phone} inline narrow={narrow} showNested={!narrow || hasSubfolders}
                  showTreeToggle={!view.tree && !narrow} onShowTree={() => chooseView({ ...view, tree: true })}
                  canOrganize={!linkKey && abilities.createFolder} onOrganize={() => setOrganizing(true)}
                  selected={selected.length}
                  onMoveSelected={() => openMove(selected.map((id) => pageSlates.current.get(id)).filter(Boolean))}
                  onClearSelection={() => setSelected([])} />
              </>
            )}
            empty={emptyNode} />
        </Box>
      ) : tab === 'course' ? (
        <AppPage data-project-page={drive._id}>
          {header}
          <Box role="tabpanel" id="project-panel-course" aria-labelledby="project-tab-course">
            <CoursePanel drive={drive} linkKey={linkKey} mayEdit={(ROLE_RANK[ownRole] ?? 0) >= ROLE_RANK.editor} onChanged={changed} />
          </Box>
        </AppPage>
      ) : (
        <AppPage data-project-page={drive._id}>
          {header}
          <Box role="tabpanel" id="project-panel-recipes" aria-labelledby="project-tab-recipes">
            <EnterpriseSlot name="project.recipes" projectId={drive._id} project={drive} role={ownRole} />
          </Box>
        </AppPage>
      )}
      {folderPanel && tab === 'slates' && <ProjectFolderPanel {...treeProps} open={foldersOpen} onClose={closeFolders} buttonRef={folderButton}
        onOpen={(id) => history(projectPath(drive._id, id, linkKey), { replace: foldersOpen })} />}
      {abilities.share && <ProjectShareDialog open={sharing} drive={drive} role={role} onClose={() => setSharing(false)} />}
      {canTidy && (
        <MoveToFolderDialog open={Boolean(moveWhat)} drive={drive} folders={folders} what={moveWhat} userId={userId} role={role}
          onClose={() => setMoveWhat(null)}
          onCreateFolder={abilities.createFolder ? async (name, parentId) => projectsApi.create({ name, parentId }) : null}
          onMove={async (targetId) => {
            if (moveWhat.kind === 'folder') await moveFolderTo(targetId, moveWhat.folder)
            else await moveSlatesTo(targetId, moveWhat.slates)
            setMoveWhat(null)
          }} />
      )}
      {canTidy && abilities.createFolder && (
        <OrganizeDialog open={organizing} drive={drive} folders={folders} folderId={folderId} folderName={here.name}
          onClose={() => setOrganizing(false)}
          onApplied={(done) => {
            const words = reorganizedWords(done.applied)
            setNotice({ text: words, undo: { kind: 'organize', proposalId: done.proposalId }, long: true })
            say(words)
            changed()
            refresh()
          }}
          onUndone={(answer) => { say(undoneWords(answer?.undone)); changed(); refresh() }} />
      )}
      <Snackbar open={Boolean(notice)} onClose={(e, reason) => { if (reason !== 'clickaway') setNotice(null) }} autoHideDuration={notice?.long ? 20000 : 8000}
        message={notice?.text} data-project-notice=""
        action={notice?.undo ? <Button color="inherit" size="small" onClick={undo}>Undo</Button> : null} />
      <Box aria-live="polite" role="status" data-project-live="" sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{spoken}</Box>
    </>
  )
}
