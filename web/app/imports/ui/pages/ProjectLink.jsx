// /p/:accessKey — a project's link. Someone without an account becomes a guest first (as copying a
// slate does), then the drive opens with the key, and the link's role applies to every slate in it.
//
// GuestByProjectLink: the same for the address a project's own pages have after that (/projects/<id>/<folder>?p=<key>),
// which people copy from the address bar and send on.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Navigate, useParams } from '../router'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import AppPage from '../common/AppPage'
import EmptyState from '../components/EmptyState'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import projectsApi from '../../api/client/projects'
import { projectErrorWords, projectPath } from '../components/projects/projectsModel.mjs'

const Opening = () => <AppPage><Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Opening the project" /></Box></AppPage>
const NotOpened = ({ words }) => <AppPage><EmptyState variant="lost" title="This link doesn’t open a project" body={`${words} Ask whoever shared it for a new link.`} action={{ label: 'Open My slates', to: '/' }} /></AppPage>

/** Someone without an account at a project's address that carries its link's key: a guest first, then the page. */
export function GuestByProjectLink({ children }) {
  const [ready, setReady] = useState(() => Boolean(Meteor.userId()))
  const [failed, setFailed] = useState('')
  useEffect(() => {
    if (ready) return undefined
    let live = true
    createAnonymousUser().then(() => { if (live) setReady(true) }, (e) => { if (live) setFailed(projectErrorWords(e)) })
    return () => { live = false }
  }, [])
  if (ready) return children
  return failed ? <NotOpened words={failed} /> : <Opening />
}

export default function ProjectLink() {
  const { accessKey } = useParams()
  const [to, setTo] = useState(null)
  const [failed, setFailed] = useState('')
  useEffect(() => {
    let live = true
    async function open() {
      try {
        if (!Meteor.userId()) await createAnonymousUser()
        const answer = await projectsApi.get({ accessKey })
        if (live) setTo(projectPath(answer.drive._id, null, accessKey))
      } catch (e) {
        if (live) setFailed(projectErrorWords(e))
      }
    }
    open()
    return () => { live = false }
  }, [accessKey])
  if (to) return <Navigate replace to={to} />
  return failed ? <NotOpened words={failed} /> : <Opening />
}
