/* eslint-disable no-underscore-dangle */
import React, { useMemo, useState, useEffect } from 'react'
import cloneDeep from 'lodash.clonedeep'
import { Meteor } from 'meteor/meteor'
import { createTheme, styled, useTheme } from '@mui/material/styles'
import { useAtom } from 'jotai'
import SwipeableDrawer from '@mui/material/SwipeableDrawer'
import EditIcon from '@mui/icons-material/Edit'
import DeleteIcon from '@mui/icons-material/Delete'
import CancelIcon from '@mui/icons-material/Cancel'
import DoneIcon from '@mui/icons-material/Done'
import WarningIcon from '@mui/icons-material/Warning'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import Tooltip from '@mui/material/Tooltip'
import { useTracker } from 'meteor/react-meteor-data'
import IconButton from '@mui/material/IconButton'
import Switch from '@mui/material/Switch'
import { Mention, MentionsInput } from 'react-mentions'
import { MENTION_DEFAULTS } from './mention-defaults.mjs'
import { mentionListStyle } from './mention-list-style.mjs'
import { mayEditComment, mayRemoveComment, removalQuestion } from './comment-rights.mjs'
import { commentCall, commentOptions, tryNames } from './comment-calls.mjs'
import { newSaveName } from '../../api/common/slate-save-patch.mjs'
import { draftKey, keepDraft, readDraft } from './comment-drafts.mjs'
import { COMMENT_ACCOUNT_WORDS, commentReturn } from './comment-account.mjs'
import { useSaveYourWork } from './saveYourWork'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Box from '@mui/material/Box'
import Grid from '@mui/material/Grid2'
import Container from '@mui/material/Container'
import Divider from '@mui/material/Divider'
import { commentParts } from './comment-links.mjs'
import { commentDisplayText, mentionedIds, mentionMembers, mentionSearch, needsGuestNames, notToldWords } from './comment-members.mjs'
import CONSTANTS from '../../api/common/constants'
import { Comments } from '../../api/common/models'

import { globalMessage } from '../jotai/atoms'

const StyledSwipeableDrawer = styled(SwipeableDrawer)(({ theme }) => ({
  '& .MuiDrawer-paper': {
    backgroundColor: theme.palette.primary.main,
    // the words on the drawer's own color, in light and dark (secondary text on primary was unreadable)
    color: theme.palette.primary.contrastText,
    height: '100vh',
    width: '300px',
  },
  '& .MuiDrawer-paper .MuiTypography-root': { color: 'inherit' },
  '& .MuiDrawer-paper .MuiTypography-caption': { opacity: 0.8 },
  // the switch, Go and Edit on the drawer's color too (a checked switch in primary vanished into it)
  '& .MuiDrawer-paper .MuiSwitch-switchBase.Mui-checked': { color: theme.palette.primary.contrastText },
  '& .MuiDrawer-paper .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: theme.palette.primary.contrastText, opacity: 0.6 },
  '& .MuiDrawer-paper .MuiButton-outlined': { color: 'inherit', borderColor: 'currentColor' },
  '& .MuiDrawer-paper .MuiIconButton-root': { color: 'inherit' },
}))

const StyledContent = styled('div')(({ theme }) => ({
  margin: theme.spacing(1),
}))

const StyledMentionsInput = styled(MentionsInput)(({ theme }) => ({
  // the drawer's ink: white on its green, dark on its gold (white words there could not be read)
  color: theme.palette.primary.contrastText,
  padding: '5px',
  // react-mentions lays the field over this box: as tall as the field at least, so Go stands under it, not on it
  boxSizing: 'border-box',
  minHeight: '80px',
  '& textarea': {
    color: theme.palette.primary.contrastText,
    minHeight: '80px',
    fontSize: '13pt',
  },
}))

// The app's own question (common/confirm), loaded when it is first asked.
async function askFirst(question) {
  const [{ default: confirmService }, { default: theme }] = await Promise.all([import('../common/confirm'), import('../common/muiThemes')])
  return await confirmService.show({ theme, ...question,
    actionItems: [{ key: 'keep', label: 'Keep it', return: false }, { key: 'remove', label: 'Remove', return: true }] }) === true
}

