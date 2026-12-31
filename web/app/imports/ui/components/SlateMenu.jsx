/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Random } from 'meteor/random'
import { Meteor } from 'meteor/meteor'
import { useTheme } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import FileCopyIcon from '@mui/icons-material/FileCopy'
import DeleteIcon from '@mui/icons-material/Delete'
import LockOpenIcon from '@mui/icons-material/LockOpen'
import LockIcon from '@mui/icons-material/Lock'
import DriveFileMoveOutlinedIcon from '@mui/icons-material/DriveFileMoveOutlined'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import { useNavigate } from '../router'
import { courseBuilderLink } from '../../api/common/chat-intents/course.mjs'
import { useAtom } from 'jotai'
import MoreVertIcon from '@mui/icons-material/MoreVert'
import MenuItem from '@mui/material/MenuItem'
import Menu from '@mui/material/Menu'
import ListItemIcon from '@mui/material/ListItemIcon'
import confirmService from '../common/confirm'
import copySlate from '../../api/client/copySlate'
import { forgetOwnName } from '../../api/client/offlineDevice'
import CONSTANTS from '../../api/common/constants'

import MoveToProjectDialog from './projects/MoveToProjectDialog'
import { studentHere } from './billing/pay/pay-env'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { mayDeleteSlate, ROLE_RANK } from './projects/projectsModel.mjs'
import { copyAllowed } from '../../api/common/viewer-copy.mjs'
import { PICTURE_GOES } from '../../api/common/private-words.mjs'

import {
  globalMessage,
  slateRererender,
} from '../jotai/atoms'

// The menu on a slate in your own lists (My slates, Team slates, a project): make a copy, move it to a
// project, delete it, make it public or private. projectRole: the person's own role on the project the list
// shows (a manager moves any slate within it, and takes others' slates out). linkOnly: they are there by the project's link
// alone, which opens its slates; an edit link (linkRole) also lets them copy each. The rest is for a public slate, or their own.
// onMoveToFolder: on a project page, Move to folder… (another folder of the same project; the keyboard's
// way to do what dragging a card does). dragNote: whether it also says a card can be dragged (not on a narrow screen).
export default function SlateMenu({ slate, projectRole = null, linkOnly = false, linkRole = null, onMoveToFolder = null, dragNote = true }) {
  const theme = useTheme()
  const navigate = useNavigate()
  const [, setRerender] = useAtom(slateRererender)
  const [, setMessage] = useAtom(globalMessage)

  async function copy() {
    await copySlate(slate.shareId, { tell: setMessage })
    // causes rerender:
    setRerender(Random.id())
  }

  async function deleteSlate() {
    const result = await confirmService.show({
      theme,
      title: `Delete ${slate.options.name}?`,
      message: 'It goes to the trash. You can restore it there for 30 days.',
      actionItems: [{ key: 'delete', label: 'Delete', return: true }, { key: 'keep', label: 'Keep it', return: false }],
    })
    if (result) {
      try {
        await Meteor.callAsync(CONSTANTS.methods.slates.remove, {
          slateIds: [slate._id],
        })
        forgetOwnName(slate.shareId)
        setRerender(Random.id())
      } catch (err) {
        setMessage({
          visible: true,
          text: `Error deleting: ${err.reason || err.message}`,
          severity: 'error',
          autoHide: 60000,
        })
      }
    }
  }

  // Visibility changes through sharing, the same server function the Share dialog uses. The
  // link keeps the permission the owner chose for it; a slate with no link yet gets a view link.
  async function changeSlatePrivacy() {
    try {
      if (!slate.options.isPublic) await setPrivacy('public')
      else {
        const { AlsoTheLink, goPrivate } = await import('./links/goPrivate')
        // (said once: in the question when there is one, else with what was done)
        let picture = await Meteor.callAsync(CONSTANTS.methods.slateAccess.pictureGoes, slate._id).catch(() => false) === true ? PICTURE_GOES : ''
        const ask = (link, words) => {
          const said = [words, picture].filter(Boolean).join(' ')
          picture = ''
          return askAboutLink(AlsoTheLink, said)
        }
        const done = await goPrivate({ shareId: slate.shareId, ask, close: () => setPrivacy('private') })
        const text = done && [done.said, picture].filter(Boolean).join(' ')
        if (text) setMessage({ visible: true, text, severity: done.failed ? 'error' : 'info', autoHide: 10000 })
      }
    } catch (err) {
      setMessage({ visible: true, text: err.reason || 'Could not update sharing.', severity: 'error', autoHide: 60000 })
    }
  }

  async function askAboutLink(AlsoTheLink, words) {
    let off = true
    const goOn = await confirmService.show({
      theme,
      title: `Make ${slate.options.name || 'this slate'} private?`,
      message: <>{words}<AlsoTheLink defaultChecked onChange={(checked) => { off = checked }} /></>,
      actionItems: [{ key: 'private', label: 'Make private', return: true }, { key: 'cancel', label: 'Cancel', return: false }],
    })
    return goOn ? { off } : null
  }

  async function setPrivacy(type) {
    const grants = await Meteor.callAsync(CONSTANTS.methods.slateAccess.get, { id: slate._id })
    const link = grants.find((grant) => !grant.userId && ['public', 'unlisted'].includes(grant.type))
    await Meteor.callAsync(CONSTANTS.methods.slateAccess.configureLink, {
      slateId: slate._id,
      type,
      // a protected link keeps its role under guard.role (server/link-protection)
      permission: link?.guard?.role || link?.slateAccessPermissionId || 'READ',
    })
    setRerender(Random.id())
  }

  const [slateAnchorEl, setSlateAnchorEl] = React.useState(null)
  const [moving, setMoving] = React.useState(false)
  const signedIn = Boolean(Meteor.userId()) && !Meteor.user()?.isAnonymous
  const canMove = signedIn && (Meteor.userId() === slate.userId || (slate.projectId && (ROLE_RANK[projectRole] ?? 0) >= ROLE_RANK.manager))

  const reads = !linkOnly || Meteor.userId() === slate.userId || slate.options?.isPublic === true
  const byEditLink = linkOnly && (ROLE_RANK[linkRole] ?? 0) >= ROLE_RANK.editor
  const mayCopy = byEditLink || (reads && (!linkOnly || Meteor.userId() === slate.userId || copyAllowed(slate.options)))
  if (!mayCopy && !(reads && signedIn)) return null

  function showSlateMenu(e) {
    e.stopPropagation()
    setSlateAnchorEl(e.currentTarget)
  }

  function hideSlateMenu(e) {
    e.stopPropagation()
    e.preventDefault()
    setSlateAnchorEl(null)
  }

  return (
    <div>
      <>
          <IconButton
            aria-controls="slate-menu"
            aria-haspopup="true"
            aria-label={`Options for ${slate.options?.name || 'slate'}`}
            size="small"
            sx={{ color: 'text.secondary' }}
            onClick={(e) => {
              showSlateMenu(e)
            }}
          >
            <MoreVertIcon />
          </IconButton>
          <Menu
            id="slate-menu"
            anchorEl={slateAnchorEl}
            keepMounted
            open={Boolean(slateAnchorEl)}
            onClose={(e) => {
              hideSlateMenu(e)
            }}
          >
            {mayCopy && (
              <MenuItem
                onClick={(e) => {
                  hideSlateMenu(e)
                  copy()
                }}
              >
                <ListItemIcon>
                  <FileCopyIcon />
                </ListItemIcon>
                <Typography>Make a copy</Typography>
              </MenuItem>
            )}
            {onMoveToFolder && (
              <MenuItem
                data-move-to-folder-item=""
                onClick={(e) => {
                  hideSlateMenu(e)
                  onMoveToFolder()
                }}
              >
                <ListItemIcon>
                  <DriveFileMoveOutlinedIcon />
                </ListItemIcon>
                {/* the keyboard's way; the second line says the same can be done by dragging */}
                <Box>
                  <Typography>Move to folder…</Typography>
                  {dragNote && <Typography variant="caption" color="text.secondary" component="div" data-move-drag-note="">or drag it onto a folder</Typography>}
                </Box>
              </MenuItem>
            )}
            {canMove && (
              <MenuItem
                onClick={(e) => {
                  hideSlateMenu(e)
                  setMoving(true)
                }}
              >
                <ListItemIcon>
                  <DriveFileMoveOutlinedIcon />
                </ListItemIcon>
                <Typography>Move to project…</Typography>
              </MenuItem>
            )}
            {/* Make a course from this slate (team training): the course builder reads it; the slate is only read */}
            {reads && signedIn && !studentHere() && slate.shareId && (
              <MenuItem
                data-course-from-slate=""
                onClick={(e) => {
                  hideSlateMenu(e)
                  navigate(courseBuilderLink({ slate: true }, slate.shareId))
                }}
              >
                <ListItemIcon>
                  <SchoolOutlinedIcon />
                </ListItemIcon>
                <Typography>Make a course from this slate</Typography>
              </MenuItem>
            )}
            {/* A recipe that keeps this slate up to date, where recipes run (enterprise slot slate.makeRecipe) */}
            {signedIn && !linkOnly && slate.projectId && (
              <EnterpriseSlot name="slate.makeRecipe" slate={slate} editor={Meteor.userId() === slate.userId || (ROLE_RANK[projectRole] ?? 0) >= ROLE_RANK.editor} onPicked={hideSlateMenu} />
            )}
            {mayDeleteSlate({ userId: Meteor.userId(), slate, projectRole, linkOnly }) && (
                <MenuItem
                  onClick={async (e) => {
                    hideSlateMenu(e)
                    deleteSlate()
                  }}
                >
                  <ListItemIcon>
                    <DeleteIcon />
                  </ListItemIcon>
                  <Typography>Delete</Typography>
                </MenuItem>
              )}
            {Meteor.userId() === slate.userId && (
                <MenuItem
                  onClick={async (e) => {
                    hideSlateMenu(e)
                    changeSlatePrivacy()
                  }}
                >
                  <ListItemIcon>
                    {slate.options.isPublic ? <LockOpenIcon /> : <LockIcon />}
                  </ListItemIcon>
                  <Typography>
                    {slate.options.isPublic ? 'Make private' : 'Make public'}
                  </Typography>
                </MenuItem>
              )}
          </Menu>
          {canMove && (
            <MoveToProjectDialog open={moving} slate={slate} onClose={() => setMoving(false)}
              onMoved={() => { setMoving(false); setRerender(Random.id()) }} />
          )}
        </>
    </div>
  )
}