export default function CommentDrawer({
  shareId,
  // The slate's comment role (COMMENT or EDIT by its sharing): readers see comments, never post.
  canComment = true,
  // They may edit the slate: the Slatebox agent's replies are theirs to remove too (comment-rights.mjs).
  canEdit = false,
  // The project link's key the page was opened with (?p=), handed to each comment call.
  projectKey = null,
  // This slate's comments are kept from them: they came by a project's link for viewing (slates.open).
  commentsHidden = false,
  // The slate is this person's own.
  own = false,
  orgId,
  slateId,
  nodeId: onNote,
  // A comment being started: the place its bubble will have ({ x, y }). The bubble is on the slate once it is posted.
  draft: starting = null,
  onStarted,
  closeDrawer,
  open,
}) {
  // (a new comment's words are kept under a name of their own, whichever place it was started at)
  const nodeId = starting ? 'new' : onNote
  const [message, setMessage] = useAtom(globalMessage)
  const [editableComment, setEditableComment] = React.useState(null)
  const [comment, setComment] = React.useState('')
  const [posting, setPosting] = React.useState(false)
  const tryName = React.useRef(null)
  tryName.current ??= tryNames(newSaveName)
  const saveYourWork = useSaveYourWork()
  // Posting needs an account: a guest, or someone with no session, is asked to make one in the box's place.
  const user = useTracker(() => Meteor.user())
  const hasAccount = Boolean(user) && user.isAnonymous !== true
  const mayWrite = canComment && hasAccount
  const back = commentReturn({ pathname: globalThis.location?.pathname, projectKey })
  const byLink = projectKey ? { projectKey } : {}
  // whether they hold "Remove comments" in the slate's team, asked each time the drawer opens
  const [others, setOthers] = useState(false)
  const askOthers = () => (open && slateId && hasAccount ? Meteor.callAsync('comments.mayRemoveOthers', { slateId, ...byLink }) : Promise.resolve(false)).then((yes) => yes === true, () => false)
  useEffect(() => {
    let here = true
    setOthers(false)
    askOthers().then((yes) => { if (here) setOthers(yes) })
    return () => { here = false }
  }, [open, slateId, hasAccount, projectKey])
  // the words typed for this note and not posted yet (comment-drafts.mjs)
  const draft = draftKey({ userId: user?._id, slateId, nodeId })
  useEffect(() => { setComment(readDraft(draft)) }, [draft])
  const theme = createTheme()
  const listStyle = mentionListStyle(useTheme().palette)
  // The canvas mounts this drawer when a thread is first opened (later-parts.mjs): it draws closed once, then opens,
  // so it slides in as it always has (a drawer mounted open appears without its slide).
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])

  const updateComment = (e) => {
    const uc = cloneDeep(editableComment)
    uc.text = e.target.value
    setEditableComment(uc)
  }

  const renderUserSuggestion = (entry, search, highlightedDisplay) => (
    <>
      <Typography variant="body2">{highlightedDisplay}</Typography>
      {entry.cannot ? <Typography variant="caption" component="div" data-mention-cannot>Can't see the comments here</Typography> : null}
    </>
  )

  // Whom a mention would not tell (comment-members.mjs).
  const search = useMemo(() => mentionSearch(async (ids) =>
    (await Meteor.callAsync(CONSTANTS.methods.messages.mentionAccess, { slateId, ids, ...(projectKey && { projectKey }) }))?.cannot ?? []), [slateId, projectKey])

  // Synchronous: a tracker must give back the list itself (comment-members.mjs).
  const members = useTracker(() => {
    if (needsGuestNames(Meteor.user(), orgId, slateId)) {
      Meteor.subscribe(CONSTANTS.publications.orgUsersForGuest, { orgId, slateId })
    }
    return mentionMembers(Meteor.users.find({}).fetch(), Meteor.userId())
  }, [orgId, slateId])

  const comments = useTracker(() =>
    Comments.find({ nodeId }, { sort: { timestamp: -1 } }).fetch()
  )

  const resolveCommentSwitched = comments.every((c) => c.resolved)

  // Resolve and remove go through the registry (comments.resolve, comments.remove), as posting does.
  const comment$ = { call: (id, input) => Meteor.callAsync(id, input, ...commentOptions(id, projectKey)), setMessage }

  const resolveComments = async (e) => {
    const done = await commentCall(comment$, 'comments.resolve', { shareId, noteId: nodeId, resolved: e.target.checked }, 'The comments could not be resolved.')
    return done.ok
  }

  const deleteComment = async (c) => {
    const question = removalQuestion(c, { userId: Meteor.userId() })
    if (question && !await askFirst(question)) return
    const done = await commentCall(comment$, 'comments.remove', { shareId, commentId: c._id }, 'The comment could not be removed.')
    if (!done.ok) setOthers(await askOthers())
  }

  const handleCommentChange = (e) => {
    setComment(e.target.value)
    keepDraft(draft, e.target.value)
  }

  // Tells the people a saved comment names, on the server (messages.recreateMessagesForComment: mention-recipients.mjs).
  const tellNamed = async (commentId, text, mentioned) => {
    const answer = await Meteor.callAsync(CONSTANTS.methods.messages.recreateMessagesForComment, { commentId, text: commentDisplayText(text), ...byLink })
    if (!mentioned.length) return
    if (!answer) throw new Error('not told')
    if (answer.missed?.length) setMessage({ visible: true, text: notToldWords(answer.missed, text, Meteor.users.find({}).fetch()), severity: 'info' })
  }

  // one press at a time: a second one while the first is on its way posts nothing more
  const sending = React.useRef(false)
  const sendComment = async () => {
    if (sending.current) return
    sending.current = true
    setPosting(true)
    try { await postComment() } finally {
      sending.current = false
      setPosting(false)
    }
  }

  const postComment = async () => {
    if (comment.trim() !== '') {
      // Posted on the server (comments.add): the slate's comment role decides, and "@Slatebox …"
      // asks the Slatebox agent there, the same as from the API, MCP or exec.
      const sent = comment
      const start$ = { call: (id, input) => Meteor.callAsync(id, input, ...commentOptions(id, projectKey, tryName.current(sent))), setMessage }
      const done = starting
        ? await commentCall(start$, 'comments.start', { shareId, x: starting.x, y: starting.y, text: sent }, 'The comment could not be posted.')
        : await commentCall(comment$, 'comments.add', { shareId, noteId: nodeId, text: sent }, 'The comment could not be posted.')
      if (!done.ok) return
      // posted: only the words that were sent leave the box
      if (readDraft(draft) === sent) keepDraft(draft, '')
      setComment((now) => (now === sent ? '' : now))
      const posted = done.value
      if (starting) {
        // the same words said again later are another comment
        tryName.current = null
        onStarted?.(posted.noteId)
      }
      const commId = posted.commentId
      const mentioned = mentionedIds(sent)
      if (posted.agentNote) setMessage({ visible: true, text: posted.agentNote, severity: 'info' })
      if (mentioned.length) {
        try {
          await Meteor.callAsync(CONSTANTS.methods.comments.saveOwn, { commentId: commId, mentionedTeamMembers: mentioned, ...byLink })
          await tellNamed(commId, sent, mentioned)
        } catch {
          setMessage({ visible: true, text: 'The comment is posted, but the people it names could not be told.', severity: 'warning' })
        }
      }
    } else {
      setMessage({
        visible: true,
        text: `Oops, you forgot the comment`,
        severity: 'error',
        autoHide: 10000,
      })
    }
  }

  function editComment(c) {
    // console.log("editing comment", c);
    setEditableComment(c)
  }

  const saveEditableComment = async () => {
    const { _id: commentId, text } = editableComment
    const mentioned = mentionedIds(text)
    // refused (the comment role was taken back): said, and the words stay in the box
    const done = await commentCall({ call: (id, input) => Meteor.callAsync(id, input), setMessage }, CONSTANTS.methods.comments.saveOwn,
      { commentId, text, mentionedTeamMembers: mentioned, ...byLink }, 'The comment could not be saved.')
    if (!done.ok) return
    setEditableComment(null)
    // the old messages of this comment go, and the people it names now are told
    await tellNamed(commentId, text, mentioned).catch(() =>
      setMessage({ visible: true, text: 'The comment is saved, but the people it names could not be told.', severity: 'warning' }))
  }

  const discardEditableComment = () => {
    setEditableComment(null)
  }

  return (
    <StyledSwipeableDrawer
      anchor="right"
      open={mounted && Boolean(open)}
      onClose={(_event, reason) => {
        if (closeDrawer) {
          closeDrawer(reason)
        }
      }}
      onOpen={() => {}}
      disableBackdropTransition
      disableDiscovery={true}
      disableSwipeToOpen={true}
      ModalProps={{
        BackdropProps: {
          invisible: true,
        },
      }}
    >
      <StyledContent>
        <Container component="main" maxWidth="lg" disableGutters>
          <Grid container alignItems="center" justifyContent="space-between">
            <Grid size={12}>
              <Box m={2}>
                <Typography variant="h5">Comment</Typography>
              </Box>
            </Grid>
            {mayWrite && comments.length > 0 ? (
              <Grid size={12} sx={{ px: 2 }}>
                <Tooltip
                  title="Mark once resolved"
                  placement="top"
                  aria-label="resolved"
                >
                  <Switch
                    disabled={comments.length === 0}
                    onChange={resolveComments}
                    checked={resolveCommentSwitched}
                    edge="start"
                  />
                </Tooltip>
                <Typography variant="overline" color="secondary">
                  Is Resolved
                </Typography>
              </Grid>
            ) : (
              <Box sx={{ px: 2 }}>
                {comments.length > 0 && (
                  <>
                    <Grid
                      style={{
                        color: resolveCommentSwitched
                          ? theme.palette.success.main
                          : theme.palette.error.main,
                      }}
                      size={2}
                    >
                      {resolveCommentSwitched ? (
                        <CheckCircleIcon />
                      ) : (
                        <WarningIcon />
                      )}
                    </Grid>
                    <Grid
                      style={{
                        color: resolveCommentSwitched
                          ? theme.palette.success.main
                          : theme.palette.error.main,
                      }}
                      size={10}
                    >
                      <Typography variant="overline">
                        {resolveCommentSwitched ? 'Resolved' : 'Not Resolved'}
                      </Typography>
                    </Grid>
                  </>
                )}
              </Box>
            )}
            {mayWrite ? (<>
            <Grid size={12}>
              {/* the field from the heading's edge to the same edge at the right, Go under it */}
              <Box data-comment-write="" sx={{ mx: 2, mb: 1, display: 'grid', gap: 1 }}>
              <StyledMentionsInput
                value={comment}
                onChange={handleCommentChange}
                style={listStyle}
                placeholder="Mention team members using '@'"
              >
                <Mention
                  {...MENTION_DEFAULTS}
                  trigger="@"
                  data={search(members)}
                  renderSuggestion={renderUserSuggestion}
                />
              </StyledMentionsInput>
              <Button
                variant="outlined"
                color="secondary"
                disabled={posting}
                sx={{ justifySelf: 'start', minHeight: 44 }}
                onClick={async () => sendComment()}
              >
                Go
              </Button>
              </Box>
            </Grid>
            </>) : canComment ? (
              <Grid size={12}>
                <Box data-comment-account="" sx={{ mx: 2, mb: 2, display: 'grid', gap: 1.5, justifyItems: 'start' }}>
                  <Typography variant="body2">{COMMENT_ACCOUNT_WORDS.line}</Typography>
                  <Button variant="outlined" sx={{ textTransform: 'none' }}
                    {...(user
                      // a guest: the form over this slate, which they never leave
                      ? { onClick: () => saveYourWork({ message: COMMENT_ACCOUNT_WORDS.message, savedNote: COMMENT_ACCOUNT_WORDS.saved, returnAfterSave: true, signInReturn: own ? null : back.place }) }
                      : { component: 'a', href: back.signUp })}>{COMMENT_ACCOUNT_WORDS.button}</Button>
                </Box>
              </Grid>
            ) : (
              <Grid size={12}>
                <Typography variant="body2" color="text.secondary" sx={{ mx: 2, mb: 2 }}>
                  {commentsHidden && comments.length === 0 ? COMMENT_ACCOUNT_WORDS.viewLink
                    : 'You can read the comments here. Commenting needs the comment role on this slate: ask its owner.'}
                </Typography>
              </Grid>
            )}
            {!mayWrite && comment.trim() && (
              <Grid size={12}>
                <Box data-comment-kept="" sx={{ mx: 2, mb: 2 }}>
                  <Typography variant="caption">{COMMENT_ACCOUNT_WORDS.kept}</Typography>
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' }}>{commentDisplayText(comment)}</Typography>
                </Box>
              </Grid>
            )}
            <Grid size={12}>
              {comments.map((c) => (
                <Grid
                  container
                  alignItems="flex-start"
                  justifyContent="space-between"
                  key={c._id}
                  sx={{ px: 2 }}
                >
                  <Grid size={12}>
                    <Box py={2}>
                      <Divider />
                    </Box>
                  </Grid>
                  <Grid style={{ minHeight: '80px' }} size={9}>
                    {editableComment && c._id === editableComment._id ? (
                      <StyledMentionsInput
                        value={editableComment.text}
                        onChange={updateComment}
                        style={listStyle}
                        placeholder="Mention team members using '@'"
                      >
                        <Mention
                          {...MENTION_DEFAULTS}
                          trigger="@"
                          data={search(members)}
                          style={{
                            backgroundColor: theme.palette.secondary.main,
                          }}
                          renderSuggestion={renderUserSuggestion}
                        />
                      </StyledMentionsInput>
                    ) : (
                      <>
                        <Typography color="secondary" variant="body2" sx={{ overflowWrap: 'anywhere' }} data-comment-text>
                          {commentParts(commentDisplayText(c.text)).map((part, i) => (part.href
                            // eslint-disable-next-line react/no-array-index-key
                            ? <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow" style={{ color: 'inherit' }}>{part.text}</a>
                            : part.text))}
                        </Typography>
                        <Typography variant="caption">
                          {c.createdByUserName},{' '}
                          {new Date(c.timestamp).toLocaleString()}
                        </Typography>
                      </>
                    )}
                  </Grid>
                  <Grid size={3}>
                    {editableComment &&
                    c._id === editableComment._id &&
                    c.createdByUserId === Meteor.userId() ? (
                      <>
                        <Tooltip title="Update">
                          <IconButton
                            size="small"
                            onClick={saveEditableComment}
                          >
                            <DoneIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Cancel">
                          <IconButton
                            size="small"
                            onClick={discardEditableComment}
                          >
                            <CancelIcon />
                          </IconButton>
                        </Tooltip>
                      </>
                    ) : (
                      <>
                        {mayEditComment(c, { userId: Meteor.userId(), mayWrite }) && (
                          <Tooltip title="Edit">
                            <IconButton
                              size="small"
                              onClick={() => {
                                editComment(c)
                              }}
                            >
                              <EditIcon />
                            </IconButton>
                          </Tooltip>
                        )}
                        {mayRemoveComment(c, { userId: Meteor.userId(), canEdit, others }) && (
                          <Tooltip title="Delete">
                            <IconButton
                              size="small"
                              style={{ color: theme.palette.error.main }}
                              aria-label="delete"
                              onClick={() => {
                                deleteComment(c)
                              }}
                            >
                              <DeleteIcon />
                            </IconButton>
                          </Tooltip>
                        )}
                      </>
                    )}
                  </Grid>
                </Grid>
              ))}
            </Grid>
          </Grid>
        </Container>
      </StyledContent>
    </StyledSwipeableDrawer>
  )
}

// You can use these styled components for other parts of your component as needed
const WhiteText = styled('span')({
  color: '#fff',
})

const IconTab = styled('div')({
  minWidth: 50,
  width: 50,
})

const LightRow = styled('div')({
  background: '#424242',
})

const DarkRow = styled('div')({
  background: '#303030',
})
